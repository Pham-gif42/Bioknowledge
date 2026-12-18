'use client';

/**
 * Phase 2 data layer: files, articles, captured items, annotations.
 * Every row is a knowledge item first, so it can be tagged, linked and
 * placed in any number of collections without duplication.
 */
import { sb } from './supabase/client';
import { currentUser, getBlock, listPageTabs, placeItem, saveBlock, createPage, addTagToItem, listItemTags } from './api';
import { extractDoi, lookupDoi, lookupUrl, emptyMeta } from './metadata';
import { textToDoc } from './utils';
import { createEntry, createMeeting, isoDay } from './journal';
import { reindexSoon } from './knowledge';
import type {
  Annotation,
  Article,
  ArticleMeta,
  Capture,
  CaptureSource,
  CaptureStatus,
  CollectionTab,
  FileRow,
  ItemSummary,
  ItemType,
  ReadingStatus,
  Rect,
} from './types';

type Result<T> = { data: T | null; error: { message: string } | null };
function must<T>(r: Result<T>): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

const BUCKET = 'files';

// ---------------------------------------------------------------------
// File rules
// ---------------------------------------------------------------------
export const MAX_FILE_BYTES = 50 * 1024 * 1024;

const ALLOWED: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ppt: 'application/vnd.ms-powerpoint',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  txt: 'text/plain',
  md: 'text/markdown',
  json: 'application/json',
  html: 'text/html',
  htm: 'text/html',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  heic: 'image/heic',
};
export const ACCEPT = Object.keys(ALLOWED).map((e) => `.${e}`).join(',');
const TEXT_EXT = new Set(['txt', 'md', 'csv', 'tsv', 'json', 'html', 'htm']);
export const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp']);

export const extOf = (name: string) => (name.includes('.') ? name.split('.').pop()!.toLowerCase() : '');

export function validateFile(f: File): string | null {
  const ext = extOf(f.name);
  if (!ALLOWED[ext]) return `“${f.name}”: .${ext || '?'} files are not supported yet.`;
  if (f.size > MAX_FILE_BYTES) return `“${f.name}” is larger than 50 MB.`;
  if (f.size === 0) return `“${f.name}” is empty.`;
  return null;
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function safeName(name: string) {
  const ext = extOf(name);
  const base = name.slice(0, name.length - (ext ? ext.length + 1 : 0)).replace(/[^\w\-]+/g, '_').slice(0, 80) || 'file';
  return ext ? `${base}.${ext}` : base;
}

// ---------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------
export async function listFiles(): Promise<FileRow[]> {
  return must(await sb().from('v_files').select('*').is('deleted_at', null).is('archived_at', null).order('created_at', { ascending: false }));
}

export async function getFile(id: string): Promise<FileRow | null> {
  return must(await sb().from('v_files').select('*').eq('id', id).maybeSingle());
}

export async function signedUrl(path: string, download?: string) {
  const { data, error } = await sb()
    .storage.from(BUCKET)
    .createSignedUrl(path, 60 * 60, download ? { download } : undefined);
  if (error || !data) throw new Error(error?.message ?? 'Could not open the file');
  return data.signedUrl;
}

/** Extract searchable text in the background and record the result. */
async function indexText(id: string, file: Blob, ext: string) {
  try {
    if (ext === 'pdf') {
      const { extractPdfText } = await import('./pdf');
      const r = await extractPdfText(await file.arrayBuffer());
      await sb()
        .from('files')
        .update({ extracted_text: r.text, page_count: r.pages, text_status: r.needsOcr ? 'needs_ocr' : 'done' })
        .eq('id', id);
      return r.text;
    }
    if (TEXT_EXT.has(ext)) {
      const text = (await file.text()).slice(0, 2_000_000);
      await sb().from('files').update({ extracted_text: text, text_status: 'done' }).eq('id', id);
      return text;
    }
  } catch {
    await sb().from('files').update({ text_status: 'failed' }).eq('id', id);
  }
  return '';
}

/**
 * Upload one file: original goes to private storage, metadata becomes a
 * knowledge item. Returns the new item id (and the extracted text, if any).
 */
export async function uploadFile(file: File, opts: { title?: string } = {}): Promise<{ id: string; text: string }> {
  const problem = validateFile(file);
  if (problem) throw new Error(problem);
  const user = await currentUser();
  if (!user) throw new Error('Please sign in again.');

  const id = crypto.randomUUID();
  const ext = extOf(file.name);
  const path = `${user.id}/${id}/${safeName(file.name)}`;
  const mime = file.type || ALLOWED[ext] || 'application/octet-stream';

  const up = await sb().storage.from(BUCKET).upload(path, file, { contentType: mime, upsert: false });
  if (up.error) throw new Error(`Upload failed: ${up.error.message}`);

  try {
    must(await sb().from('knowledge_items').insert({ id, item_type: 'file', title: opts.title?.trim() || file.name }));
    must(
      await sb()
        .from('files')
        .insert({
          id,
          storage_path: path,
          file_name: file.name,
          extension: ext,
          mime_type: mime,
          size_bytes: file.size,
          text_status: ext === 'pdf' || TEXT_EXT.has(ext) ? 'pending' : 'not_applicable',
        }),
    );
  } catch (e) {
    await sb().storage.from(BUCKET).remove([path]);
    await sb().from('knowledge_items').delete().eq('id', id);
    throw e;
  }
  const text = await indexText(id, file, ext);
  reindexSoon(id, 'file', 500);
  return { id, text };
}

/** Replace the stored file but keep the same item, links, tags and notes. */
export async function replaceFile(row: FileRow, file: File) {
  const problem = validateFile(file);
  if (problem) throw new Error(problem);
  const user = await currentUser();
  if (!user) throw new Error('Please sign in again.');
  const ext = extOf(file.name);
  const path = `${user.id}/${row.id}/${Date.now()}-${safeName(file.name)}`;
  const mime = file.type || ALLOWED[ext] || 'application/octet-stream';
  const up = await sb().storage.from(BUCKET).upload(path, file, { contentType: mime, upsert: false });
  if (up.error) throw new Error(`Upload failed: ${up.error.message}`);
  must(
    await sb()
      .from('files')
      .update({
        storage_path: path,
        file_name: file.name,
        extension: ext,
        mime_type: mime,
        size_bytes: file.size,
        page_count: null,
        extracted_text: '',
        text_status: ext === 'pdf' || TEXT_EXT.has(ext) ? 'pending' : 'not_applicable',
      })
      .eq('id', row.id),
  );
  await sb().storage.from(BUCKET).remove([row.storage_path]);
  await indexText(row.id, file, ext);
  reindexSoon(row.id, 'file', 500);
}

/** Re-run text extraction (e.g. after a failure). */
export async function reindexFile(row: FileRow) {
  const { data, error } = await sb().storage.from(BUCKET).download(row.storage_path);
  if (error || !data) throw new Error(error?.message ?? 'Could not read the file');
  await sb().from('files').update({ text_status: 'pending' }).eq('id', row.id);
  await indexText(row.id, data, row.extension);
}

export async function updateFileNotes(id: string, notes: string) {
  must(await sb().from('files').update({ notes }).eq('id', id));
}

export async function downloadText(path: string): Promise<string> {
  const { data, error } = await sb().storage.from(BUCKET).download(path);
  if (error || !data) throw new Error(error?.message ?? 'Could not read the file');
  return (await data.text()).slice(0, 1_000_000);
}

// ---------------------------------------------------------------------
// Articles
// ---------------------------------------------------------------------
export async function listArticles(): Promise<Article[]> {
  return must(await sb().from('v_articles').select('*').is('deleted_at', null).is('archived_at', null).order('created_at', { ascending: false }));
}

export async function getArticle(id: string): Promise<Article | null> {
  return must(await sb().from('v_articles').select('*').eq('id', id).maybeSingle());
}

export async function findArticleByDoi(doi: string): Promise<Article | null> {
  const rows = must<Article[]>(await sb().from('v_articles').select('*').ilike('doi', doi.replace(/[%_\\]/g, '\\$&')).limit(1));
  return rows[0] ?? null;
}

export async function insertArticle(meta: ArticleMeta, extra: { source_type: Article['source_type']; pdf_file_id?: string | null }) {
  const id = crypto.randomUUID();
  must(await sb().from('knowledge_items').insert({ id, item_type: 'article', title: meta.title.trim() || 'Untitled article' }));
  const r = await sb()
    .from('articles')
    .insert({
      id,
      authors: meta.authors,
      journal: meta.journal,
      publisher: meta.publisher,
      published_date: meta.published_date,
      doi: meta.doi.trim(),
      url: meta.url.trim(),
      abstract: meta.abstract,
      source_type: extra.source_type,
      pdf_file_id: extra.pdf_file_id ?? null,
    });
  if (r.error) {
    await sb().from('knowledge_items').delete().eq('id', id);
    if (/duplicate key/i.test(r.error.message)) throw new Error('An article with this DOI is already in your library.');
    throw new Error(r.error.message);
  }
  return id;
}

export async function updateArticle(
  id: string,
  patch: Partial<Omit<Article, 'id' | 'title' | 'sensitivity' | 'archived_at' | 'deleted_at' | 'created_at' | 'updated_at' | 'is_favorite'>>,
) {
  must(await sb().from('articles').update(patch).eq('id', id));
  reindexSoon(id, 'article');
}

export type ArticleInput =
  | { kind: 'doi'; value: string }
  | { kind: 'url'; value: string }
  | { kind: 'pdf'; file: File }
  | { kind: 'manual'; meta: ArticleMeta };

/**
 * Resolve an input into article details WITHOUT saving, so the user can
 * review and edit them first.
 */
export async function resolveArticle(input: ArticleInput): Promise<{ meta: ArticleMeta; note?: string; existing?: Article }> {
  if (input.kind === 'manual') return { meta: input.meta };
  if (input.kind === 'doi' || (input.kind === 'url' && extractDoi(input.value))) {
    const doi = extractDoi(input.value);
    if (!doi) throw new Error('That does not look like a DOI (they start with “10.”).');
    const existing = await findArticleByDoi(doi);
    if (existing) return { meta: { ...emptyMeta(), ...existing }, existing };
    const meta = await lookupDoi(doi);
    if (meta) return { meta };
    return { meta: { ...emptyMeta(), doi, url: `https://doi.org/${doi}` }, note: 'No details found for this DOI — fill them in below.' };
  }
  if (input.kind === 'url') {
    const meta = await lookupUrl(input.value);
    if (meta.doi) {
      const existing = await findArticleByDoi(meta.doi);
      if (existing) return { meta: { ...emptyMeta(), ...existing }, existing };
    }
    return { meta, note: meta.note ?? (meta.title ? undefined : 'Could not read details from that page — fill them in below.') };
  }
  // PDF: look for a DOI in the first pages.
  const { extractPdfText } = await import('./pdf');
  const r = await extractPdfText(await input.file.arrayBuffer());
  const doi = extractDoi(r.text.slice(0, 20000));
  if (doi) {
    const existing = await findArticleByDoi(doi);
    if (existing) return { meta: { ...emptyMeta(), ...existing }, existing };
    const meta = await lookupDoi(doi);
    if (meta) return { meta };
  }
  return {
    meta: { ...emptyMeta(), title: input.file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ') },
    note: r.needsOcr
      ? 'This looks like a scanned PDF (no selectable text). Fill in the details below; text search needs OCR, planned for a later phase.'
      : 'No DOI found in the PDF — check the details below.',
  };
}

/** Save a reviewed article; uploads and links the PDF if one was given. */
export async function saveArticle(
  meta: ArticleMeta,
  opts: { source: Article['source_type']; pdf?: File | null; collectionId?: string | null },
) {
  let pdfId: string | null = null;
  if (opts.pdf) pdfId = (await uploadFile(opts.pdf, { title: meta.title ? `${meta.title}.pdf` : undefined })).id;
  const id = await insertArticle(meta, { source_type: opts.source, pdf_file_id: pdfId });
  if (opts.collectionId) {
    await placeInKindTab(id, opts.collectionId, 'articles');
    if (pdfId) await placeInKindTab(pdfId, opts.collectionId, 'files');
  }
  return id;
}

export async function attachPdf(articleId: string, file: File) {
  const { id } = await uploadFile(file);
  await updateArticle(articleId, { pdf_file_id: id });
  return id;
}

// ---------------------------------------------------------------------
// Placement helpers
// ---------------------------------------------------------------------
/** Put an item in a collection, in the tab of the right kind if there is one. */
export async function placeInKindTab(itemId: string, collectionId: string, kind: CollectionTab['kind']) {
  const tabs = must<CollectionTab[]>(await sb().from('collection_tabs').select('*').eq('collection_id', collectionId).order('sort_order'));
  const tab = tabs.find((t) => t.kind === kind);
  return placeItem(itemId, collectionId, tab?.id ?? null, null);
}

export const KIND_TAB: Partial<Record<ItemType, CollectionTab['kind']>> = { article: 'articles', file: 'files', page: 'pages' };

/** Items of one type placed in a collection. */
export async function listCollectionItemIds(collectionId: string, type: ItemType) {
  const rows = must<{ id: string; item_id: string }[]>(
    await sb()
      .from('collection_memberships')
      .select('id, item_id, knowledge_items!inner(item_type, deleted_at)')
      .eq('collection_id', collectionId)
      .eq('knowledge_items.item_type', type)
      .is('knowledge_items.deleted_at', null),
  );
  return rows.map((r) => ({ membershipId: r.id, itemId: r.item_id }));
}

export async function articlesByIds(ids: string[]): Promise<Article[]> {
  if (!ids.length) return [];
  return must(await sb().from('v_articles').select('*').in('id', ids));
}

export async function filesByIds(ids: string[]): Promise<FileRow[]> {
  if (!ids.length) return [];
  return must(await sb().from('v_files').select('*').in('id', ids));
}

/** Which collections each item belongs to (for library filters). */
export async function membershipsFor(ids: string[]): Promise<Record<string, string[]>> {
  if (!ids.length) return {};
  const rows = must<{ item_id: string; collection_id: string }[]>(
    await sb().from('collection_memberships').select('item_id, collection_id').in('item_id', ids),
  );
  const out: Record<string, string[]> = {};
  for (const r of rows) (out[r.item_id] ??= []).push(r.collection_id);
  return out;
}

export async function tagsFor(ids: string[]): Promise<Record<string, string[]>> {
  if (!ids.length) return {};
  const rows = must<{ item_id: string; tags: { name: string } | null }[]>(
    await sb().from('item_tags').select('item_id, tags(name)').in('item_id', ids),
  );
  const out: Record<string, string[]> = {};
  for (const r of rows) if (r.tags) (out[r.item_id] ??= []).push(r.tags.name);
  return out;
}

/** Search any items by title, for pickers. */
export async function searchItems(q: string, types: ItemType[]): Promise<ItemSummary[]> {
  let query = sb()
    .from('knowledge_items')
    .select('id, item_type, title, deleted_at, archived_at, updated_at')
    .is('deleted_at', null)
    .in('item_type', types)
    .order('updated_at', { ascending: false })
    .limit(30);
  if (q.trim()) query = query.ilike('title', `%${q.trim().replace(/[%_\\]/g, '\\$&')}%`);
  return must(await query);
}

// ---------------------------------------------------------------------
// Annotations (PDF highlights and notes)
// ---------------------------------------------------------------------
export async function listAnnotations(fileId: string): Promise<Annotation[]> {
  return must(await sb().from('annotations').select('*').eq('file_id', fileId).order('page_number').order('created_at'));
}

export async function addAnnotation(a: { file_id: string; page_number: number; quote: string; note?: string; color?: string; rects: Rect[] }) {
  return must<Annotation>(await sb().from('annotations').insert(a).select('*').single());
}

/** Highlights made on the article's own text (abstract), not on a PDF page. */
export async function listArticleAnnotations(articleId: string): Promise<Annotation[]> {
  return must(await sb().from('annotations').select('*').eq('article_id', articleId).order('text_start').order('created_at'));
}

export async function addTextAnnotation(a: { article_id: string; text_field: string; text_start: number; text_end: number; quote: string; note?: string; color?: string }) {
  return must<Annotation>(await sb().from('annotations').insert({ ...a, page_number: 1, rects: [] }).select('*').single());
}

export async function updateAnnotation(id: string, patch: Partial<Pick<Annotation, 'note' | 'color'>>) {
  must(await sb().from('annotations').update(patch).eq('id', id));
}

export async function deleteAnnotation(id: string) {
  must(await sb().from('annotations').delete().eq('id', id));
}

// ---------------------------------------------------------------------
// Pages: append a quote with its source
// ---------------------------------------------------------------------
function quoteNodes(quote: string, citation: string, href?: string) {
  return [
    { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: quote }] }] },
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          marks: href ? [{ type: 'italic' }, { type: 'link', attrs: { href } }] : [{ type: 'italic' }],
          text: `— ${citation}`,
        },
      ],
    },
  ];
}

/** Add a quoted passage (with its source and page) to the end of a page's first tab. */
export async function appendQuoteToPage(pageId: string, quote: string, citation: string, href?: string) {
  const tabs = await listPageTabs(pageId);
  const tab = tabs[0];
  if (!tab) throw new Error('That page has no tab to add to.');
  const block = await getBlock(tab.id);
  const doc =
    block && (block.content as { type?: string })?.type === 'doc'
      ? (block.content as { type: 'doc'; content?: unknown[] })
      : { type: 'doc' as const, content: [] as unknown[] };
  const content = [...(doc.content ?? []), ...quoteNodes(quote, citation, href)];
  const plain = `${block?.plain_text ?? ''}\n${quote}\n— ${citation}`;
  await saveBlock({ id: block?.id ?? null, pageId, tabId: tab.id, content: { type: 'doc', content }, plain });
}

export async function createPageFromQuote(title: string, quote: string, citation: string, collectionId: string | null, href?: string) {
  return createPage({
    title,
    collectionId,
    content: { type: 'doc', content: quoteNodes(quote, citation, href) },
    plain: `${quote}\n— ${citation}`,
  });
}

// ---------------------------------------------------------------------
// Capture Inbox
// ---------------------------------------------------------------------
export async function listCaptures(): Promise<Capture[]> {
  return must(await sb().from('v_captures').select('*').is('deleted_at', null).order('created_at', { ascending: false }));
}

export async function getCapture(id: string): Promise<Capture | null> {
  return must(await sb().from('v_captures').select('*').eq('id', id).maybeSingle());
}

export interface CaptureInput {
  source_type: CaptureSource;
  title: string;
  source_url: string;
  original_text: string;
  personal_notes: string;
  file?: File | null;
  tags: string[];
  collectionId?: string | null;
}

export async function createCapture(v: CaptureInput) {
  let fileId: string | null = null;
  let text = v.original_text;
  if (v.file) {
    const up = await uploadFile(v.file);
    fileId = up.id;
    // Imported conversations / text files become the captured text too.
    if (!text.trim() && up.text && extOf(v.file.name) !== 'pdf') text = up.text;
  }
  const id = crypto.randomUUID();
  const title = v.title.trim() || v.file?.name || text.trim().split('\n')[0].slice(0, 80) || 'Untitled capture';
  must(await sb().from('knowledge_items').insert({ id, item_type: 'capture', title }));
  must(
    await sb()
      .from('captured_items')
      .insert({
        id,
        source_type: v.source_type,
        source_url: v.source_url.trim(),
        original_text: text,
        personal_notes: v.personal_notes,
        file_id: fileId,
        destination_collection_id: v.collectionId ?? null,
      }),
  );
  for (const t of v.tags) await addTagToItem(id, t);
  return id;
}

export async function updateCapture(
  id: string,
  patch: Partial<Pick<Capture, 'status' | 'personal_notes' | 'destination_collection_id' | 'source_url' | 'original_text'>>,
) {
  must(await sb().from('captured_items').update(patch).eq('id', id));
  reindexSoon(id, 'capture');
}

export async function setCaptureStatus(ids: string[], status: CaptureStatus) {
  if (!ids.length) return;
  must(await sb().from('captured_items').update({ status }).in('id', ids));
}

/**
 * Organise a capture into a collection. The original capture is kept
 * unchanged; the result is a new page (notes, conversations, transcripts),
 * an article (articles / DOIs), or the uploaded file placed in the collection.
 */
export async function organizeCapture(c: Capture, collectionId: string): Promise<{ id: string; type: ItemType }> {
  let result: { id: string; type: ItemType };
  const doi = extractDoi(`${c.source_url} ${c.source_type === 'article' ? c.original_text : ''}`);

  if (c.source_type === 'article' && (doi || c.source_url)) {
    const { meta, existing } = await resolveArticle(doi ? { kind: 'doi', value: doi } : { kind: 'url', value: c.source_url });
    const id = existing ? existing.id : await insertArticle(meta, { source_type: 'capture' });
    if (c.personal_notes.trim() && !existing) await updateArticle(id, { personal_notes: c.personal_notes });
    await placeInKindTab(id, collectionId, 'articles');
    result = { id, type: 'article' };
  } else if (c.source_type === 'meeting') {
    // A meeting transcript becomes a meeting record; the transcript is kept as pasted.
    const id = await createMeeting(c.title, { meeting_date: c.created_at.slice(0, 10), transcript: c.original_text, objective: c.personal_notes }, collectionId);
    result = { id, type: 'meeting' };
  } else if (c.source_type === 'work_update') {
    const id = await createEntry(c.title, { entry_date: isoDay(new Date(c.created_at)), notes: c.original_text, observations: c.personal_notes }, collectionId);
    result = { id, type: 'work_entry' };
  } else if (c.file_id && (c.source_type === 'file' || c.source_type === 'image' || !c.original_text.trim())) {
    await placeInKindTab(c.file_id, collectionId, 'files');
    result = { id: c.file_id, type: 'file' };
  } else {
    const content: unknown[] = [];
    if (c.source_url) {
      content.push({
        type: 'paragraph',
        content: [
          { type: 'text', marks: [{ type: 'italic' }], text: 'Source: ' },
          { type: 'text', marks: [{ type: 'link', attrs: { href: c.source_url } }], text: c.source_url },
        ],
      });
    }
    content.push(...(textToDoc(c.original_text || ' ').content as unknown[]));
    if (c.personal_notes.trim()) {
      content.push({ type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Personal notes' }] });
      content.push(...(textToDoc(c.personal_notes).content as unknown[]));
    }
    // An AI summary the user reviewed and accepted is added as its own, clearly labelled section.
    const ai = c.ai_suggestions;
    if (ai?.accepted && ai.summary) {
      content.push({ type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'AI summary (generated, reviewed)' }] });
      content.push(...(textToDoc(ai.summary).content as unknown[]));
      const list = (label: string, items: string[]) => {
        if (!items?.length) return;
        content.push({ type: 'paragraph', content: [{ type: 'text', marks: [{ type: 'bold' }], text: label }] });
        content.push({ type: 'bulletList', content: items.map((t) => ({ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] })) });
      };
      list('Key information', ai.key_information);
      list('Scientific findings', ai.scientific_findings);
      list('Learning points', ai.learning_points);
      list('Decisions and actions', ai.decisions_and_actions);
    }
    const id = await createPage({
      title: c.title,
      collectionId,
      content: { type: 'doc', content },
      plain: `${c.source_url}\n${c.original_text}\n${c.personal_notes}`,
    });
    if (c.file_id) await placeInKindTab(c.file_id, collectionId, 'files');
    result = { id, type: 'page' };
  }

  // Carry the capture's tags over to the result.
  for (const t of await listItemTags(c.id)) await addTagToItem(result.id, t.name);
  must(
    await sb()
      .from('captured_items')
      .update({ status: 'organized', result_item_id: result.id, destination_collection_id: collectionId })
      .eq('id', c.id),
  );
  return result;
}

// ---------------------------------------------------------------------
// Dashboard widgets
// ---------------------------------------------------------------------
export async function recentCaptures(): Promise<Capture[]> {
  return must(
    await sb().from('v_captures').select('*').is('deleted_at', null).neq('status', 'archived').order('created_at', { ascending: false }).limit(6),
  );
}
export async function recentFiles(): Promise<FileRow[]> {
  return must(await sb().from('v_files').select('*').is('deleted_at', null).order('created_at', { ascending: false }).limit(6));
}
export async function toRead(): Promise<Article[]> {
  return must(
    await sb()
      .from('v_articles')
      .select('*')
      .is('deleted_at', null)
      .in('reading_status', ['to_read', 'reading'] satisfies ReadingStatus[])
      .order('created_at', { ascending: false })
      .limit(8),
  );
}
