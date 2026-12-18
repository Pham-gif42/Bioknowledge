'use client';

/**
 * Highlight and annotate plain text that belongs to an article (its
 * abstract). Highlights are stored as character positions plus the quoted
 * words, so they can be found again even if the text is edited later.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Bot, FilePlus2, KeyRound, StickyNote, Trash2, X } from 'lucide-react';
import { useAction, useArticleAnnotations } from '@/lib/hooks';
import * as docs from '@/lib/docs';
import { openAskAi, pickItem, promptText, toast } from '@/lib/store';
import * as kn from '@/lib/knowledge';
import { sentenceAround } from '@/lib/keywords/context';
import { cn, errorMessage } from '@/lib/utils';
import type { Annotation } from '@/lib/types';

export const HIGHLIGHT_COLORS = ['#FDE68A', '#BBF7D0', '#BFDBFE', '#FBCFE8'];

interface Sel {
  start: number;
  end: number;
  quote: string;
  top: number;
  left: number;
}

interface Placed {
  a: Annotation;
  start: number;
  end: number;
}

/** Where each saved highlight sits in the current text (skips ones that no longer match, and overlaps). */
export function placeHighlights(text: string, notes: Annotation[]): Placed[] {
  const found: Placed[] = [];
  for (const a of notes) {
    let start = a.text_start ?? -1;
    let end = a.text_end ?? -1;
    if (start < 0 || end > text.length || text.slice(start, end) !== a.quote) {
      const i = a.quote ? text.indexOf(a.quote) : -1;
      if (i < 0) continue;
      start = i;
      end = i + a.quote.length;
    }
    if (end > start) found.push({ a, start, end });
  }
  found.sort((x, y) => x.start - y.start);
  const out: Placed[] = [];
  let last = 0;
  for (const p of found) {
    if (p.start < last) continue;
    out.push(p);
    last = p.end;
  }
  return out;
}

export function TextHighlighter({
  articleId,
  articleTitle,
  field = 'abstract',
  text,
  className,
}: {
  articleId: string;
  articleTitle: string;
  field?: string;
  text: string;
  className?: string;
}) {
  const act = useAction();
  const { data: all = [], error } = useArticleAnnotations(articleId);
  const notes = useMemo(() => all.filter((a) => (a.text_field || 'abstract') === field), [all, field]);
  const placed = useMemo(() => placeHighlights(text, notes), [text, notes]);
  const wrap = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<Sel | null>(null);
  const [active, setActive] = useState<string | null>(null);

  // Turn the browser's text selection into character positions.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const check = () => {
      if (t) clearTimeout(t);
      t = setTimeout(() => {
        const s = window.getSelection();
        const el = body.current;
        const box = wrap.current;
        if (!s || s.isCollapsed || s.rangeCount === 0 || !el || !box) return;
        const range = s.getRangeAt(0);
        if (!el.contains(range.startContainer) || !el.contains(range.endContainer)) return;
        const pre = document.createRange();
        pre.selectNodeContents(el);
        pre.setEnd(range.startContainer, range.startOffset);
        let start = pre.toString().length;
        let end = start + range.toString().length;
        // Trim spaces at the edges of the selection.
        while (start < end && /\s/.test(text[start])) start++;
        while (end > start && /\s/.test(text[end - 1])) end--;
        if (end - start < 2) return;
        const r = range.getBoundingClientRect();
        const b = box.getBoundingClientRect();
        setSel({ start, end, quote: text.slice(start, end), top: r.top - b.top, left: Math.min(Math.max(r.left - b.left + r.width / 2, 140), b.width - 140) });
      }, 250);
    };
    document.addEventListener('selectionchange', check);
    document.addEventListener('mouseup', check);
    return () => {
      if (t) clearTimeout(t);
      document.removeEventListener('selectionchange', check);
      document.removeEventListener('mouseup', check);
    };
  }, [text]);

  const clear = () => {
    setSel(null);
    window.getSelection()?.removeAllRanges();
  };

  async function save(color: string, note = '') {
    if (!sel) return;
    const s = sel;
    clear();
    await act(
      () => docs.addTextAnnotation({ article_id: articleId, text_field: field, text_start: s.start, text_end: s.end, quote: s.quote, note, color }),
      note ? 'Note saved' : 'Highlighted',
    );
  }

  // Split the text into plain runs and highlighted runs.
  const parts: { text: string; p?: Placed }[] = [];
  let pos = 0;
  for (const p of placed) {
    if (p.start > pos) parts.push({ text: text.slice(pos, p.start) });
    parts.push({ text: text.slice(p.start, p.end), p });
    pos = p.end;
  }
  if (pos < text.length) parts.push({ text: text.slice(pos) });

  const missingTable = error && /article_id|text_start|column|schema cache/i.test(errorMessage(error));
  const keep = (e: { preventDefault: () => void; stopPropagation: () => void }) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const btn = 'inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs text-ink hover:bg-surface-2';

  return (
    <div className={className}>
      <div ref={wrap} className="relative">
        <div ref={body} className="whitespace-pre-line font-serif text-[1.05rem] leading-8 text-ink selection:bg-amber-200 selection:text-ink">
          {parts.map((x, i) =>
            x.p ? (
              <mark
                key={i}
                title={x.p.a.note || undefined}
                onClick={() => setActive(x.p!.a.id)}
                className={cn('cursor-pointer rounded-[3px] px-[1px] text-ink', active === x.p.a.id && 'ring-2 ring-accent/60', x.p.a.note && 'underline decoration-dotted decoration-2 underline-offset-4')}
                style={{ background: x.p.a.color }}
              >
                {x.text}
              </mark>
            ) : (
              <span key={i}>{x.text}</span>
            ),
          )}
        </div>

        {sel && (
          <div
            className="absolute z-10 flex -translate-x-1/2 -translate-y-full items-center gap-0.5 rounded-xl border border-line bg-surface p-1 shadow-lg"
            style={{ top: sel.top - 8, left: sel.left }}
            onPointerDown={keep}
            onMouseDown={keep}
          >
            {HIGHLIGHT_COLORS.map((c) => (
              <button key={c} type="button" className="h-6 w-6 rounded-full border border-line" style={{ background: c }} onClick={() => save(c)} aria-label="Highlight" title="Highlight" />
            ))}
            <span className="mx-0.5 h-5 w-px bg-line" />
            <button
              type="button"
              className={cn(btn, 'font-medium text-accent')}
              title="Save the selected word as a keyword of this article"
              onClick={async () => {
                if (!sel) return;
                const word = sel.quote.replace(/\s+/g, ' ').trim();
                clear();
                if (word.length > 60) return toast('Select just a word or short term to save it as a keyword.', 'error');
                const where = { context: sentenceAround(text, sel.start, sel.end - sel.start), page_number: null, anchor: {} };
                if (await act(() => kn.addItemKeyword(articleId, word, 'manual', where)))
                  toast(`Keyword “${word}” saved — switch on “Show on map” in Keywords if you want it on the map.`);
              }}
            >
              <KeyRound className="h-3.5 w-3.5" /> Keyword
            </button>
            <button
              type="button"
              className={btn}
              onClick={async () => {
                const s = sel;
                clear();
                const note = await promptText({ title: 'Add a note to this passage', label: 'Note', confirm: 'Save note' });
                if (note) {
                  await act(
                    () => docs.addTextAnnotation({ article_id: articleId, text_field: field, text_start: s.start, text_end: s.end, quote: s.quote, note, color: HIGHLIGHT_COLORS[0] }),
                    'Note saved',
                  );
                }
              }}
            >
              <StickyNote className="h-3.5 w-3.5" /> Note
            </button>
            <button
              type="button"
              className={btn}
              onClick={async () => {
                const s = sel;
                clear();
                try {
                  const target = await pickItem({ title: 'Add the passage to which page?', types: ['page'] });
                  if (!target) return;
                  await docs.appendQuoteToPage(target.id, s.quote, articleTitle, typeof window !== 'undefined' ? `${window.location.origin}/articles/${articleId}` : undefined);
                  toast(`Added to “${target.title}”`);
                } catch (e) {
                  toast(errorMessage(e), 'error');
                }
              }}
            >
              <FilePlus2 className="h-3.5 w-3.5" /> Add to page
            </button>
            <button
              type="button"
              className={btn}
              onClick={() => {
                const s = sel;
                clear();
                openAskAi([{ id: articleId, title: articleTitle, type: 'article' }], `Explain this passage in plain language:\n\n"${s.quote.slice(0, 1500)}"`);
              }}
            >
              <Bot className="h-3.5 w-3.5" /> Explain
            </button>
            <button type="button" className={btn} onClick={clear} aria-label="Close">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {missingTable && (
        <p className="mt-3 rounded-lg border border-dashed border-line p-2.5 text-xs text-muted">
          To save highlights here, run <code>supabase/migrations/0007_article_highlights.sql</code> in the Supabase SQL Editor once.
        </p>
      )}
      {!missingTable && notes.length === 0 && <p className="mt-3 text-xs text-muted">Select words to highlight them or add a note.</p>}
      {active && <ActiveNote a={notes.find((n) => n.id === active)} onClose={() => setActive(null)} />}
    </div>
  );
}

function ActiveNote({ a, onClose }: { a?: Annotation; onClose: () => void }) {
  const act = useAction();
  if (!a) return null;
  return (
    <div className="mt-3 rounded-xl border border-line bg-surface p-3 text-sm">
      <p className="border-l-4 pl-2 italic text-ink" style={{ borderColor: a.color }}>
        {a.quote}
      </p>
      {a.note && <p className="mt-2 text-muted">{a.note}</p>}
      <HighlightActions a={a} onDeleted={onClose} extra={<button type="button" className="rounded px-1.5 py-0.5 hover:bg-surface-2" onClick={onClose}>Close</button>} />
      <div className="mt-2 flex gap-1">
        {HIGHLIGHT_COLORS.map((c) => (
          <button key={c} type="button" aria-label="Change colour" className={cn('h-5 w-5 rounded-full border', c === a.color ? 'border-ink' : 'border-line')} style={{ background: c }} onClick={() => act(() => docs.updateAnnotation(a.id, { color: c }))} />
        ))}
      </div>
    </div>
  );
}

/** Edit-note and delete buttons shared by highlight lists. */
export function HighlightActions({ a, onDeleted, extra }: { a: Annotation; onDeleted?: () => void; extra?: ReactNode }) {
  const act = useAction();
  return (
    <div className="mt-1.5 flex items-center justify-end gap-1 text-xs text-muted">
      <button
        type="button"
        className="rounded px-1.5 py-0.5 hover:bg-surface-2"
        onClick={async () => {
          const note = await promptText({ title: 'Edit note', label: 'Note', initial: a.note });
          if (note !== null) act(() => docs.updateAnnotation(a.id, { note }));
        }}
      >
        {a.note ? 'Edit note' : 'Add note'}
      </button>
      {extra}
      <button
        type="button"
        className="rounded p-1 hover:bg-surface-2"
        aria-label="Delete highlight"
        onClick={async () => {
          if (await act(() => docs.deleteAnnotation(a.id), 'Highlight removed')) onDeleted?.();
        }}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
