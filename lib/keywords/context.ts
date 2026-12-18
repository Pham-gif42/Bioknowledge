/**
 * Where a keyword sits in a text: the sentence around it and, for PDF text
 * with "[Page N]" markers, the page number. Pure functions.
 */
export interface KeywordContext {
  context: string;
  page_number: number | null;
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The sentence (max ~260 characters) around position `at`. */
export function sentenceAround(text: string, at: number, len: number): string {
  const isEnd = (i: number) => /[.!?]/.test(text[i]) && (i + 1 >= text.length || /\s/.test(text[i + 1])) && !/\d/.test(text[i - 1] ?? '') ;
  let start = at;
  while (start > 0 && text[start - 1] !== '\n' && !isEnd(start - 1) && at - start < 200) start--;
  let end = at + len;
  while (end < text.length && text[end] !== '\n' && !isEnd(end) && end - at < 220) end++;
  if (end < text.length && isEnd(end)) end++;
  let s = text.slice(start, end).replace(/\[Page \d+\]/g, ' ').replace(/\s+/g, ' ').trim();
  if (start > 0 && text[start - 1] !== '\n' && !isEnd(start - 1)) s = '…' + s;
  if (end < text.length && !isEnd(end - 1) && text[end] !== '\n') s = s + '…';
  return s;
}

/** First whole-word occurrence of `term` (case-insensitive, plural allowed). */
export function findContext(text: string, term: string): KeywordContext | null {
  const t = term.trim();
  if (!t || !text) return null;
  const re = new RegExp(`(^|[^A-Za-z0-9α-ωΑ-Ω])(${escapeRe(t).replace(/\s+/g, '\\s+')})(s|es)?(?=$|[^A-Za-z0-9α-ωΑ-Ω])`, 'i');
  const m = re.exec(text);
  if (!m) return null;
  const at = m.index + m[1].length;
  const before = text.slice(0, at);
  const marks = [...before.matchAll(/\[Page (\d+)\]/g)];
  const page = marks.length ? Number(marks[marks.length - 1][1]) : null;
  return { context: sentenceAround(text, at, m[2].length), page_number: page };
}
