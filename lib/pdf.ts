'use client';

/**
 * PDF.js helpers (loaded only in the browser, only when needed).
 * The worker is loaded from the CDN at exactly the same version as the
 * library, which avoids "version mismatch" problems after upgrades.
 */
type PdfJs = typeof import('react-pdf')['pdfjs'];

export function setupWorker(pdfjs: PdfJs) {
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
  }
}

export interface ExtractResult {
  text: string;
  pages: number;
  needsOcr: boolean;
}

const MAX_PAGES = 400;
const MAX_CHARS = 2_000_000;

/**
 * Extract text page by page, with "[Page N]" markers so that later phases
 * (AI citations) can point back to the exact page.
 */
export async function extractPdfText(data: ArrayBuffer): Promise<ExtractResult> {
  const { pdfjs } = await import('react-pdf');
  setupWorker(pdfjs);
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  const pages = doc.numPages;
  let text = '';
  let letters = 0;
  for (let i = 1; i <= Math.min(pages, MAX_PAGES); i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((it) => ('str' in it ? (it.hasEOL ? `${it.str}\n` : it.str) : ''))
      .join(' ')
      .replace(/[ \t]+/g, ' ')
      .trim();
    letters += pageText.replace(/\s/g, '').length;
    text += `${i > 1 ? '\n\n' : ''}[Page ${i}]\n${pageText}`;
    if (text.length > MAX_CHARS) break;
  }
  await doc.destroy();
  // Very little text per page usually means a scanned document.
  return { text: text.slice(0, MAX_CHARS), pages, needsOcr: letters < 25 * Math.min(pages, MAX_PAGES) };
}
