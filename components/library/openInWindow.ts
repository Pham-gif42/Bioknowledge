import type { MouseEvent } from 'react';
import { openArticleWindow } from '@/lib/store';

/** A plain click opens the article in the reader window; ⌘/Ctrl/Shift-click still opens the full page. */
export function openInWindow(e: MouseEvent, id: string) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
  e.preventDefault();
  openArticleWindow(id);
}
