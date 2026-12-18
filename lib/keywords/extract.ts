/**
 * Free keyword extraction — no AI, no network. Runs in the browser.
 *
 * Steps:
 *  1. Split the text into sentences and words (keeps scientific tokens
 *     such as rAAV, AAV9, CRISPR-Cas9, IL-6).
 *  2. Build candidate phrases of 1–3 words that contain no stop words.
 *  3. Score each candidate: frequency × rarity across your library
 *     (TF-IDF) × boosts for the title, headings, acronyms and words that
 *     are already in your keyword dictionary (including synonyms).
 *  4. Return the best candidates with plain-language reasons.
 */

export interface SourceText {
  title: string;
  headings?: string[];
  body: string;
}

export interface DictEntry {
  keywordId: string;
  name: string; // canonical keyword name
  forms: string[]; // the name plus its synonyms
}

export interface Corpus {
  docs: number; // how many items are indexed
  df: Record<string, number>; // in how many items each term appears
}

export interface Candidate {
  term: string; // as it should be shown
  norm: string; // normalised key
  score: number;
  count: number;
  keywordId?: string; // when it matches your dictionary
  reasons: string[];
}

const STOP = new Set(
  `a about above after again against all also although am among an and any are aren't as at be because been before being below between both but by can cannot could did do does doing done down due during each either et al etc few for from further had has have having he her here hers herself him himself his how however i if in into is it its itself just less like may me might more most much must my myself near neither no nor not now of off often on once one only onto or other others otherwise our ours ourselves out over own per perhaps rather same several she should since so some such than that the their theirs them themselves then there therefore these they this those though through thus to too toward towards under until up upon us use used uses using very via was we were what when where whether which while who whom whose why will with within without would yet you your yours yourself
  ability able according across addition additional additionally almost already analysed analyzed analysis approach approaches article associated available based became become becomes best better case cases certain change changes clearly common commonly compared comparison conclusion conclusions consider considered contain contains contrast current currently data demonstrate demonstrated demonstrates described despite determine determined develop developed development different difficult discuss discussed discussion e.g effect effects especially evaluate evaluated example examples experiment experiments fig fig. figure figures find finding findings first focus followed following found four further furthermore general generally given good great greater high higher highly however i.e identified identify important importantly include included includes including increase increased increasing indicate indicated indicates information interest introduction investigate investigated issue issues key known large larger last later latest lead leads least level levels likely limited low lower main mainly make makes many mean means method methods moreover need needed needs new note noted novel number numbers observed obtain obtained overall paper part particular particularly percent performed play plays possible potential potentially present presented previous previously primary probably process propose proposed provide provided provides published range rate rates recent recently reduce reduced related relative relatively report reported reports represent represents required research respectively result resulted results review reviewed role second see seen show showed shown shows significant significantly similar similarly single small smaller specific specifically studied studies study suggest suggested suggests summary supplementary table tables take taken term terms third three total two type types typically understanding unit various versus well whereas whole work works year years`.split(/\s+/),
);

const WORD = /[A-Za-zα-ωΑ-Ω0-9][A-Za-zα-ωΑ-Ω0-9'’\-+/.]*[A-Za-zα-ωΑ-Ω0-9+]|[A-Za-zα-ωΑ-Ω]/g;

/** Lowercase, unify dashes/quotes and fold simple English plurals. */
export function normTerm(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[‐-―]/g, '-')
    .replace(/[’']/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map(singular)
    .join(' ');
}

function singular(w: string): string {
  if (w.length <= 4 || /\d/.test(w)) return w;
  if (/(ss|us|is|sis)$/.test(w)) return w;
  if (/ies$/.test(w)) return w.slice(0, -3) + 'y';
  if (/(ches|shes|xes|zes|ses)$/.test(w)) return w.slice(0, -2);
  if (/s$/.test(w)) return w.slice(0, -1);
  return w;
}

/** Looks like a scientific term: acronym, mixed case or letters + digits (rAAV, AAV9, mRNA, IL-6). */
export function isTechnical(w: string): boolean {
  if (/^[A-Z0-9][A-Z0-9\-+/]{1,}$/.test(w) && /[A-Z]/.test(w)) return true; // AAV, CRISPR, IL-6
  if (/[a-z][A-Z]|^[a-z]+[A-Z]/.test(w)) return true; // rAAV, mRNA, siRNA
  if (/[A-Za-z]\d|\d[A-Za-z]/.test(w)) return true; // AAV9, Cas9, 3D
  return false;
}

function isStop(w: string): boolean {
  const l = w.toLowerCase();
  return STOP.has(l) || STOP.has(l.replace(/\.$/, ''));
}

function usable(w: string): boolean {
  if (isStop(w)) return false;
  if (/^[\d.,%\-+/]+$/.test(w)) return false; // plain numbers
  if (w.length < 3 && !isTechnical(w)) return false;
  if (w.length > 40) return false;
  return true;
}

/** Split text into sentences of usable-word runs → candidate phrases (1–3 words). */
function phrases(text: string): string[][] {
  const out: string[][] = [];
  for (const sentence of text.split(/[\n\r.;:!?()[\]{}"“”•·|]+(?:\s|$)|\n/)) {
    const words = sentence.match(WORD) ?? [];
    let run: string[] = [];
    const flush = () => {
      for (let i = 0; i < run.length; i++) for (let n = 1; n <= 3 && i + n <= run.length; n++) out.push(run.slice(i, i + n));
      run = [];
    };
    for (const raw of words) {
      const w = raw.replace(/[.\-/]+$/, '');
      if (!w || !usable(w)) flush();
      else run.push(w);
    }
    flush();
  }
  return out;
}

/** Term counts for the local index (normalised key → count), top N only. */
export function termCounts(text: string, top = 300): Record<string, number> {
  const counts = new Map<string, number>();
  for (const p of phrases(text)) {
    const k = normTerm(p.join(' '));
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return Object.fromEntries(
    [...counts.entries()]
      .filter(([, c]) => c > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, top),
  );
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** How many times a form occurs as a whole word/phrase (case-insensitive). */
export function countForm(lowerText: string, form: string): number {
  const f = form.toLowerCase().trim();
  if (!f) return 0;
  const re = new RegExp(`(^|[^a-z0-9α-ω])${escapeRe(f)}(s|es)?(?=$|[^a-z0-9α-ω])`, 'g');
  return (lowerText.toLowerCase().match(re) ?? []).length;
}

export function extractKeywords(src: SourceText, opts: { dictionary?: DictEntry[]; corpus?: Corpus; limit?: number; exclude?: Set<string> } = {}): Candidate[] {
  const limit = opts.limit ?? 15;
  const exclude = opts.exclude ?? new Set<string>();
  const title = src.title ?? '';
  const headings = (src.headings ?? []).join('\n');
  const full = [title, headings, src.body].filter(Boolean).join('\n');
  const lowerTitle = title.toLowerCase();
  const lowerHeads = headings.toLowerCase();
  const lowerFull = full.toLowerCase();

  // 1) Candidate phrases with counts and their most common spelling.
  const stats = new Map<string, { count: number; forms: Map<string, number>; words: number; technical: boolean }>();
  for (const p of phrases(full)) {
    const surface = p.join(' ');
    const k = normTerm(surface);
    const s = stats.get(k) ?? { count: 0, forms: new Map(), words: p.length, technical: false };
    s.count++;
    s.forms.set(surface, (s.forms.get(surface) ?? 0) + 1);
    if (p.some(isTechnical)) s.technical = true;
    stats.set(k, s);
  }

  // 2) Score.
  const N = opts.corpus?.docs ?? 0;
  const cands: Candidate[] = [];
  for (const [k, s] of stats) {
    if (exclude.has(k)) continue;
    const inTitle = new RegExp(`(^|\\W)${escapeRe(k.split(' ')[0])}`, 'i').test(lowerTitle) && normTerm(lowerTitle).includes(k);
    const inHead = !!headings && normTerm(lowerHeads).includes(k);
    if (s.count < 2 && !inTitle && !inHead && !(s.technical && s.words === 1)) continue;
    if (s.words === 1 && !s.technical && k.length < 4) continue;
    const reasons: string[] = [`Appears ${s.count}×`];
    let score = Math.log(1 + s.count);
    if (N > 2) {
      const df = opts.corpus!.df[k] ?? 0;
      const idf = Math.log((N + 1) / (df + 1)) + 1;
      score *= idf;
      if (df <= Math.max(1, N * 0.1)) reasons.push('Uncommon across your library');
    }
    if (inTitle) {
      score *= 2.5;
      reasons.push('In the title');
    }
    if (inHead) {
      score *= 1.8;
      reasons.push('In a heading');
    }
    if (s.technical) {
      score *= 1.5;
      reasons.push('Looks like a scientific term');
    }
    if (s.words > 1) score *= 1.25;
    const term = [...s.forms.entries()].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0][0];
    cands.push({ term, norm: k, score, count: s.count, reasons });
  }

  // 3) Your dictionary (and synonyms) always wins when it is present.
  for (const d of opts.dictionary ?? []) {
    let count = 0;
    let via = '';
    for (const f of d.forms) {
      const c = countForm(lowerFull, f);
      if (c) {
        count += c;
        if (!via && normTerm(f) !== normTerm(d.name)) via = f;
      }
    }
    if (!count) continue;
    const k = normTerm(d.name);
    if (exclude.has(k)) continue;
    const inTitle = d.forms.some((f) => countForm(lowerTitle, f) > 0);
    const reasons = [`Matches your keyword “${d.name}”${via ? ` (as “${via}”)` : ''}`, `Appears ${count}×`];
    if (inTitle) reasons.push('In the title');
    const score = (Math.log(1 + count) + 1) * 3 * (inTitle ? 2 : 1);
    // Replace a plain candidate with the same meaning.
    const forms = new Set(d.forms.map(normTerm));
    for (let i = cands.length - 1; i >= 0; i--) if (forms.has(cands[i].norm) && !cands[i].keywordId) cands.splice(i, 1);
    cands.push({ term: d.name, norm: k, score, count, keywordId: d.keywordId, reasons });
  }

  // 4) Prefer specific phrases: drop a single word when a phrase containing it
  //    is about as frequent, and drop a long phrase when a shorter phrase
  //    inside it is at least as frequent.
  const contains = (big: string, small: string) => big !== small && ` ${big} `.includes(` ${small} `);
  const kept = cands.filter((c) => {
    if (c.keywordId) return true;
    if (!c.norm.includes(' ')) return !cands.some((d) => d.norm.includes(' ') && contains(d.norm, c.norm) && d.count >= c.count * 0.7);
    return !cands.some((d) => !d.keywordId && d.norm.includes(' ') && contains(c.norm, d.norm) && d.count >= c.count && d.count >= 2);
  });
  kept.sort((a, b) => b.score - a.score);
  return kept.slice(0, limit);
}

/** Document frequencies from stored per-item term lists. */
export function buildCorpus(termLists: Record<string, number>[]): Corpus {
  const df: Record<string, number> = {};
  for (const t of termLists) for (const k of Object.keys(t)) df[k] = (df[k] ?? 0) + 1;
  return { docs: termLists.length, df };
}

/** A short, stable fingerprint of text (to skip re-indexing unchanged items). */
export function hashText(s: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = (h2 * 31 + c) >>> 0;
  }
  return `${s.length.toString(36)}-${h1.toString(36)}-${h2.toString(36)}`;
}
