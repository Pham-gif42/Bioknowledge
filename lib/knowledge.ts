'use client';

/**
 * Keywords, the local text index, keyword suggestions, Knowledge
 * Highlights and keyword-based connection suggestions. No AI involved:
 * everything runs on your own data with ordinary algorithms.
 */
import { sb } from './supabase/client';
import { extractKeywords, termCounts, buildCorpus, hashText, normTerm, type Candidate, type Corpus, type DictEntry, type SourceText } from './keywords/extract';
import { findContext } from './keywords/context';
import type { ItemType, Keyword, ItemKeyword, KeywordSuggestion, Highlight, HighlightKind, MapItem, ConnectionSuggestion } from './types';

type Result<T> = { data: T | null; error: { message: string } | null };
function must<T>(r: Result<T>): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

const INDEXABLE: ItemType[] = ['page', 'article', 'file', 'capture', 'work_entry', 'meeting', 'highlight'];

/** Shown wherever an automatic connection is explained. */
export const KEYWORD_LINK_NOTE = 'A shared keyword only means both items mention the same topic. It is not evidence of a scientific relationship.';

// ---------------------------------------------------------------------
// Keyword dictionary
// ---------------------------------------------------------------------
export async function listKeywords(): Promise<Keyword[]> {
  return must(await sb().from('v_keywords').select('*').order('name'));
}

/** Find a keyword by name or synonym; create it if it does not exist. */
export async function ensureKeyword(name: string): Promise<string> {
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, 120);
  if (!clean) throw new Error('A keyword needs a name.');
  const norm = normTerm(clean);
  const hit = must<{ id: string }[]>(await sb().from('keywords').select('id').eq('norm', norm).limit(1));
  if (hit[0]) return hit[0].id;
  const syn = must<{ keyword_id: string }[]>(await sb().from('keyword_synonyms').select('keyword_id').eq('norm', norm).limit(1));
  if (syn[0]) return syn[0].keyword_id;
  const r = await sb().from('keywords').insert({ name: clean, norm }).select('id').single();
  if (r.error) {
    // Created at the same moment elsewhere: read it back.
    const again = must<{ id: string }[]>(await sb().from('keywords').select('id').eq('norm', norm).limit(1));
    if (again[0]) return again[0].id;
    throw new Error(r.error.message);
  }
  return (r.data as { id: string }).id;
}

export async function renameKeyword(id: string, name: string) {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean) throw new Error('A keyword needs a name.');
  const r = await sb().from('keywords').update({ name: clean, norm: normTerm(clean) }).eq('id', id);
  if (r.error) throw new Error(/duplicate key/i.test(r.error.message) ? 'Another keyword already has that name — use “Merge into…” instead.' : r.error.message);
  dictCache = null;
}

export async function updateKeyword(id: string, patch: Partial<Pick<Keyword, 'color' | 'description'>>) {
  must(await sb().from('keywords').update(patch).eq('id', id));
}

/** Removes the keyword from every item. The items themselves are untouched. */
export async function deleteKeyword(id: string) {
  must(await sb().from('keywords').delete().eq('id', id));
  dictCache = null;
}

export async function mergeKeywords(from: string, into: string) {
  must(await sb().rpc('merge_keywords', { p_from: from, p_into: into }));
  dictCache = null;
}

export async function listSynonyms(keywordId: string): Promise<{ id: string; name: string }[]> {
  return must(await sb().from('keyword_synonyms').select('id, name').eq('keyword_id', keywordId).order('name'));
}

export async function addSynonym(keywordId: string, name: string) {
  const clean = name.trim();
  if (!clean) return;
  const norm = normTerm(clean);
  const clash = must<{ id: string; name: string }[]>(await sb().from('keywords').select('id, name').eq('norm', norm).limit(1));
  if (clash[0] && clash[0].id !== keywordId) throw new Error(`“${clash[0].name}” is its own keyword — merge it instead.`);
  const r = await sb().from('keyword_synonyms').insert({ keyword_id: keywordId, name: clean, norm });
  if (r.error) throw new Error(/duplicate key/i.test(r.error.message) ? 'That synonym is already used.' : r.error.message);
  dictCache = null;
}

export async function removeSynonym(id: string) {
  must(await sb().from('keyword_synonyms').delete().eq('id', id));
  dictCache = null;
}

let dictCache: { at: number; list: DictEntry[] } | null = null;
export async function dictionary(): Promise<DictEntry[]> {
  if (dictCache && Date.now() - dictCache.at < 60_000) return dictCache.list;
  const [kw, syn] = await Promise.all([
    sb().from('keywords').select('id, name'),
    sb().from('keyword_synonyms').select('keyword_id, name'),
  ]);
  const byId = new Map<string, DictEntry>();
  for (const k of must<{ id: string; name: string }[]>(kw)) byId.set(k.id, { keywordId: k.id, name: k.name, forms: [k.name] });
  for (const s of must<{ keyword_id: string; name: string }[]>(syn)) byId.get(s.keyword_id)?.forms.push(s.name);
  const list = [...byId.values()];
  dictCache = { at: Date.now(), list };
  return list;
}

// ---------------------------------------------------------------------
// Keywords on items
// ---------------------------------------------------------------------
type IkRow = Omit<ItemKeyword, 'name' | 'color'> & { keywords: { name: string; color: string } | null };
const flat = (r: IkRow): ItemKeyword => ({ ...r, name: r.keywords?.name ?? '?', color: r.keywords?.color ?? '#7C6A9E' });

export async function itemKeywords(itemId: string): Promise<ItemKeyword[]> {
  const rows = must<IkRow[]>(await sb().from('item_keywords').select('*, keywords(name, color)').eq('item_id', itemId));
  return rows.map(flat).sort((a, b) => Number(b.important) - Number(a.important) || a.name.localeCompare(b.name));
}

export async function keywordsForItems(ids: string[]): Promise<ItemKeyword[]> {
  if (!ids.length) return [];
  const out: ItemKeyword[] = [];
  for (let i = 0; i < ids.length; i += 150) {
    const rows = must<IkRow[]>(
      await sb().from('item_keywords').select('*, keywords(name, color)').in('item_id', ids.slice(i, i + 150)),
    );
    out.push(...rows.map(flat));
  }
  return out;
}

/** Where a keyword was found: the sentence, PDF page and file to open. */
export interface KeywordWhere {
  context: string;
  page_number?: number | null;
  anchor?: { file_id?: string } & Record<string, unknown>;
}

const PATHS: Record<string, (id: string) => string> = {
  article: (id) => `/articles/${id}`,
  file: (id) => `/files/${id}`,
  work_entry: (id) => `/journal/${id}`,
  meeting: (id) => `/meetings/${id}`,
  capture: (id) => `/inbox?item=${id}`,
  highlight: (id) => `/highlights/${id}`,
  map: (id) => `/maps/${id}`,
};

/** Link that opens the original place of a keyword (PDF page with the word marked, when known). */
export function keywordHref(k: { name: string; page_number?: number | null; anchor?: { file_id?: string } & Record<string, unknown> }, itemType: string, itemId: string) {
  const file = typeof k.anchor?.file_id === 'string' ? k.anchor.file_id : itemType === 'file' ? itemId : null;
  if (file) return `/files/${file}?${k.page_number ? `page=${k.page_number}&` : ''}q=${encodeURIComponent(k.name)}`;
  return (PATHS[itemType] ?? ((id: string) => `/pages/${id}`))(itemId);
}

/** Find a keyword in an item's own text (first place it appears). */
export async function locateKeyword(itemId: string, term: string): Promise<KeywordWhere | null> {
  const ki = must<{ item_type: ItemType } | null>(await sb().from('knowledge_items').select('item_type').eq('id', itemId).maybeSingle());
  if (!ki) return null;
  const src = await itemSourceText(itemId, ki.item_type);
  const found = findContext(src.body, term) ?? findContext([src.title, ...(src.headings ?? [])].join('\n'), term);
  if (!found) return null;
  let file: string | undefined;
  if (ki.item_type === 'file') file = itemId;
  else if (ki.item_type === 'article' && found.page_number) {
    const a = must<{ pdf_file_id: string | null } | null>(await sb().from('articles').select('pdf_file_id').eq('id', itemId).maybeSingle());
    file = a?.pdf_file_id ?? undefined;
  }
  return { context: found.context, page_number: found.page_number, anchor: file ? { file_id: file } : {} };
}

async function saveWhere(itemId: string, keywordId: string, where: KeywordWhere, onlyIfEmpty: boolean) {
  try {
    let q = sb().from('item_keywords').update({ context: where.context.slice(0, 600), page_number: where.page_number ?? null, anchor: where.anchor ?? {} }).eq('item_id', itemId).eq('keyword_id', keywordId);
    if (onlyIfEmpty) q = q.eq('context', '');
    await q;
  } catch {
    // Before migration 0009 there is nowhere to keep it — the keyword itself is saved.
  }
}

/** Fill in the original place for keywords that do not have one yet. */
export async function fillMissingContext(itemId: string, kws: ItemKeyword[]) {
  let changed = false;
  for (const k of kws) {
    if (k.context || k.context === undefined) continue;
    const where = await locateKeyword(itemId, k.name).catch(() => null);
    if (where) {
      await saveWhere(itemId, k.keyword_id, where, true);
      changed = true;
    }
  }
  return changed;
}

export async function removeItemKeywords(ids: string[]) {
  if (!ids.length) return;
  must(await sb().from('item_keywords').delete().in('id', ids));
}

export async function addItemKeyword(itemId: string, name: string, source: 'manual' | 'suggested' = 'manual', where?: KeywordWhere) {
  const keywordId = await ensureKeyword(name);
  // New keywords are not on maps until you choose them (🗺).
  const r = await sb().from('item_keywords').upsert({ item_id: itemId, keyword_id: keywordId, source, show_on_map: false }, { onConflict: 'item_id,keyword_id', ignoreDuplicates: true });
  if (r.error) throw new Error(r.error.message);
  dictCache = null;
  await dropSuggestion(itemId, normTerm(name));
  // Remember where it comes from: the place you selected, or the first place it appears.
  if (where?.context) await saveWhere(itemId, keywordId, where, false);
  else {
    const found = await locateKeyword(itemId, name).catch(() => null);
    if (found) await saveWhere(itemId, keywordId, found, true);
  }
  return keywordId;
}

export async function updateItemKeyword(id: string, patch: Partial<Pick<ItemKeyword, 'important' | 'show_on_map'>>) {
  must(await sb().from('item_keywords').update(patch).eq('id', id));
}

export async function removeItemKeyword(id: string) {
  must(await sb().from('item_keywords').delete().eq('id', id));
}

/** Items (and highlights) that carry a keyword. */
export type KeywordUse = MapItem & { important: boolean; context: string; page_number: number | null; anchor: { file_id?: string } & Record<string, unknown> };

export async function itemsWithKeyword(keywordId: string): Promise<KeywordUse[]> {
  const rows = must<{ important: boolean; context?: string; page_number?: number | null; anchor?: Record<string, unknown>; knowledge_items: MapItem | null }[]>(
    await sb().from('item_keywords').select('*, knowledge_items(id, item_type, title, created_at, updated_at, deleted_at)').eq('keyword_id', keywordId),
  );
  return rows
    .filter((r) => r.knowledge_items && !r.knowledge_items.deleted_at)
    .map((r) => ({ ...r.knowledge_items!, important: r.important, context: r.context ?? '', page_number: r.page_number ?? null, anchor: (r.anchor ?? {}) as KeywordUse['anchor'] }));
}

export async function setMapHidden(itemId: string, hidden: boolean) {
  must(await sb().from('knowledge_items').update({ map_hidden: hidden }).eq('id', itemId));
}

export async function getMapHidden(itemId: string): Promise<boolean> {
  const r = must<{ map_hidden: boolean } | null>(await sb().from('knowledge_items').select('map_hidden').eq('id', itemId).maybeSingle());
  return r?.map_hidden ?? false;
}

// ---------------------------------------------------------------------
// Item text (what the keyword finder reads)
// ---------------------------------------------------------------------
function headingsOf(node: unknown, out: string[] = []): string[] {
  if (!node || typeof node !== 'object') return out;
  const n = node as { type?: string; content?: unknown[]; text?: string };
  if (n.type === 'heading') out.push(textOf(n));
  for (const c of n.content ?? []) headingsOf(c, out);
  return out;
}
function textOf(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const n = node as { content?: unknown[]; text?: string };
  return (n.text ?? '') + (n.content ?? []).map(textOf).join('');
}

export async function itemSourceText(id: string, type: ItemType): Promise<SourceText & { pdfPending?: boolean }> {
  const one = async (from: string, cols: string) => must<Record<string, unknown> | null>(await sb().from(from).select(cols).eq('id', id).maybeSingle()) ?? {};
  const s = (v: unknown) => (typeof v === 'string' ? v : '');
  switch (type) {
    case 'page': {
      const [p, blocks] = await Promise.all([one('v_pages', 'title, description'), sb().from('content_blocks').select('content, plain_text').eq('page_id', id)]);
      const bl = must<{ content: unknown; plain_text: string }[]>(blocks);
      return { title: s(p.title), headings: bl.flatMap((b) => headingsOf(b.content)), body: [s(p.description), ...bl.map((b) => b.plain_text)].join('\n\n') };
    }
    case 'article': {
      const a = await one('v_articles', 'title, abstract, journal, personal_notes, key_findings, limitations, open_questions, pdf_file_id');
      let pdf = '';
      if (a.pdf_file_id) {
        const f = await sb().from('files').select('extracted_text').eq('id', a.pdf_file_id as string).maybeSingle();
        pdf = s((f.data as { extracted_text?: string } | null)?.extracted_text);
      }
      return { title: s(a.title), body: [a.abstract, a.key_findings, a.limitations, a.open_questions, a.personal_notes, pdf].map(s).join('\n\n') };
    }
    case 'file': {
      const [ki, f] = await Promise.all([one('knowledge_items', 'title'), one('files', 'file_name, extracted_text, notes, text_status, extension')]);
      return { title: s(ki.title), body: [s(f.extracted_text), s(f.notes)].join('\n\n'), pdfPending: f.text_status === 'pending' && f.extension === 'pdf' };
    }
    case 'capture': {
      const c = await one('v_captures', 'title, original_text, personal_notes');
      return { title: s(c.title), body: [c.original_text, c.personal_notes].map(s).join('\n\n') };
    }
    case 'work_entry': {
      const w = await one('v_work_entries', 'title, objective, notes, progress, observations, findings, decisions, challenges, open_questions, next_steps');
      return { title: s(w.title), body: ['objective', 'notes', 'progress', 'observations', 'findings', 'decisions', 'challenges', 'open_questions', 'next_steps'].map((k) => s(w[k])).join('\n\n') };
    }
    case 'meeting': {
      const m = await one('v_meetings', 'title, objective, discussion, key_takeaways, decisions, open_questions, transcript');
      return { title: s(m.title), body: ['objective', 'discussion', 'key_takeaways', 'decisions', 'open_questions', 'transcript'].map((k) => s(m[k])).join('\n\n') };
    }
    case 'highlight': {
      const h = await one('v_highlights', 'title, content, note, location');
      return { title: s(h.title), headings: [s(h.location)].filter(Boolean), body: [h.content, h.note].map(s).join('\n\n') };
    }
    default: {
      const ki = await one('knowledge_items', 'title');
      return { title: s(ki.title), body: '' };
    }
  }
}

// ---------------------------------------------------------------------
// Local index + suggestions
// ---------------------------------------------------------------------
let corpusCache: { at: number; corpus: Corpus } | null = null;
async function corpus(): Promise<Corpus> {
  if (corpusCache && Date.now() - corpusCache.at < 120_000) return corpusCache.corpus;
  const lists: Record<string, number>[] = [];
  let from = 0;
  for (;;) {
    const rows = must<{ terms: Record<string, number> }[]>(await sb().from('item_text_index').select('terms').range(from, from + 999));
    lists.push(...rows.map((r) => r.terms ?? {}));
    if (rows.length < 1000) break;
    from += 1000;
  }
  const c = buildCorpus(lists);
  corpusCache = { at: Date.now(), corpus: c };
  return c;
}

interface IndexRow {
  item_id: string;
  text_hash: string;
  suggestions: KeywordSuggestion[];
  rejected: string[];
}

export async function getSuggestions(itemId: string): Promise<{ suggestions: KeywordSuggestion[]; indexed: boolean }> {
  const r = must<IndexRow | null>(await sb().from('item_text_index').select('item_id, text_hash, suggestions, rejected').eq('item_id', itemId).maybeSingle());
  return { suggestions: r?.suggestions ?? [], indexed: Boolean(r) };
}

/**
 * Read an item's text, update its index entry and work out keyword
 * suggestions. Skips the work when the text has not changed (unless forced).
 */
export async function indexItem(id: string, type: ItemType, opts: { force?: boolean } = {}): Promise<{ suggestions: KeywordSuggestion[]; changed: boolean; pdfPending?: boolean }> {
  const src = await itemSourceText(id, type);
  const full = [src.title, ...(src.headings ?? []), src.body].join('\n');
  const hash = hashText(full);
  const prev = must<IndexRow | null>(await sb().from('item_text_index').select('item_id, text_hash, suggestions, rejected').eq('item_id', id).maybeSingle());
  if (prev && prev.text_hash === hash && !opts.force) return { suggestions: prev.suggestions, changed: false, pdfPending: src.pdfPending };

  const [dict, corp, have] = await Promise.all([dictionary(), corpus(), itemKeywords(id)]);
  const exclude = new Set<string>([...(prev?.rejected ?? []), ...have.map((k) => normTerm(k.name))]);
  const haveIds = new Set(have.map((k) => k.keyword_id));
  const cands: Candidate[] = extractKeywords(src, { dictionary: dict, corpus: corp, exclude, limit: 15 }).filter((c) => !c.keywordId || !haveIds.has(c.keywordId));
  const suggestions: KeywordSuggestion[] = cands.map((c) => ({ term: c.term, norm: c.norm, score: Math.round(c.score * 100) / 100, reasons: c.reasons, keywordId: c.keywordId }));
  const words = (full.match(/\S+/g) ?? []).length;
  must(
    await sb()
      .from('item_text_index')
      .upsert({ item_id: id, text_hash: hash, word_count: words, terms: termCounts(full), suggestions, rejected: prev?.rejected ?? [], indexed_at: new Date().toISOString() }, { onConflict: 'item_id' }),
  );
  corpusCache = null;
  return { suggestions, changed: true, pdfPending: src.pdfPending };
}

/** Index everything (skips unchanged items). Reports progress as it goes. */
export async function indexLibrary(onProgress?: (done: number, total: number) => void): Promise<{ total: number; updated: number }> {
  const items = must<{ id: string; item_type: ItemType }[]>(
    await sb().from('knowledge_items').select('id, item_type').is('deleted_at', null).in('item_type', INDEXABLE).limit(5000),
  );
  let updated = 0;
  for (let i = 0; i < items.length; i++) {
    try {
      const r = await indexItem(items[i].id, items[i].item_type);
      if (r.changed) updated++;
    } catch {
      // One unreadable item should not stop the rest.
    }
    onProgress?.(i + 1, items.length);
  }
  return { total: items.length, updated };
}

/** Quietly refresh suggestions after something is saved or uploaded. Never throws. */
const timers = new Map<string, ReturnType<typeof setTimeout>>();
export function reindexSoon(id: string, type: ItemType, delay = 4000) {
  if (typeof window === 'undefined' || !INDEXABLE.includes(type)) return;
  const t = timers.get(id);
  if (t) clearTimeout(t);
  timers.set(
    id,
    setTimeout(() => {
      timers.delete(id);
      indexItem(id, type).catch(() => {});
    }, delay),
  );
}

async function dropSuggestion(itemId: string, norm: string, reject = false) {
  const r = must<IndexRow | null>(await sb().from('item_text_index').select('item_id, text_hash, suggestions, rejected').eq('item_id', itemId).maybeSingle());
  if (!r) {
    if (reject) must(await sb().from('item_text_index').insert({ item_id: itemId, rejected: [norm] }));
    return;
  }
  const suggestions = (r.suggestions ?? []).filter((s) => s.norm !== norm);
  const rejected = reject ? [...new Set([...(r.rejected ?? []), norm])] : r.rejected;
  must(await sb().from('item_text_index').update({ suggestions, rejected }).eq('item_id', itemId));
}

export async function acceptSuggestion(itemId: string, s: KeywordSuggestion, rename?: string) {
  const name = rename?.trim() || s.term;
  if (rename && normTerm(rename) !== s.norm) await dropSuggestion(itemId, s.norm);
  await addItemKeyword(itemId, name, 'suggested');
}

export const rejectSuggestion = (itemId: string, norm: string) => dropSuggestion(itemId, norm, true);

/** Forget earlier “no” answers so those words can be suggested again. */
export async function clearRejected(itemId: string) {
  must(await sb().from('item_text_index').update({ rejected: [] }).eq('item_id', itemId));
}

// ---------------------------------------------------------------------
// Keyword-based connection suggestions
// ---------------------------------------------------------------------
const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/**
 * Pairs of items that share approved keywords but are not linked yet (and
 * that you have not rejected). Limited to `ids` when given.
 */
export async function connectionSuggestions(ids?: string[], minShared = 1): Promise<ConnectionSuggestion[]> {
  let kws: ItemKeyword[];
  if (ids) kws = await keywordsForItems(ids);
  else {
    const rows = must<IkRow[]>(await sb().from('item_keywords').select('*, keywords(name, color)').limit(20000));
    kws = rows.map(flat);
  }
  const itemSet = [...new Set(kws.map((k) => k.item_id))];
  if (itemSet.length < 2) return [];
  const byKw = new Map<string, ItemKeyword[]>();
  for (const k of kws) (byKw.get(k.keyword_id) ?? byKw.set(k.keyword_id, []).get(k.keyword_id)!).push(k);

  const shared = new Map<string, { a: string; b: string; kws: { id: string; name: string; important: boolean }[] }>();
  for (const list of byKw.values()) {
    if (list.length < 2 || list.length > 200) continue; // a keyword on everything says nothing
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const [a, b] = list[i].item_id < list[j].item_id ? [list[i].item_id, list[j].item_id] : [list[j].item_id, list[i].item_id];
        if (a === b) continue;
        const key = `${a}|${b}`;
        const e = shared.get(key) ?? shared.set(key, { a, b, kws: [] }).get(key)!;
        e.kws.push({ id: list[i].keyword_id, name: list[i].name, important: list[i].important || list[j].important });
      }
  }
  if (!shared.size) return [];

  // Remove pairs already linked (any type, either direction) or rejected.
  const linked = new Set<string>();
  const rejected = new Set<string>();
  for (let i = 0; i < itemSet.length; i += 150) {
    const chunk = itemSet.slice(i, i + 150);
    const [rels, dec] = await Promise.all([
      sb().from('relationships').select('source_id, target_id').in('source_id', chunk),
      sb().from('connection_decisions').select('item_a, item_b').in('item_a', chunk),
    ]);
    for (const r of must<{ source_id: string; target_id: string }[]>(rels)) linked.add(pairKey(r.source_id, r.target_id));
    for (const d of must<{ item_a: string; item_b: string }[]>(dec)) rejected.add(pairKey(d.item_a, d.item_b));
  }
  const live = must<{ id: string; deleted_at: string | null }[]>(await sb().from('knowledge_items').select('id, deleted_at').in('id', itemSet.slice(0, 1000)));
  const alive = new Set(live.filter((x) => !x.deleted_at).map((x) => x.id));

  return [...shared.entries()]
    .filter(([k, v]) => v.kws.length >= minShared && !linked.has(k) && !rejected.has(k) && alive.has(v.a) && alive.has(v.b))
    .map(([, v]) => ({
      a: v.a,
      b: v.b,
      keywords: v.kws,
      score: v.kws.length + v.kws.filter((k) => k.important).length * 0.5,
      reason: `Both have the keyword${v.kws.length > 1 ? 's' : ''} ${v.kws.map((k) => `“${k.name}”`).join(', ')}`,
    }))
    .sort((x, y) => y.score - x.score);
}

/** Suggested connections for one item (to items that share its keywords). */
export async function connectionSuggestionsFor(itemId: string): Promise<ConnectionSuggestion[]> {
  const mine = must<{ keyword_id: string }[]>(await sb().from('item_keywords').select('keyword_id').eq('item_id', itemId));
  if (!mine.length) return [];
  const others = must<{ item_id: string }[]>(
    await sb().from('item_keywords').select('item_id').in('keyword_id', mine.map((m) => m.keyword_id)).limit(2000),
  );
  const ids = [...new Set([itemId, ...others.map((o) => o.item_id)])];
  if (ids.length < 2) return [];
  return (await connectionSuggestions(ids)).filter((s) => s.a === itemId || s.b === itemId);
}

export async function approveConnection(s: Pick<ConnectionSuggestion, 'a' | 'b' | 'reason'>, relationType = 'related_to') {
  const r = await sb().from('relationships').insert({ source_id: s.a, target_id: s.b, relation_type: relationType, origin: 'keyword', status: 'approved', reason: s.reason });
  if (r.error && !/duplicate key/i.test(r.error.message)) throw new Error(r.error.message);
}

export async function rejectConnection(a: string, b: string) {
  const [x, y] = a < b ? [a, b] : [b, a];
  const r = await sb().from('connection_decisions').insert({ item_a: x, item_b: y });
  if (r.error && !/duplicate key/i.test(r.error.message)) throw new Error(r.error.message);
}

// ---------------------------------------------------------------------
// Knowledge Highlights
// ---------------------------------------------------------------------
export interface NewHighlight {
  title: string;
  source_id: string | null;
  kind: HighlightKind;
  content: string;
  note?: string;
  importance?: number;
  page_number?: number | null;
  location?: string;
  anchor?: Record<string, unknown>;
  annotation_id?: string | null;
  color?: string;
  keywords?: string[];
  map_hidden?: boolean;
}

export async function createHighlight(h: NewHighlight): Promise<string> {
  const id = crypto.randomUUID();
  const title = h.title.trim() || h.content.trim().slice(0, 80) || 'Untitled highlight';
  must(await sb().from('knowledge_items').insert({ id, item_type: 'highlight', title, map_hidden: h.map_hidden ?? false }));
  const r = await sb()
    .from('knowledge_highlights')
    .insert({
      id,
      source_id: h.source_id,
      kind: h.kind,
      content: h.content,
      note: h.note ?? '',
      importance: h.importance ?? 2,
      page_number: h.page_number ?? null,
      location: h.location ?? '',
      anchor: h.anchor ?? {},
      annotation_id: h.annotation_id ?? null,
      color: h.color ?? '#FDE68A',
    });
  if (r.error) {
    await sb().from('knowledge_items').delete().eq('id', id);
    throw new Error(r.error.message);
  }
  // Keep it in the same collections as its source, so it is easy to find.
  if (h.source_id) {
    const homes = must<{ collection_id: string }[]>(await sb().from('collection_memberships').select('collection_id').eq('item_id', h.source_id));
    for (const c of [...new Set(homes.map((x) => x.collection_id))]) await sb().rpc('place_item', { p_item: id, p_collection: c, p_tab: null, p_folder: null });
  }
  for (const k of h.keywords ?? []) await addItemKeyword(id, k, 'manual');
  reindexSoon(id, 'highlight', 300);
  return id;
}

export async function getHighlight(id: string): Promise<Highlight | null> {
  return must(await sb().from('v_highlights').select('*').eq('id', id).maybeSingle());
}

export async function listHighlights(opts: { sourceId?: string; limit?: number } = {}): Promise<Highlight[]> {
  let q = sb().from('v_highlights').select('*').is('deleted_at', null);
  if (opts.sourceId) q = q.eq('source_id', opts.sourceId);
  return must(await q.order('created_at', { ascending: false }).limit(opts.limit ?? 500));
}

export async function highlightsByIds(ids: string[]): Promise<Highlight[]> {
  if (!ids.length) return [];
  return must(await sb().from('v_highlights').select('*').in('id', ids.slice(0, 500)));
}

export async function updateHighlight(id: string, patch: Partial<Pick<Highlight, 'title' | 'note' | 'importance' | 'page_number' | 'location' | 'kind' | 'color'>>) {
  const { title, ...rest } = patch;
  if (title !== undefined) must(await sb().from('knowledge_items').update({ title: title.trim() || 'Untitled highlight' }).eq('id', id));
  if (Object.keys(rest).length) must(await sb().from('knowledge_highlights').update(rest).eq('id', id));
}
