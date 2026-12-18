'use client';

/**
 * The article reader window: opens over the current page, so you can read,
 * highlight and take notes without leaving the list you came from.
 * - With a PDF: the full PDF reader (highlights, notes, search, outline).
 * - Without a PDF: the abstract in a reading layout, with highlighting.
 * Notes are the article's own notes, the same ones as on the article page.
 */
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpenText, ExternalLink, FileUp, Maximize2, Minimize2, NotebookPen, PanelRightClose, PanelRightOpen, Star, X } from 'lucide-react';
import { Button, EmptyState, IconButton, Loading } from '../ui';
import { AutoSaveText, ItemCollections, ReadingSelect } from '../shared';
import { TagRow } from '../pages/TagRow';
import { LinkedItems } from '../journal/LinkedItems';
import { ArticleAiSummary, AskAiButton } from '../ai/AiActions';
import { TextHighlighter, HighlightActions, placeHighlights } from './TextHighlighter';
import { HighlightsPanel, KeywordsPanel } from '../knowledge/KnowledgeSettings';
import { useAction, useAnnotations, useArticle, useArticleAnnotations, useFile } from '@/lib/hooks';
import * as api from '@/lib/api';
import * as docs from '@/lib/docs';
import { closeArticleWindow, useDialog, useReader } from '@/lib/store';
import { cn, errorMessage, safeUrl } from '@/lib/utils';
import type { Article } from '@/lib/types';

const PdfReader = dynamic(() => import('./PdfReader'), { ssr: false, loading: () => <Loading label="Loading the PDF reader…" /> });

/** Mounted once in the app shell. */
export function ArticleWindowHost() {
  const id = useReader();
  const pathname = usePathname();
  const first = useRef(pathname);
  // Following a link out of the window (e.g. to a new page) closes it.
  useEffect(() => {
    if (pathname !== first.current) {
      first.current = pathname;
      closeArticleWindow();
    }
  }, [pathname]);
  if (!id) return null;
  return <ArticleWindow key={id} id={id} />;
}

function ArticleWindow({ id }: { id: string }) {
  const { data: article, isPending } = useArticle(id);
  const dialog = useDialog();
  const [max, setMax] = useState(false);

  // Escape closes the window (unless a dialog is open on top of it).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || dialog) return;
      if (window.getSelection()?.toString()) return;
      closeArticleWindow();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog]);

  // Keep the page behind still while the window is open.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const opened = useRef(false);
  useEffect(() => {
    if (article && !opened.current) {
      opened.current = true;
      api.markOpened(id).catch(() => {});
    }
  }, [article, id]);

  return (
    <div
      className={cn('fixed inset-0 z-40 flex items-center justify-center bg-black/45 backdrop-blur-[2px]', max ? 'p-0' : 'p-0 sm:p-5 lg:p-8')}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closeArticleWindow();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={article?.title ?? 'Article'}
        className={cn(
          'flex h-full w-full flex-col overflow-hidden border border-line bg-bg shadow-2xl transition-[max-width,border-radius] duration-200',
          max ? 'max-w-none rounded-none' : 'sm:h-[92dvh] sm:max-w-7xl sm:rounded-2xl',
        )}
      >
        {isPending ? (
          <>
            <TitleBar max={max} setMax={setMax} />
            <Loading />
          </>
        ) : !article ? (
          <>
            <TitleBar max={max} setMax={setMax} />
            <div className="p-6">
              <EmptyState title="Article not found">It may have been permanently deleted.</EmptyState>
            </div>
          </>
        ) : (
          <WindowBody a={article} max={max} setMax={setMax} />
        )}
      </div>
    </div>
  );
}

function TitleBar({ a, max, setMax, tab, setTab }: { a?: Article; max: boolean; setMax: (v: boolean) => void; tab?: 'read' | 'notes'; setTab?: (t: 'read' | 'notes') => void }) {
  const act = useAction();
  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-line bg-surface px-3 py-2">
      {/* Window controls */}
      <div className="hidden items-center gap-1.5 pr-1 sm:flex">
        <button type="button" aria-label="Close window" onClick={closeArticleWindow} className="group flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#FF5F57]">
          <X className="h-2.5 w-2.5 text-black/60 opacity-0 group-hover:opacity-100" strokeWidth={3} />
        </button>
        <button type="button" aria-label={max ? 'Restore window size' : 'Maximize window'} onClick={() => setMax(!max)} className="group flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#28C840]">
          {max ? <Minimize2 className="h-2 w-2 text-black/60 opacity-0 group-hover:opacity-100" strokeWidth={3} /> : <Maximize2 className="h-2 w-2 text-black/60 opacity-0 group-hover:opacity-100" strokeWidth={3} />}
        </button>
      </div>

      <div className="min-w-0 flex-1">
        {a && (
          <>
            <p className="truncate font-serif text-[15px] leading-tight text-ink">{a.title}</p>
            <p className="truncate text-xs text-muted">{[a.authors.slice(0, 3).join(', ') + (a.authors.length > 3 ? ' et al.' : ''), a.journal, a.published_date.slice(0, 4)].filter(Boolean).join(' · ')}</p>
          </>
        )}
      </div>

      {tab && setTab && (
        <div className="flex shrink-0 rounded-lg border border-line bg-bg p-0.5 text-sm">
          {(
            [
              ['read', 'Read', <BookOpenText key="r" className="h-3.5 w-3.5" />],
              ['notes', 'Notes', <NotebookPen key="n" className="h-3.5 w-3.5" />],
            ] as const
          ).map(([k, label, icon]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={cn('inline-flex h-8 items-center gap-1.5 rounded-md px-2.5', tab === k ? 'bg-accent-soft font-medium text-accent' : 'text-muted hover:text-ink')}
            >
              {icon}
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>
      )}

      {a && (
        <>
          <IconButton label={a.is_favorite ? 'Remove from favorites' : 'Add to favorites'} onClick={() => act(() => api.updateItem(a.id, { is_favorite: !a.is_favorite }))}>
            <Star className={cn('h-4 w-4', a.is_favorite && 'fill-current text-amber-500')} />
          </IconButton>
          <Link href={`/articles/${a.id}`} onClick={closeArticleWindow} title="Open the full article page" aria-label="Open the full article page" className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink">
            <ExternalLink className="h-4 w-4" />
          </Link>
        </>
      )}
      <IconButton label={max ? 'Restore window size' : 'Maximize window'} onClick={() => setMax(!max)} className="hidden sm:inline-flex">
        {max ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
      </IconButton>
      <IconButton label="Close" onClick={closeArticleWindow}>
        <X className="h-4 w-4" />
      </IconButton>
    </div>
  );
}

function WindowBody({ a, max, setMax }: { a: Article; max: boolean; setMax: (v: boolean) => void }) {
  const [tab, setTab] = useState<'read' | 'notes'>('read');
  const { data: pdf, isPending: pdfPending } = useFile(a.pdf_file_id);
  const { data: url, error: urlError } = useQuery({
    queryKey: ['signed-url', pdf?.storage_path],
    queryFn: () => docs.signedUrl(pdf!.storage_path),
    enabled: Boolean(pdf?.storage_path),
    staleTime: 45 * 60 * 1000,
  });

  return (
    <>
      <TitleBar a={a} max={max} setMax={setMax} tab={tab} setTab={setTab} />
      <div className="relative min-h-0 flex-1">
        {tab === 'notes' ? (
          <div className="h-full overflow-y-auto">
            <FullNotes a={a} />
          </div>
        ) : a.pdf_file_id && (pdfPending || (pdf && !url && !urlError)) ? (
          <Loading label="Opening the PDF…" />
        ) : pdf && url ? (
          <PdfReader file={pdf} url={url} embedded notesLabel="Article notes" notesPanel={<ArticleNotes a={a} compact />} highlightSource={{ id: a.id, title: a.title, type: 'article' }} />
        ) : (
          <AbstractReader a={a} error={urlError ? errorMessage(urlError) : null} />
        )}
      </div>
    </>
  );
}

/** Reading view for articles without a PDF: the abstract, highlightable, with notes beside it. */
function AbstractReader({ a, error }: { a: Article; error: string | null }) {
  const act = useAction();
  const [side, setSide] = useState(true);
  const pdfInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const doiUrl = a.doi ? `https://doi.org/${a.doi}` : null;
  const link = safeUrl(a.url);

  return (
    <div className="flex h-full">
      <div className="min-w-0 flex-1 overflow-y-auto">
        <article className="mx-auto max-w-2xl px-5 pb-20 pt-8 sm:px-8">
          <h1 className="font-serif text-2xl leading-snug text-ink sm:text-[1.75rem]">{a.title}</h1>
          {a.authors.length > 0 && <p className="mt-3 text-sm text-ink">{a.authors.join(', ')}</p>}
          <p className="mt-1 text-sm text-muted">{[a.journal, a.publisher && a.publisher !== a.journal ? a.publisher : '', a.published_date].filter(Boolean).join(' · ')}</p>
          <div className="mt-3 flex flex-wrap gap-2 text-sm">
            {doiUrl && (
              <a href={doiUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-accent hover:bg-surface-2">
                DOI {a.doi} <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            {link && link !== doiUrl && (
              <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-accent hover:bg-surface-2">
                Original source <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>

          <hr className="my-6 border-line" />
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">Abstract</h2>
          {a.abstract ? (
            <TextHighlighter articleId={a.id} articleTitle={a.title} text={a.abstract} />
          ) : (
            <p className="text-sm text-muted">No abstract saved. Add one under “Edit details” on the full article page.</p>
          )}

          <div className="mt-8 rounded-2xl border border-dashed border-line bg-surface p-4">
            {error && <p className="mb-2 text-sm text-danger">Could not open the attached PDF: {error}</p>}
            <div className="flex flex-wrap items-center gap-3">
              <p className="flex-1 text-sm text-muted">Attach the PDF (one you have legal access to) to read and highlight the full paper in this window.</p>
              <Button onClick={() => pdfInput.current?.click()} disabled={uploading}>
                <FileUp className="h-4 w-4" /> {uploading ? 'Uploading…' : 'Upload PDF'}
              </Button>
              <input
                ref={pdfInput}
                type="file"
                accept=".pdf"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  setUploading(true);
                  await act(() => docs.attachPdf(a.id, f), 'PDF attached');
                  setUploading(false);
                }}
              />
            </div>
          </div>
        </article>
      </div>

      <button
        type="button"
        onClick={() => setSide(!side)}
        aria-label={side ? 'Hide notes' : 'Show notes'}
        title={side ? 'Hide notes' : 'Show notes'}
        className="absolute right-3 top-3 z-10 hidden h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-muted shadow-sm hover:text-ink lg:flex"
        style={side ? { right: 'calc(20rem + 0.75rem)' } : undefined}
      >
        {side ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
      </button>
      {side && (
        <aside className="hidden w-80 shrink-0 overflow-y-auto border-l border-line bg-surface p-4 lg:block">
          <ArticleNotes a={a} compact />
        </aside>
      )}
    </div>
  );
}

/** The article's own notes, editable in the window. */
function ArticleNotes({ a, compact }: { a: Article; compact?: boolean }) {
  const act = useAction();
  const qc = useQueryClient();
  const save = async (patch: Parameters<typeof docs.updateArticle>[1]) => {
    await docs.updateArticle(a.id, patch);
    qc.setQueryData<Article | null>(['article', a.id], (old) => (old ? ({ ...old, ...patch } as Article) : old));
  };
  const inv = ['article', a.id];
  return (
    <div className="space-y-4">
      <Block title="Reading status">
        <ReadingSelect value={a.reading_status} onChange={(v) => act(() => save({ reading_status: v }))} />
      </Block>
      <Block title="Personal notes">
        <AutoSaveText label="Personal notes" value={a.personal_notes} invalidate={inv} onSave={(v) => save({ personal_notes: v })} placeholder="Your thoughts while reading…" className={compact ? 'min-h-32' : 'min-h-40'} />
      </Block>
      <Block title="Key findings">
        <AutoSaveText label="Key findings" value={a.key_findings} invalidate={inv} onSave={(v) => save({ key_findings: v })} />
      </Block>
      <Block title="Limitations">
        <AutoSaveText label="Limitations" value={a.limitations} invalidate={inv} onSave={(v) => save({ limitations: v })} />
      </Block>
      <Block title="Open questions">
        <AutoSaveText label="Open questions" value={a.open_questions} invalidate={inv} onSave={(v) => save({ open_questions: v })} />
      </Block>
      {compact && <AbstractHighlights a={a} />}
    </div>
  );
}

function FullNotes({ a }: { a: Article }) {
  const qc = useQueryClient();
  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-5 pb-20 pt-6 sm:px-8 lg:grid-cols-[1fr_280px]">
      <div className="min-w-0 space-y-6">
        <Block title="AI summary">
          <ArticleAiSummary articleId={a.id} saved={a.ai_summary ?? ''} onSaved={(v) => qc.setQueryData<Article | null>(['article', a.id], (old) => (old ? { ...old, ai_summary: v } : old))} />
        </Block>
        <ArticleNotes a={a} />
        <AbstractHighlights a={a} />
        {a.pdf_file_id && <PdfHighlights fileId={a.pdf_file_id} />}
      </div>
      <aside className="space-y-5">
        <Block title="Tags">
          <TagRow itemId={a.id} />
        </Block>
        <Block title="Collections">
          <ItemCollections itemId={a.id} title={a.title} itemType="article" />
        </Block>
        <Block title="Keywords">
          <KeywordsPanel itemId={a.id} itemType="article" title={a.title} />
        </Block>
        <Block title="Knowledge Highlights">
          <HighlightsPanel itemId={a.id} itemType="article" title={a.title} />
        </Block>
        <Block title="Related information">
          <LinkedItems itemId={a.id} />
        </Block>
        <AskAiButton id={a.id} title={a.title} type="article" label="Ask AI about this article" />
      </aside>
    </div>
  );
}

function AbstractHighlights({ a }: { a: Article }) {
  const { data = [] } = useArticleAnnotations(a.id);
  if (!data.length) return null;
  const order = new Map(placeHighlights(a.abstract, data).map((p, i) => [p.a.id, i]));
  const list = [...data].sort((x, y) => (order.get(x.id) ?? 1e9) - (order.get(y.id) ?? 1e9));
  return (
    <Block title={`Abstract highlights (${data.length})`}>
      <ul className="space-y-2">
        {list.map((n) => (
          <li key={n.id} className="rounded-lg border border-line bg-surface p-2.5">
            <p className="border-l-4 pl-2 text-sm text-ink" style={{ borderColor: n.color }}>
              {n.quote}
            </p>
            {n.note && <p className="mt-1.5 text-xs text-muted">{n.note}</p>}
            <HighlightActions a={n} />
          </li>
        ))}
      </ul>
    </Block>
  );
}

function PdfHighlights({ fileId }: { fileId: string }) {
  const { data = [] } = useAnnotations(fileId);
  if (!data.length) return null;
  return (
    <Block title={`PDF highlights (${data.length})`}>
      <ul className="space-y-2">
        {data.map((n) => (
          <li key={n.id} className="rounded-lg border border-line bg-surface p-2.5">
            <p className="border-l-4 pl-2 text-sm text-ink" style={{ borderColor: n.color }}>
              {n.quote}
            </p>
            {n.note && <p className="mt-1.5 text-xs text-muted">{n.note}</p>}
            <div className="flex items-center text-xs text-muted">
              <span className="flex-1">Page {n.page_number}</span>
              <HighlightActions a={n} />
            </div>
          </li>
        ))}
      </ul>
    </Block>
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
