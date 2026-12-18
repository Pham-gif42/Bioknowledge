'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { ExternalLink, Star, Trash2 } from 'lucide-react';
import { Button, EmptyState, Input, Loading, Segmented } from '../ui';
import { AutoSaveText, ItemCollections } from '../shared';
import { TitleField } from '../journal/WorkEntryView';
import { LinkedItems, itemHref } from '../journal/LinkedItems';
import { AskAiButton } from '../ai/AiActions';
import { KnowledgeSettings } from './KnowledgeSettings';
import { useAction, useHighlight } from '@/lib/hooks';
import * as api from '@/lib/api';
import * as kn from '@/lib/knowledge';
import { confirmAction } from '@/lib/store';
import { HIGHLIGHT_KINDS, IMPORTANCE, ITEM_ICON } from '@/lib/constants';
import { cn, formatDate } from '@/lib/utils';
import type { Highlight, HighlightKind } from '@/lib/types';

/** Where to open the original at the right place. */
export function sourceHref(h: Pick<Highlight, 'source_id' | 'source_type' | 'page_number' | 'anchor'>): string | null {
  if (!h.source_id || !h.source_type) return null;
  const fileId = typeof h.anchor?.file_id === 'string' ? (h.anchor.file_id as string) : null;
  if (fileId && h.page_number) return `/files/${fileId}?page=${h.page_number}`;
  if (h.source_type === 'file' && h.page_number) return `/files/${h.source_id}?page=${h.page_number}`;
  return itemHref(h.source_type, h.source_id);
}

export function HighlightView({ id }: { id: string }) {
  const router = useRouter();
  const act = useAction();
  const { data: h, isPending } = useHighlight(id);

  useEffect(() => {
    if (h) api.markOpened(id).catch(() => {});
  }, [h, id]);

  if (isPending) return <Loading />;
  if (!h)
    return (
      <div className="mx-auto max-w-xl p-6">
        <EmptyState title="Highlight not found">It may have been deleted, or the database update (migration 0008) has not been run yet.</EmptyState>
      </div>
    );

  const save = (patch: Parameters<typeof kn.updateHighlight>[1]) => act(() => kn.updateHighlight(h.id, patch));
  const href = sourceHref(h);
  const kind = HIGHLIGHT_KINDS.find((k) => k.id === h.kind);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <Link href="/highlights" className="text-sm text-muted hover:text-ink">
        ← Knowledge Highlights
      </Link>
      <div className="mt-3 flex items-start gap-3">
        <span className="mt-1 text-3xl">{kind?.icon ?? '✨'}</span>
        <div className="min-w-0 flex-1 [&_textarea]:font-serif [&_textarea]:text-2xl">
          <TitleField id={h.id} value={h.title} />
          <p className="mt-1 text-sm text-muted">
            {kind?.label} highlight · saved {formatDate(h.created_at)}
          </p>
        </div>
        <Button
          variant="ghost"
          className="text-danger"
          onClick={async () => {
            if (await confirmAction({ title: 'Move this highlight to the trash?', message: 'Only the highlight is removed. Its source document stays exactly as it is.', confirm: 'Move to trash', danger: true }))
              if (await act(() => api.trashItem(h.id), 'Moved to trash')) router.push('/highlights');
          }}
        >
          <Trash2 className="h-4 w-4" /> Delete
        </Button>
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-6">
          {h.source_id ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface px-4 py-3 text-sm">
              <span className="text-muted">Source</span>
              <span className="text-lg">{ITEM_ICON[h.source_type ?? 'page']}</span>
              <span className="min-w-0 flex-1 font-medium text-ink">{h.source_title ?? 'Deleted item'}</span>
              {h.page_number && <span className="text-muted">page {h.page_number}</span>}
              {h.location && <span className="text-muted">· {h.location}</span>}
              {href && (
                <Link href={href} className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-accent hover:bg-surface-2">
                  Open original <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-line px-4 py-3 text-sm text-muted">No source recorded (the original may have been permanently deleted).</p>
          )}

          <Block title={h.kind === 'text' ? 'Original selected content' : 'Caption or description'}>
            {h.content ? (
              <blockquote className="whitespace-pre-line rounded-xl border-l-4 bg-surface p-4 font-serif text-[1.05rem] leading-8 text-ink" style={{ borderColor: h.color }}>
                {h.content}
              </blockquote>
            ) : (
              <p className="text-sm text-muted">No text saved.</p>
            )}
            <p className="mt-1 text-[11px] text-muted">Kept exactly as selected. Your own thoughts go in the notes below.</p>
          </Block>

          <Block title="Personal notes">
            <AutoSaveText label="Personal notes" value={h.note} invalidate={['highlight', h.id]} onSave={(v) => kn.updateHighlight(h.id, { note: v })} placeholder="Why it matters, how you might use it…" />
          </Block>

          <div className="grid gap-4 sm:grid-cols-2">
            <Block title="Type">
              <Segmented label="Type" value={h.kind} onChange={(k: HighlightKind) => save({ kind: k })} options={HIGHLIGHT_KINDS.map((k) => ({ id: k.id, label: k.label }))} />
            </Block>
            <Block title="Importance">
              <div className="flex gap-1.5">
                {IMPORTANCE.map((i) => (
                  <button key={i.id} type="button" onClick={() => save({ importance: i.id })} className={cn('inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs', h.importance === i.id ? 'border-accent bg-accent-soft text-accent' : 'border-line text-ink hover:bg-surface-2')}>
                    {Array.from({ length: i.id }).map((_, n) => (
                      <Star key={n} className="h-3 w-3 fill-current" />
                    ))}
                    {i.label}
                  </button>
                ))}
              </div>
            </Block>
            <Block title="Page">
              <LazyInput type="number" value={h.page_number ? String(h.page_number) : ''} onCommit={(v) => save({ page_number: v ? Math.max(1, Number(v) || 1) : null })} />
            </Block>
            <Block title="Location">
              <LazyInput value={h.location} placeholder="e.g. Results, Figure 3B" onCommit={(v) => save({ location: v.trim() })} />
            </Block>
          </div>
        </div>

        <aside className="space-y-5">
          <Card title="Keywords & map">
            <KnowledgeSettings itemId={h.id} itemType="highlight" title={h.title} highlights={false} />
          </Card>
          <Card title="Collections">
            <ItemCollections itemId={h.id} title={h.title} itemType="highlight" />
          </Card>
          <Card title="Related information">
            <LinkedItems itemId={h.id} />
          </Card>
          <AskAiButton id={h.id} title={h.title} type="highlight" label="Ask AI about this highlight" />
        </aside>
      </div>
    </div>
  );
}

function LazyInput({ value, onCommit, ...rest }: { value: string; onCommit: (v: string) => void; type?: string; placeholder?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return <Input {...rest} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onCommit(v)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />;
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{title}</h2>
      {children}
    </section>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{title}</h3>
      {children}
    </div>
  );
}
