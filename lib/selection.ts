/**
 * The text currently selected anywhere on the page — inside a text box
 * (meeting notes, work entries…) or in normal page text. Call it from a
 * button's onPointerDown so the selection is still there.
 */
export function grabSelection(): string {
  if (typeof window === 'undefined') return '';
  const el = document.activeElement as HTMLTextAreaElement | HTMLInputElement | null;
  if (el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'text'))) {
    const { selectionStart: a, selectionEnd: b, value } = el;
    if (a != null && b != null && b > a) return value.slice(a, b).trim();
  }
  return window.getSelection()?.toString().trim() ?? '';
}
