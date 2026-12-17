import { NextResponse, type NextRequest } from 'next/server';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { serverSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BYTES = 1_500_000;
const MAX_REDIRECTS = 3;

/** Refuse internal / private network addresses (protects the server). */
function isPrivateIp(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
    );
  }
  const v = ip.toLowerCase();
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v.startsWith('::ffff:');
}

async function assertPublic(url: URL) {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Only http and https links are supported.');
  if (url.username || url.password) throw new Error('Links with credentials are not supported.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) throw new Error('That address is not public.');
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new Error('That address is not public.');
}

function decode(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .trim();
}

function parseMeta(html: string) {
  const head = html.slice(0, 600_000);
  const tags: { key: string; content: string }[] = [];
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    const key = /\b(?:name|property|itemprop)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    const content = /\bcontent\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1];
    if (key && content !== undefined) tags.push({ key, content: decode(content) });
  }
  const first = (...keys: string[]) => {
    for (const k of keys) {
      const t = tags.find((x) => x.key === k && x.content);
      if (t) return t.content;
    }
    return '';
  };
  const all = (k: string) => tags.filter((t) => t.key === k && t.content).map((t) => t.content);
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1];

  let doi = first('citation_doi', 'dc.identifier', 'prism.doi', 'bepress_citation_doi');
  const m = /\b(10\.\d{4,9}\/[^\s"'<>]+)/.exec(doi);
  doi = m ? m[1] : '';

  const authors = all('citation_author');
  return {
    title: first('citation_title', 'dc.title', 'og:title', 'twitter:title') || (titleTag ? decode(titleTag) : ''),
    authors: authors.length ? authors : all('dc.creator').length ? all('dc.creator') : [first('author')].filter(Boolean),
    journal: first('citation_journal_title', 'prism.publicationname'),
    publisher: first('citation_publisher', 'dc.publisher', 'og:site_name'),
    published_date: first('citation_publication_date', 'citation_date', 'dc.date', 'article:published_time').slice(0, 10).replace(/\//g, '-'),
    doi,
    abstract: first('citation_abstract', 'dc.description', 'description', 'og:description').slice(0, 5000),
  };
}

/** GET /api/metadata?url=… — public citation metadata from a web page's <head>. */
export async function GET(req: NextRequest) {
  const supabase = await serverSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });

  const raw = req.nextUrl.searchParams.get('url') ?? '';
  let url: URL;
  try {
    url = new URL(raw.includes('://') ? raw : `https://${raw}`);
  } catch {
    return NextResponse.json({ error: 'That is not a valid web address.' }, { status: 400 });
  }

  try {
    let res: Response | null = null;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      await assertPublic(url);
      res = await fetch(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
        headers: { 'User-Agent': 'BioKnowledge/1.0 (citation metadata lookup)', Accept: 'text/html,application/xhtml+xml' },
      });
      const loc = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && loc) {
        url = new URL(loc, url);
        continue;
      }
      break;
    }
    if (!res) throw new Error('No response');
    if (!res.ok) {
      return NextResponse.json(
        { url: url.toString(), note: `The site answered ${res.status}. You can fill in the details yourself or upload the PDF.` },
        { status: 200 },
      );
    }
    const type = res.headers.get('content-type') ?? '';
    if (type.includes('pdf')) {
      return NextResponse.json({ url: url.toString(), note: 'That link is a PDF. Download it and upload the file to read it here.' });
    }
    if (!type.includes('html')) {
      return NextResponse.json({ url: url.toString(), note: 'That link is not a web page.' });
    }

    // Read at most MAX_BYTES.
    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    if (reader) {
      while (size < MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        chunks.push(value);
        size += value.length;
      }
      await reader.cancel().catch(() => {});
    }
    const html = new TextDecoder('utf-8', { fatal: false }).decode(Buffer.concat(chunks.map((c) => Buffer.from(c))));
    return NextResponse.json({ ...parseMeta(html), url: url.toString() });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Could not read that page.';
    return NextResponse.json({ error: msg.includes('aborted') || msg.includes('timeout') ? 'The page took too long to answer.' : msg }, { status: 422 });
  }
}
