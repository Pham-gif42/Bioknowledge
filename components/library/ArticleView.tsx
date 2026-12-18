'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Archive, BookOpenText, Bot, ExternalLink, FileUp, Link2, Network, Pencil, RotateCcw, Star, Trash2 } from 'lucide-react';
import { Button, EmptyState, Field, IconButton, Input, Loading, Menu, Modal, PhaseBadge, Textarea } from '../ui';
import { AutoSaveText, ItemCollections, ReadingSelect } from '../shared';
import { TagRow } from '../pages/TagRow';
import { LinkedItems } from '../journal/LinkedItems';
import { ArticleAiSummary, AskAiButton } from '../ai/AiActions';
import { useAction, useAnnotations, useArticle, useFile } from '@/lib/hooks';
import * as api from '@/lib/api';
import * as docs from '@/lib/docs';
import { confirmAction, openArticleWindow, openMoveDialog, toast } from '@/lib/store';
import { TextHighlighter } from './TextHighlighter';
import { HighlightsPanel, KeywordsPanel } from '../knowledge/KnowledgeSettings';
import { formatDate, safeUrl } from '@/lib/utils';
import { cn } from '@/lib/utils';
import type { Article } from '@/lib/types';

export function ArticleView({ id }: { id: string }) {
  const { data: article, isPending } = useArticle(id);
  const opened = useRef(false);
  useEffect(() => {
    if (article && !opened.current) {
      opened.current = true;
      api.markOpened(id).catch(() => {});
    }
  }, [article, id]);

  if (isPending) return <Loading />;
  if (!article)
    return (
      <div className="mx-auto max-w-xl p-6">
        <EmptyState title="Article not found">It may have been permanently deleted.</EmptyState>
      </div>
    );
  return <ArticleBody a={article} />;
}

function ArticleBody({ a }: { a: Article }) {
  const router = useRouter();
  const act = useAction();
  const [editing, setEditing] = useState(false);
  const pdfInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const { data: pdf } = useFile(a.pdf_file_id);
  const doiUrl = a.doi ? `https://doi.org/${a.doi}` : null;
  const link = safeUrl(a.url);

  const qc = useQueryClient();
  // Save, and keep the cached copy in step so revisiting shows the latest text.
  const save = async (patch: Parameters<typeof docs.updateArticle>[1]) => {
    await docs.updateArticle(a.id, patch);
    qc.setQueryData<Article | null>(['article', a.id], (old) => (old ? ({ ...old, ...patch } as Article) : old));
  };

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-6">
      <div className="mb-3 flex items-center gap-2 text-sm text-muted">
        <Link href="/library" className="hover:text-ink">
          Articles & Files
        </Link>
        <span>›</span>
        <span>Article</span>
      </div>

      {a.deleted_at && (
        <div className="mb-4 flex items-center gap-3 rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm">
          <span className="flex-1">This article is in the trash.</span>
          <Button size="sm" onClick={() => act(() => api.restoreItem(a.id), 'Restored')}>
            <RotateCcw className="h-4 w-4" /> Restore
          </Button>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-[1fr_300px]">
        <div className="min-w-0 space-y-6">
          <header>
            <div className="flex items-start gap-2">
              <h1 className="flex-1 font-serif text-2xl leading-snug text-ink sm:text-3xl">{a.title}</h1>
              <IconButton
                label={a.is_favorite ? 'Remove from favorites' : 'Add to favorites'}
                onClick={() => act(() => api.updateItem(a.id, { is_favorite: !a.is_favorite }))}
              >
                <Star className={cn('h-4 w-4', a.is_favorite && 'fill-current text-amber-500')} />
              </IconButton>
              <Menu
                label="Article options"
                items={[
                  { label: 'Edit details', icon: <Pencil className="h-4 w-4" />, onClick: () => setEditing(true) },
                  { label: 'Link to collection…', icon: <Link2 className="h-4 w-4" />, onClick: () => openMoveDialog({ pageId: a.id, title: a.title, itemType: 'article' }) },
                  a.archived_at
                    ? { label: 'Unarchive', icon: <RotateCcw className="h-4 w-4" />, onClick: () => act(() => api.archiveItem(a.id, false), 'Unarchived') }
                    : { label: 'Archive', icon: <Archive className="h-4 w-4" />, onClick: () => act(() => api.archiveItem(a.id, true), 'Archived') },
                  'sep',
                  {
                    label: 'Move to trash',
                    icon: <Trash2 className="h-4 w-4" />,
                    danger: true,
                    onClick: async () => {
                      const ok = await confirmAction({
                        title: 'Move this article to the trash?',
                        message: 'Its notes go with it. An attached PDF stays in the Files library.',
                        confirm: 'Move to trash',
                        danger: true,
                      });
                      if (ok && (await act(() => api.trashItem(a.id), 'Moved to trash'))) router.push('/library');
                    },
                  },
                ]}
              />
            </div>
            {a.authors.length > 0 && <p className="mt-2 text-sm text-ink">{a.authors.join(', ')}</p>}
            <p className="mt-1 text-sm text-muted">
              {[a.journal, a.publisher && a.publisher !== a.journal ? a.publisher : '', a.published_date].filter(Boolean).join(' · ')}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <Button variant="primary" onClick={() => openArticleWindow(a.id)}>
                <BookOpenText className="h-4 w-4" /> Open reader
              </Button>
              <ReadingSelect value={a.reading_status} onChange={(v) => act(() => save({ reading_status: v }))} />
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
            <div className="mt-3">
              <TagRow itemId={a.id} />
            </div>
          </header>

          {/* PDF */}
          <section className="rounded-2xl border border-line bg-surface p-4">
            {pdf ? (
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-2xl">📕</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-ink">{pdf.file_name}</p>
                  <p className="text-xs text-muted">
                    {docs.formatBytes(pdf.size_bytes)}
                    {pdf.page_count ? ` · ${pdf.page_count} pages` : ''}
                    {pdf.text_status === 'needs_ocr' ? ' · scanned — text search needs OCR' : ''}
                  </p>
                </div>
                <Button variant="secondary" onClick={() => openArticleWindow(a.id)}>
                  <BookOpenText className="h-4 w-4" /> Read PDF
                </Button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <p className="flex-1 text-sm text-muted">No PDF attached. Upload one you have legal access to, to read, highlight and annotate it here.</p>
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
            )}
          </section>

          <Section title="Abstract">
            {a.abstract ? <TextHighlighter articleId={a.id} articleTitle={a.title} text={a.abstract} /> : <p className="text-sm text-muted">No abstract. Add one under “Edit details”.</p>}
          </Section>

          <Section title="AI summary">
            <ArticleAiSummary articleId={a.id} saved={a.ai_summary ?? ''} onSaved={(v) => qc.setQueryData<Article | null>(['article', a.id], (old) => (old ? { ...old, ai_summary: v } : old))} />
          </Section>

          <Section title="Personal notes">
            <AutoSaveText label="Personal notes" value={a.personal_notes} invalidate={["article", a.id]} onSave={(v) => save({ personal_notes: v })} placeholder="Your thoughts, context, how this relates to your work…" />
          </Section>
          <div className="grid gap-6 md:grid-cols-3">
            <Section title="Key findings">
              <AutoSaveText label="Key findings" value={a.key_findings} invalidate={["article", a.id]} onSave={(v) => save({ key_findings: v })} />
            </Section>
            <Section title="Limitations">
              <AutoSaveText label="Limitations" value={a.limitations} invalidate={["article", a.id]} onSave={(v) => save({ limitations: v })} />
            </Section>
            <Section title="Open questions">
              <AutoSaveText label="Open questions" value={a.open_questions} invalidate={["article", a.id]} onSave={(v) => save({ open_questions: v })} />
            </Section>
          </div>

          {pdf && <Highlights fileId={pdf.id} />}
        </div>

        <aside className="space-y-5">
          <SideCard title="Collections">
            <ItemCollections itemId={a.id} title={a.title} itemType="article" />
          </SideCard>
          <SideCard title="Details">
            <dl className="space-y-1.5 text-sm">
              <Row k="Added" v={formatDate(a.created_at)} />
              <Row k="Source" v={{ doi: 'DOI lookup', url: 'Web link', pdf: 'PDF upload', manual: 'Manual entry', capture: 'Capture Inbox' }[a.source_type]} />
              <Row k="Modified" v={formatDate(a.updated_at, true)} />
            </dl>
          </SideCard>
          <SideCard title="Keywords">
            <KeywordsPanel itemId={a.id} itemType="article" title={a.title} />
          </SideCard>
          <SideCard title="Knowledge Highlights">
            <HighlightsPanel itemId={a.id} itemType="article" title={a.title} />
          </SideCard>
          <SideCard title="Related information">
            <LinkedItems itemId={a.id} />
          </SideCard>
          <AskAiButton id={a.id} title={a.title} type="article" label="Ask AI about this article" />
        </aside>
      </div>

      {editing && <EditDetails a={a} onClose={() => setEditing(false)} />}
    </div>
  );
}

function Highlights({ fileId }: { fileId: string }) {
  const { data: notes = [] } = useAnnotations(fileId);
  if (!notes.length) return null;
  return (
    <Section title={`Highlights from the PDF (${notes.length})`}>
      <ul className="space-y-2">
        {notes.map((n) => (
          <li key={n.id}>
            <Link href={`/files/${fileId}?page=${n.page_number}`} className="block rounded-lg border border-line bg-surface p-3 hover:bg-surface-2">
              <p className="border-l-4 pl-3 text-sm italic text-ink" style={{ borderColor: n.color }}>
                {n.quote}
              </p>
              {n.note && <p className="mt-2 text-sm text-muted">{n.note}</p>}
              <p className="mt-1 text-xs text-muted">Page {n.page_number}</p>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function EditDetails({ a, onClose }: { a: Article; onClose: () => void }) {
  const act = useAction();
  const [v, setV] = useState({
    title: a.title,
    authors: a.authors.join('\n'),
    journal: a.journal,
    publisher: a.publisher,
    published_date: a.published_date,
    doi: a.doi,
    url: a.url,
    abstract: a.abstract,
  });
  const f = (k: keyof typeof v) => ({ value: v[k], onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }) });

  return (
    <Modal
      title="Edit article details"
      onClose={onClose}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!v.title.trim()}
            onClick={async () => {
              const ok = await act(async () => {
                await api.updateItem(a.id, { title: v.title.trim() });
                await docs.updateArticle(a.id, {
                  authors: v.authors.split('\n').map((x) => x.trim()).filter(Boolean),
                  journal: v.journal,
                  publisher: v.publisher,
                  published_date: v.published_date,
                  doi: v.doi.trim(),
                  url: v.url.trim(),
                  abstract: v.abstract,
                });
              }, 'Saved');
              if (ok) onClose();
            }}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Title">
          <Textarea rows={2} {...f('title')} />
        </Field>
        <Field label="Authors" hint="One per line.">
          <Textarea rows={3} {...f('authors')} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Journal">
            <Input {...f('journal')} />
          </Field>
          <Field label="Publisher">
            <Input {...f('publisher')} />
          </Field>
          <Field label="Publication date">
            <Input {...f('published_date')} />
          </Field>
          <Field label="DOI">
            <Input {...f('doi')} />
          </Field>
        </div>
        <Field label="Original URL">
          <Input {...f('url')} />
        </Field>
        <Field label="Abstract">
          <Textarea rows={6} {...f('abstract')} />
        </Field>
      </div>
    </Modal>
  );
}

function Section({ title, badge, children }: { title: string; badge?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex items-center gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</h2>
        {badge}
      </div>
      {children}
    </section>
  );
}

function SideCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{title}</h3>
      {children}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-muted">{k}</dt>
      <dd className="text-right text-ink">{v}</dd>
    </div>
  );
}

export function Later({ icon, title, phase }: { icon: ReactNode; title: string; phase: number }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-dashed border-line px-3 py-2 text-sm text-muted">
      {icon}
      <span className="flex-1">{title}</span>
      <PhaseBadge phase={phase} />
    </div>
  );
}
