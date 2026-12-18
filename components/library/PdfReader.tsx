'use client';

/**
 * PDF reading workspace: thumbnails / outline / search on the left, the
 * page in the middle, highlights / notes / details on the right.
 * Loaded only in the browser (see FileView).
 */
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Document, Outline, Page, Thumbnail, pdfjs } from 'react-pdf';
import 'react-pdf/dist/Page/TextLayer.css';
import {
  Bot,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  Highlighter,
  ListTree,
  Maximize2,
  Minimize2,
  Minus,
  Network,
  NotebookPen,
  PanelLeft,
  PanelRight,
  Plus,
  Search,
  Sparkles,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { IconButton, Input, PhaseBadge, Spinner } from '../ui';
import { AutoSaveText, ItemCollections } from '../shared';
import { TagRow } from '../pages/TagRow';
import { LinkedItems } from '../journal/LinkedItems';
import { AskAiButton } from '../ai/AiActions';
import * as journal from '@/lib/journal';
import * as maps from '@/lib/maps';
import { useAction, useAnnotations, useCollections, useMemberships } from '@/lib/hooks';
import * as docs from '@/lib/docs';
import { setupWorker } from '@/lib/pdf';
import { openAskAi, openHighlightDialog, pickItem, promptText, toast } from '@/lib/store';
import { cn, errorMessage } from '@/lib/utils';
import type { Annotation, FileRow, Rect } from '@/lib/types';

setupWorker(pdfjs);

type PdfDoc = Parameters<NonNullable<ComponentProps<typeof Document>['onLoadSuccess']>>[0];

const COLORS = ['#FDE68A', '#BBF7D0', '#BFDBFE', '#FBCFE8'];

interface Sel {
  page: number;
  quote: string;
  rects: Rect[];
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export default function PdfReader({
  file,
  url,
  initialPage = 1,
  embedded = false,
  notesPanel,
  notesLabel = 'Notes',
  highlightSource,
}: {
  file: FileRow;
  url: string;
  initialPage?: number;
  /** Inside the article window: fill the window and leave full screen to it. */
  embedded?: boolean;
  /** Replaces the "Notes" panel (e.g. the article's own notes). */
  notesPanel?: ReactNode;
  notesLabel?: string;
  /** Which item Knowledge Highlights belong to (defaults to this file; the article in the article window). */
  highlightSource?: { id: string; title: string; type: 'file' | 'article' };
}) {
  const hlSource = highlightSource ?? { id: file.id, title: file.title, type: 'file' as const };
  const router = useRouter();
  const act = useAction();
  const { data: annotations = [] } = useAnnotations(file.id);
  const { data: homes = [] } = useMemberships(file.id);
  const { data: collections = [] } = useCollections();

  const pdfRef = useRef<PdfDoc | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [page, setPage] = useState(initialPage);
  const [scale, setScale] = useState(1);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [left, setLeft] = useState<'thumbs' | 'outline' | 'search' | null>(null);
  const [right, setRight] = useState<'highlights' | 'notes' | 'info' | null>(null);
  const [hasOutline, setHasOutline] = useState<boolean | null>(null);

  const [query, setQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [results, setResults] = useState<{ page: number; snippet: string }[] | null>(null);
  const [searching, setSearching] = useState(false);
  const textCache = useRef<Map<number, string>>(new Map());

  const [sel, setSel] = useState<Sel | null>(null);
  const viewer = useRef<HTMLDivElement>(null);
  const pageBox = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);

  // Panels open by default on wide screens.
  useEffect(() => {
    if (embedded) {
      if (window.innerWidth >= 1024) setRight('highlights');
    } else if (window.innerWidth >= 1280) {
      setLeft('thumbs');
      setRight('highlights');
    }
  }, []);

  // Fit the page to the available width.
  useEffect(() => {
    const el = viewer.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const pageWidth = Math.max(240, Math.min(width - 32, 1100) * scale);

  const go = useCallback(
    (n: number) => {
      if (!numPages) return;
      setPage(Math.min(Math.max(1, n), numPages));
      setSel(null);
    },
    [numPages],
  );

  // Keyboard: ← → to turn pages (not while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') go(page + 1);
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(page - 1);
      if (e.key === 'Escape') {
        setSel(null);
        setFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, page]);

  // Capture text selections on the page (mouse and touch).
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const check = () => {
      if (t) clearTimeout(t);
      t = setTimeout(() => {
        const s = window.getSelection();
        const box = pageBox.current;
        if (!s || s.isCollapsed || !box || s.rangeCount === 0) return;
        const range = s.getRangeAt(0);
        if (!box.contains(range.commonAncestorContainer)) return;
        const quote = s.toString().replace(/\s+/g, ' ').trim();
        if (quote.length < 2) return;
        const b = box.getBoundingClientRect();
        const rects = Array.from(range.getClientRects())
          .filter((r) => r.width > 1 && r.height > 1)
          .map((r) => ({ x: (r.left - b.left) / b.width, y: (r.top - b.top) / b.height, w: r.width / b.width, h: r.height / b.height }));
        if (rects.length) setSel({ page, quote, rects });
      }, 250);
    };
    document.addEventListener('selectionchange', check);
    document.addEventListener('mouseup', check);
    return () => {
      if (t) clearTimeout(t);
      document.removeEventListener('selectionchange', check);
      document.removeEventListener('mouseup', check);
    };
  }, [page]);

  const pageText = useCallback(async (n: number) => {
    const cached = textCache.current.get(n);
    if (cached !== undefined) return cached;
    const pdf = pdfRef.current;
    if (!pdf) return '';
    const p = await pdf.getPage(n);
    const c = await p.getTextContent();
    const text = c.items.map((it) => ('str' in it ? it.str : '')).join(' ').replace(/\s+/g, ' ');
    textCache.current.set(n, text);
    return text;
  }, []);

  async function runSearch() {
    const q = query.trim().toLowerCase();
    setActiveQuery(query.trim());
    if (!q) return setResults(null);
    setSearching(true);
    const found: { page: number; snippet: string }[] = [];
    for (let n = 1; n <= numPages; n++) {
      const text = await pageText(n);
      const i = text.toLowerCase().indexOf(q);
      if (i >= 0) found.push({ page: n, snippet: text.slice(Math.max(0, i - 50), i + q.length + 70) });
    }
    setResults(found);
    setSearching(false);
    if (found.length && !found.some((f) => f.page === page)) go(found[0].page);
  }

  const textRenderer = useCallback(
    ({ str }: { str: string }) => {
      const safe = escapeHtml(str);
      const q = activeQuery.trim();
      if (!q) return safe;
      const re = new RegExp(escapeHtml(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
      return safe.replace(re, (m) => `<mark class="bk-pdf-hit">${m}</mark>`);
    },
    [activeQuery],
  );

  const pageNotes = annotations.filter((a) => a.page_number === page);
  const citation = `${file.title}, p. ${sel?.page ?? page}`;
  const href = typeof window !== 'undefined' ? `${window.location.origin}/files/${file.id}?page=${sel?.page ?? page}` : undefined;
  const homeCollection = homes.find((m) => m.collections && !m.collections.deleted_at)?.collection_id ?? collections.find((c) => !c.archived_at)?.id ?? null;

  async function highlight(color: string, note = '') {
    if (!sel) return;
    const s = sel;
    setSel(null);
    window.getSelection()?.removeAllRanges();
    await act(() => docs.addAnnotation({ file_id: file.id, page_number: s.page, quote: s.quote, note, color, rects: s.rects }), note ? 'Note saved' : 'Highlighted');
    setRight((r) => r ?? 'highlights');
  }

  async function withSelection(fn: (s: Sel) => Promise<void>) {
    if (!sel) return;
    const s = sel;
    setSel(null);
    window.getSelection()?.removeAllRanges();
    try {
      await fn(s);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  const docOptions = useMemo(() => ({ isEvalSupported: false }), []);

  return (
    <div className={cn('flex flex-col bg-bg', fullscreen ? 'fixed inset-0 z-40' : embedded ? 'h-full' : 'h-[calc(100dvh-3.5rem)]')}>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1 border-b border-line bg-surface px-2 py-1.5">
        <IconButton label="Pages, outline and search" onClick={() => setLeft((l) => (l ? null : 'thumbs'))}>
          <PanelLeft className="h-4 w-4" />
        </IconButton>
        {!embedded && <span className="mx-1 hidden min-w-0 max-w-[16rem] truncate text-sm font-medium text-ink sm:inline">{file.title}</span>}
        <span className="flex-1" />
        <IconButton label="Previous page" onClick={() => go(page - 1)} disabled={page <= 1}>
          <ChevronLeft className="h-4 w-4" />
        </IconButton>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const v = Number(new FormData(e.currentTarget).get('p'));
            if (v) go(v);
          }}
          className="flex items-center gap-1 text-sm text-muted"
        >
          <input
            key={page}
            name="p"
            defaultValue={page}
            inputMode="numeric"
            aria-label="Page number"
            className="h-8 w-12 rounded-md border border-line bg-bg text-center text-ink"
          />
          / {numPages || '…'}
        </form>
        <IconButton label="Next page" onClick={() => go(page + 1)} disabled={page >= numPages}>
          <ChevronRight className="h-4 w-4" />
        </IconButton>
        <span className="mx-1 h-5 w-px bg-line" />
        <IconButton label="Zoom out" onClick={() => setScale((s) => Math.max(0.5, +(s - 0.15).toFixed(2)))}>
          <Minus className="h-4 w-4" />
        </IconButton>
        <button type="button" onClick={() => setScale(1)} className="h-8 rounded-md px-1.5 text-xs text-muted hover:bg-surface-2" title="Fit width">
          {Math.round(scale * 100)}%
        </button>
        <IconButton label="Zoom in" onClick={() => setScale((s) => Math.min(3, +(s + 0.15).toFixed(2)))}>
          <Plus className="h-4 w-4" />
        </IconButton>
        <span className="mx-1 h-5 w-px bg-line" />
        <button
          type="button"
          onClick={() => openHighlightDialog({ sourceId: hlSource.id, sourceTitle: hlSource.title, sourceType: hlSource.type, kind: 'figure', page, anchor: { file_id: file.id } })}
          className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs text-ink hover:bg-surface-2"
          title="Save a figure, table or image on this page as a Knowledge Highlight"
        >
          <Sparkles className="h-3.5 w-3.5 text-accent" /> <span className="hidden md:inline">Figure / table</span>
        </button>
        {!embedded && (
          <IconButton label={fullscreen ? 'Exit full screen' : 'Full screen'} onClick={() => setFullscreen((f) => !f)}>
            {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </IconButton>
        )}
        <IconButton label="Highlights, notes and details" onClick={() => setRight((r) => (r ? null : 'highlights'))}>
          <PanelRight className="h-4 w-4" />
        </IconButton>
        {fullscreen && (
          <IconButton label="Close full screen" onClick={() => setFullscreen(false)}>
            <X className="h-4 w-4" />
          </IconButton>
        )}
      </div>

      {file.text_status === 'needs_ocr' && (
        <div className="border-b border-line bg-amber-50 px-4 py-1.5 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          This looks like a scanned PDF: it has no selectable text, so highlighting and search won’t work until OCR is added (planned for a later phase).
        </div>
      )}

      <Document
        file={url}
        options={docOptions}
        className="relative flex min-h-0 flex-1"
        loading={
          <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted">
            <Spinner /> Opening PDF…
          </div>
        }
        onLoadSuccess={(pdf) => {
          pdfRef.current = pdf;
          setNumPages(pdf.numPages);
          setPage((p) => Math.min(Math.max(1, p), pdf.numPages));
        }}
        onLoadError={(e) => setLoadError(e.message)}
        error={
          <div className="m-6 rounded-xl border border-line bg-surface p-4 text-sm text-muted">
            The PDF could not be opened{loadError ? `: ${loadError}` : ''}. Try downloading it instead.
          </div>
        }
      >
        {/* Left panel */}
        {left && (
          <aside className="absolute inset-y-0 left-0 z-20 flex w-60 flex-col border-r border-line bg-surface shadow-xl lg:static lg:shadow-none">
            <div className="flex gap-1 border-b border-line p-1.5">
              {(
                [
                  ['thumbs', 'Pages'],
                  ['outline', 'Outline'],
                  ['search', 'Search'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLeft(id)}
                  className={cn('flex-1 rounded-md py-1.5 text-xs', left === id ? 'bg-accent-soft font-medium text-accent' : 'text-muted hover:bg-surface-2')}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {left === 'thumbs' &&
                Array.from({ length: Math.min(numPages, 300) }, (_, i) => i + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => go(n)}
                    className={cn('mb-2 block w-full rounded-lg border-2 p-1 text-center text-xs text-muted', n === page ? 'border-accent' : 'border-transparent hover:border-line')}
                  >
                    <Thumbnail pageNumber={n} width={180} className="pointer-events-none mx-auto overflow-hidden rounded" />
                    {n}
                  </button>
                ))}
              {left === 'outline' && (
                <div className="text-sm [&_a]:block [&_a]:rounded [&_a]:px-1.5 [&_a]:py-1 [&_a]:text-ink [&_a:hover]:bg-surface-2 [&_ul]:pl-3">
                  <Outline onLoadSuccess={(o) => setHasOutline(Boolean(o && o.length))} onItemClick={({ pageNumber }) => go(pageNumber)} />
                  {hasOutline === false && <p className="p-2 text-muted">This PDF has no outline.</p>}
                </div>
              )}
              {left === 'search' && (
                <div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      runSearch();
                    }}
                    className="relative"
                  >
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
                    <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search this PDF" className="h-9 pl-8" />
                  </form>
                  {searching && (
                    <p className="mt-2 flex items-center gap-2 text-xs text-muted">
                      <Spinner /> Searching…
                    </p>
                  )}
                  {results && !searching && (
                    <p className="mt-2 text-xs text-muted">
                      {results.length ? `Found on ${results.length} page${results.length === 1 ? '' : 's'}` : 'No matches'}
                    </p>
                  )}
                  <ul className="mt-1 space-y-1">
                    {results?.map((r) => (
                      <li key={r.page}>
                        <button
                          type="button"
                          onClick={() => go(r.page)}
                          className={cn('w-full rounded-lg p-2 text-left text-xs hover:bg-surface-2', r.page === page && 'bg-accent-soft')}
                        >
                          <span className="font-medium text-ink">Page {r.page}</span>
                          <span className="mt-0.5 block text-muted">…{r.snippet}…</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Page */}
        <div ref={viewer} className="relative min-w-0 flex-1 overflow-auto bg-surface-2/60 py-4" onPointerDown={() => sel && setSel(null)}>
          {numPages > 0 && (
            <div ref={pageBox} className="relative mx-auto shadow-md" style={{ width: pageWidth }}>
              <Page
                pageNumber={page}
                width={pageWidth}
                renderAnnotationLayer={false}
                customTextRenderer={textRenderer}
                loading={<div className="flex items-center justify-center bg-white" style={{ width: pageWidth, height: pageWidth * 1.3 }}><Spinner /></div>}
              />
              {pageNotes.map((a) =>
                a.rects.map((r, i) => (
                  <div
                    key={`${a.id}-${i}`}
                    title={a.note || a.quote}
                    className="pointer-events-none absolute rounded-sm mix-blend-multiply"
                    style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%`, background: a.color, opacity: 0.55 }}
                  />
                )),
              )}
              {sel && sel.page === page && (
                <SelectionBar
                  top={Math.max(0, sel.rects[0].y * 100)}
                  onHighlight={highlight}
                  onNote={async () => {
                    const note = await promptText({ title: 'Add a note to this passage', label: 'Note', confirm: 'Save note' });
                    if (note) highlight(COLORS[0], note);
                  }}
                  onNewPage={() =>
                    withSelection(async (s) => {
                      const id = await docs.createPageFromQuote(
                        s.quote.slice(0, 70) + (s.quote.length > 70 ? '…' : ''),
                        s.quote,
                        citation,
                        homeCollection,
                        href,
                      );
                      toast('Knowledge page created');
                      router.push(`/pages/${id}`);
                    })
                  }
                  onAppend={() =>
                    withSelection(async (s) => {
                      const target = await pickItem({ title: 'Add the passage to which page?', types: ['page'] });
                      if (!target) return;
                      await docs.appendQuoteToPage(target.id, s.quote, citation, href);
                      toast(`Added to “${target.title}”`);
                    })
                  }
                  onExplain={() =>
                    withSelection(async (s) => {
                      openAskAi([{ id: file.id, title: file.title, type: 'file' }], `Explain this passage from page ${s.page} in plain language, and how it fits the rest of the document:\n\n"${s.quote.slice(0, 1500)}"`);
                    })
                  }
                  onWorkEntry={() =>
                    withSelection(async (s) => {
                      const target = await pickItem({ title: 'Add the passage to which work entry?', types: ['work_entry'] });
                      if (!target) return;
                      const entry = await journal.getEntry(target.id);
                      if (!entry) return;
                      await journal.updateEntry(target.id, { notes: `${entry.notes ? `${entry.notes}\n\n` : ''}"${s.quote}"\n— ${citation}` });
                      await journal.addLink(target.id, file.id, 'references');
                      toast(`Added to “${target.title}”`);
                    })
                  }
                  onMap={() =>
                    withSelection(async (s) => {
                      const target = await pickItem({ title: 'Add the passage to which map?', types: ['map'] });
                      if (!target) return;
                      const pageId = await docs.createPageFromQuote(s.quote.slice(0, 70) + (s.quote.length > 70 ? '…' : ''), s.quote, citation, homeCollection, href);
                      await journal.addLink(pageId, file.id, 'derived_from');
                      await maps.addNodes(target.id, [{ id: pageId, x: 0, y: 0 }, { id: file.id, x: 260, y: 0 }]);
                      toast(`Added to the map “${target.title}” (as a new page linked to this PDF)`);
                    })
                  }
                  onKnowledge={() =>
                    withSelection(async (s) => {
                      const ann = await docs.addAnnotation({ file_id: file.id, page_number: s.page, quote: s.quote, color: COLORS[0], rects: s.rects });
                      openHighlightDialog({
                        sourceId: hlSource.id,
                        sourceTitle: hlSource.title,
                        sourceType: hlSource.type,
                        content: s.quote,
                        page: s.page,
                        anchor: { file_id: file.id, rects: s.rects },
                        annotationId: ann.id,
                        color: COLORS[0],
                      });
                    })
                  }
                  onClose={() => setSel(null)}
                />
              )}
            </div>
          )}
        </div>

        {/* Right panel */}
        {right && (
          <aside className={cn('absolute inset-y-0 right-0 z-20 flex w-80 flex-col border-l border-line bg-surface shadow-xl', embedded ? 'lg:static lg:shadow-none' : 'xl:static xl:shadow-none')}>
            <div className="flex gap-1 border-b border-line p-1.5">
              {(
                [
                  ['highlights', `Highlights${annotations.length ? ` (${annotations.length})` : ''}`],
                  ['notes', notesLabel],
                  ['info', 'Details'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRight(id)}
                  className={cn('flex-1 rounded-md py-1.5 text-xs', right === id ? 'bg-accent-soft font-medium text-accent' : 'text-muted hover:bg-surface-2')}
                >
                  {label}
                </button>
              ))}
              <IconButton label="Close panel" onClick={() => setRight(null)} className="h-7 w-7">
                <X className="h-3.5 w-3.5" />
              </IconButton>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {right === 'highlights' && <HighlightList annotations={annotations} current={page} onGo={go} />}
              {right === 'notes' && notesPanel}
              {right === 'notes' && !notesPanel && (
                <div className="space-y-3">
                  <p className="text-xs text-muted">Notes about this whole document.</p>
                  <AutoSaveText label="Document notes" value={file.notes} onSave={(v) => docs.updateFileNotes(file.id, v)} invalidate={['file', file.id]} className="min-h-40" />
                </div>
              )}
              {right === 'info' && (
                <div className="space-y-5 text-sm">
                  <Block title="Collections">
                    <ItemCollections itemId={file.id} title={file.title} itemType="file" />
                  </Block>
                  <Block title="Tags">
                    <TagRow itemId={file.id} />
                  </Block>
                  <Block title="Extracted information">
                    <p className="text-muted">
                      {file.text_status === 'done'
                        ? `Text extracted (${file.text_length.toLocaleString()} characters) — included in global search.`
                        : file.text_status === 'needs_ocr'
                          ? 'Scanned document — needs OCR before its text can be searched.'
                          : file.text_status === 'failed'
                            ? 'Text extraction failed. Use “Re-index text” in the file menu.'
                            : 'Text extraction pending.'}
                    </p>
                  </Block>
                  <Block title="Related information">
                    <LinkedItems itemId={file.id} />
                  </Block>
                  <AskAiButton id={file.id} title={file.title} type="file" label="Ask AI about this document" />
                </div>
              )}
            </div>
          </aside>
        )}
      </Document>
    </div>
  );
}

function SelectionBar({
  top,
  onHighlight,
  onNote,
  onNewPage,
  onAppend,
  onExplain,
  onWorkEntry,
  onMap,
  onKnowledge,
  onClose,
}: {
  top: number;
  onHighlight: (color: string) => void;
  onNote: () => void;
  onNewPage: () => void;
  onAppend: () => void;
  onExplain: () => void;
  onWorkEntry: () => void;
  onMap: () => void;
  onKnowledge: () => void;
  onClose: () => void;
}) {
  // Keep the text selection alive while pressing these buttons.
  const keep = (e: { preventDefault: () => void; stopPropagation: () => void }) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const btn = 'inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs text-ink hover:bg-surface-2 disabled:opacity-40';
  return (
    <div
      className="absolute left-1/2 z-10 flex max-w-[95%] -translate-x-1/2 -translate-y-full flex-wrap items-center gap-0.5 rounded-xl border border-line bg-surface p-1 shadow-lg"
      style={{ top: `calc(${top}% - 6px)` }}
      onPointerDown={keep}
      onMouseDown={keep}
    >
      {COLORS.map((c) => (
        <button key={c} type="button" className="h-6 w-6 rounded-full border border-line" style={{ background: c }} onClick={() => onHighlight(c)} aria-label="Highlight" title="Highlight" />
      ))}
      <span className="mx-0.5 h-5 w-px bg-line" />
      <button type="button" className={cn(btn, 'font-medium text-accent')} onClick={onKnowledge} title="Save as a Knowledge Highlight (title, notes, keywords)">
        <Sparkles className="h-3.5 w-3.5" /> Knowledge
      </button>
      <button type="button" className={btn} onClick={onNote}>
        <StickyNote className="h-3.5 w-3.5" /> Note
      </button>
      <button type="button" className={btn} onClick={onNewPage}>
        <FilePlus2 className="h-3.5 w-3.5" /> New page
      </button>
      <button type="button" className={btn} onClick={onAppend}>
        <Highlighter className="h-3.5 w-3.5" /> Add to page
      </button>
      <button type="button" className={btn} onClick={onExplain}>
        <Bot className="h-3.5 w-3.5" /> Explain
      </button>
      <button type="button" className={btn} onClick={onWorkEntry}>
        <NotebookPen className="h-3.5 w-3.5" /> Work entry
      </button>
      <button type="button" className={btn} onClick={onMap}>
        <ListTree className="h-3.5 w-3.5" /> Map
      </button>
      <button type="button" className={btn} onClick={onClose} aria-label="Close">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function HighlightList({ annotations, current, onGo }: { annotations: Annotation[]; current: number; onGo: (n: number) => void }) {
  const act = useAction();
  if (!annotations.length) {
    return <p className="text-sm text-muted">Select text on the page to highlight it, add a note, or send it to a knowledge page.</p>;
  }
  return (
    <ul className="space-y-2">
      {annotations.map((a) => (
        <li key={a.id} className={cn('rounded-lg border p-2.5', a.page_number === current ? 'border-accent/50' : 'border-line')}>
          <button type="button" onClick={() => onGo(a.page_number)} className="block w-full text-left">
            <p className="border-l-4 pl-2 text-sm text-ink" style={{ borderColor: a.color }}>
              {a.quote.length > 260 ? `${a.quote.slice(0, 260)}…` : a.quote}
            </p>
          </button>
          {a.note && <p className="mt-1.5 text-xs text-muted">{a.note}</p>}
          <div className="mt-1.5 flex items-center gap-1 text-xs text-muted">
            <span className="flex-1">Page {a.page_number}</span>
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
            <button type="button" className="rounded p-1 hover:bg-surface-2" aria-label="Delete highlight" onClick={() => act(() => docs.deleteAnnotation(a.id), 'Highlight removed')}>
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{title}</h3>
      {children}
    </section>
  );
}

function Later({ icon, title, phase }: { icon: ReactNode; title: string; phase: number }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-dashed border-line px-3 py-2 text-sm text-muted">
      {icon}
      <span className="flex-1">{title}</span>
      <PhaseBadge phase={phase} />
    </div>
  );
}

