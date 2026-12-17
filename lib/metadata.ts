'use client';

/**
 * Article metadata lookup. DOIs go straight to Crossref (then OpenAlex as a
 * fallback) from the browser — both allow it and need no key. Web pages go
 * through our own /api/metadata route, which reads only the public page
 * head (title, authors, DOI…). Nothing here bypasses paywalls.
 */
import type { ArticleMeta } from './types';

const DOI_RE = /\b(10\.\d{4,9}\/[^\s"'<>]+)/i;

/** Find a DOI in text, a doi.org link, or "doi:" notation. */
export function extractDoi(input: string): string | null {
  let text = input;
  try {
    text = decodeURIComponent(input);
  } catch {
    // keep the raw text if it has stray % signs
  }
  const m = text.match(DOI_RE);
  if (!m) return null;
  return m[1].replace(/[).,;:\]}>]+$/, '').replace(/\/(full|abstract|pdf|epdf)$/i, '');
}

const empty = (): ArticleMeta => ({
  title: '',
  authors: [],
  journal: '',
  publisher: '',
  published_date: '',
  doi: '',
  url: '',
  abstract: '',
});

const doiPath = (doi: string) => doi.split('/').map(encodeURIComponent).join('/');

function stripTags(s: string | undefined | null): string {
  if (!s) return '';
  return s
    .replace(/<jats:title>[^<]*<\/jats:title>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function dateParts(d: { 'date-parts'?: number[][] } | undefined): string {
  const p = d?.['date-parts']?.[0];
  if (!p || !p[0]) return '';
  return p.map((n, i) => (i === 0 ? String(n) : String(n).padStart(2, '0'))).join('-');
}

async function fromCrossref(doi: string): Promise<ArticleMeta | null> {
  const r = await fetch(`https://api.crossref.org/works/${doiPath(doi)}`, { headers: { Accept: 'application/json' } });
  if (!r.ok) return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const m = (await r.json())?.message as any;
  if (!m) return null;
  return {
    title: stripTags(m.title?.[0]),
    authors: (m.author ?? [])
      .map((a: { given?: string; family?: string; name?: string }) => [a.given, a.family].filter(Boolean).join(' ') || a.name || '')
      .filter(Boolean),
    journal: m['container-title']?.[0] ?? '',
    publisher: m.publisher ?? '',
    published_date: dateParts(m['published-print'] ?? m['published-online'] ?? m.issued ?? m.created),
    doi: m.DOI ?? doi,
    url: m.URL ?? `https://doi.org/${doi}`,
    abstract: stripTags(m.abstract),
  };
}

async function fromOpenAlex(doi: string): Promise<ArticleMeta | null> {
  const r = await fetch(`https://api.openalex.org/works/https://doi.org/${doiPath(doi)}`);
  if (!r.ok) return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = (await r.json()) as any;
  let abstract = '';
  const inv = w.abstract_inverted_index as Record<string, number[]> | null;
  if (inv) {
    const words: string[] = [];
    for (const [word, positions] of Object.entries(inv)) for (const p of positions) words[p] = word;
    abstract = words.filter(Boolean).join(' ');
  }
  return {
    title: w.display_name ?? w.title ?? '',
    authors: (w.authorships ?? []).map((a: { author?: { display_name?: string } }) => a.author?.display_name ?? '').filter(Boolean),
    journal: w.primary_location?.source?.display_name ?? '',
    publisher: w.primary_location?.source?.host_organization_name ?? '',
    published_date: w.publication_date ?? (w.publication_year ? String(w.publication_year) : ''),
    doi,
    url: `https://doi.org/${doi}`,
    abstract,
  };
}

/** Look up a DOI. Returns null if neither service knows it. */
export async function lookupDoi(doi: string): Promise<ArticleMeta | null> {
  let meta: ArticleMeta | null = null;
  try {
    meta = await fromCrossref(doi);
  } catch {
    meta = null;
  }
  if (!meta || !meta.title || !meta.abstract) {
    try {
      const oa = await fromOpenAlex(doi);
      if (oa) meta = meta ? { ...oa, ...stripEmpty(meta), abstract: meta.abstract || oa.abstract } : oa;
    } catch {
      // keep whatever Crossref gave us
    }
  }
  return meta && meta.title ? meta : null;
}

function stripEmpty(m: ArticleMeta): Partial<ArticleMeta> {
  const out: Partial<ArticleMeta> = {};
  for (const [k, v] of Object.entries(m)) {
    if (Array.isArray(v) ? v.length : v) (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

/** Read a public web page's citation metadata via our server route. */
export async function lookupUrl(url: string): Promise<ArticleMeta & { note?: string }> {
  const r = await fetch(`/api/metadata?url=${encodeURIComponent(url)}`, { cache: 'no-store' });
  const data = (await r.json().catch(() => ({}))) as Partial<ArticleMeta> & { error?: string; note?: string };
  if (!r.ok) throw new Error(data.error || 'Could not read that page');
  const meta = { ...empty(), ...data, url: data.url || url };
  // If the page names a DOI, prefer the authoritative record.
  const doi = meta.doi || extractDoi(url);
  if (doi) {
    const full = await lookupDoi(doi);
    if (full) return { ...meta, ...stripEmpty(full), url: meta.url || full.url, note: data.note };
  }
  return { ...meta, note: data.note };
}

export { empty as emptyMeta };
