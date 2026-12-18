'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Archive, Bot, ExternalLink, FolderInput, Inbox, Plus, Search, Trash2 } from 'lucide-react';
import { Button, EmptyState, Input, Loading, Modal, PhaseBadge } from '../ui';
import { AutoSaveText } from '../shared';
import { TagRow } from '../pages/TagRow';
import { itemHref } from '../journal/LinkedItems';
import { CaptureAiReview } from '../ai/AiActions';
import { HighlightsPanel, KeywordsPanel } from '../knowledge/KnowledgeSettings';
import { useAction, useCaptures, useCollections, useFile } from '@/lib/hooks';
import * as docs from '@/lib/docs';
import * as api from '@/lib/api';
import { confirmAction, openCapture, toast } from '@/lib/store';
import { CAPTURE_SOURCES, CAPTURE_STATUSES } from '@/lib/constants';
import { cn, errorMessage, safeUrl, timeAgo } from '@/lib/utils';
import type { Capture, CaptureStatus } from '@/lib/types';

export function InboxView({ openId, autoAi = false }: { openId?: string; autoAi?: boolean }) {
  const act = useAction();
  const { data: captures, isPending } = useCaptures();
  const [status, setStatus] = useState<CaptureStatus>('unprocessed');
  const [q, setQ] = useState('');
  const [source, setSource] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [openItem, setOpenItem] = useState<string | null>(openId ?? null);
  const [organizing, setOrganizing] = useState<Capture[] | null>(null);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const x of captures ?? []) c[x.status] = (c[x.status] ?? 0) + 1;
    return c;
  }, [captures]);

  const shown = (captures ?? []).filter(
    (c) =>
      c.status === status &&
      (!source || c.source_type === source) &&
      (!q.trim() || `${c.title} ${c.original_text} ${c.personal_notes} ${c.source_url}`.toLowerCase().includes(q.trim().toLowerCase())),
  );
  const chosen = shown.filter((c) => selected.includes(c.id));
  const current = (captures ?? []).find((c) => c.id === openItem) ?? null;

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl text-ink">Capture Inbox</h1>
          <p className="mt-1 text-sm text-muted">Save first, organise later. Originals are always kept as captured.</p>
        </div>
        <Button variant="primary" onClick={() => openCapture()}>
          <Plus className="h-4 w-4" /> Capture
        </Button>
      </div>

      <div className="mt-5 flex flex-wrap gap-1 border-b border-line" role="tablist">
        {CAPTURE_STATUSES.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={status === s.id}
            onClick={() => {
              setStatus(s.id);
              setSelected([]);
            }}
            className={cn(
              '-mb-px border-b-2 px-3 py-2 text-sm',
              status === s.id ? 'border-accent font-medium text-ink' : 'border-transparent text-muted hover:text-ink',
            )}
          >
            {s.label} <span className="text-xs text-muted">{counts[s.id] ?? 0}</span>
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter the inbox" className="h-9 pl-9" />
        </div>
        <select
          value={source}
          onChange={(e) => setSource(e.target.value)}
          className="h-9 rounded-lg border border-line bg-surface px-2 text-sm"
          aria-label="Source type"
        >
          <option value="">All sources</option>
          {CAPTURE_SOURCES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.icon} {s.label}
            </option>
          ))}
        </select>
      </div>

      {chosen.length > 0 && (
        <div className="sticky top-0 z-10 mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface p-2 shadow-sm">
          <span className="px-2 text-sm font-medium">{chosen.length} selected</span>
          <Button size="sm" variant="primary" onClick={() => setOrganizing(chosen)}>
            <FolderInput className="h-4 w-4" /> Organise into collection
          </Button>
          <Button size="sm" onClick={() => act(() => docs.setCaptureStatus(chosen.map((c) => c.id), 'under_review'), 'Marked for review').then(() => setSelected([]))}>
            Mark for review
          </Button>
          <Button size="sm" onClick={() => act(() => docs.setCaptureStatus(chosen.map((c) => c.id), 'archived'), 'Archived').then(() => setSelected([]))}>
            <Archive className="h-4 w-4" /> Archive
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected([])}>
            Clear
          </Button>
        </div>
      )}

      <div className="mt-4">
        {isPending ? (
          <Loading />
        ) : shown.length === 0 ? (
          <EmptyState icon={<Inbox />} title={status === 'unprocessed' ? 'Inbox zero' : 'Nothing here'}>
            {status === 'unprocessed' ? 'Use Capture to save notes, links, conversations, transcripts or files.' : 'Items appear here when they reach this status.'}
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            <li className="flex items-center gap-3 px-3 py-2 text-xs text-muted">
              <input
                type="checkbox"
                aria-label="Select all"
                className="h-4 w-4 accent-[var(--accent)]"
                checked={chosen.length === shown.length}
                onChange={() => setSelected(chosen.length === shown.length ? [] : shown.map((c) => c.id))}
              />
              Select all
            </li>
            {shown.map((c) => {
              const src = CAPTURE_SOURCES.find((s) => s.id === c.source_type);
              return (
                <li key={c.id} className="flex items-start gap-3 px-3 py-3">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 accent-[var(--accent)]"
                    checked={selected.includes(c.id)}
                    onChange={() => toggle(c.id)}
                    aria-label={`Select ${c.title}`}
                  />
                  <button type="button" onClick={() => setOpenItem(c.id)} className="min-w-0 flex-1 text-left">
                    <div className="flex items-center gap-2">
                      <span>{src?.icon}</span>
                      <span className="truncate font-medium text-ink">{c.title}</span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-sm text-muted">{c.original_text || c.source_url || src?.label}</p>
                    <p className="mt-1 text-xs text-muted">
                      {src?.label} · {timeAgo(c.created_at)}
                      {c.file_id ? ' · file attached' : ''}
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {current && <CaptureDetail capture={current} autoAi={autoAi && current.id === openId} onClose={() => setOpenItem(null)} onOrganize={() => setOrganizing([current])} />}
      {organizing && (
        <OrganizeDialog
          items={organizing}
          onClose={() => setOrganizing(null)}
          onDone={() => {
            setOrganizing(null);
            setSelected([]);
            setOpenItem(null);
          }}
        />
      )}
    </div>
  );
}

function CaptureDetail({ capture: c, onClose, onOrganize, autoAi = false }: { capture: Capture; onClose: () => void; onOrganize: () => void; autoAi?: boolean }) {
  const router = useRouter();
  const [aiOpen, setAiOpen] = useState(autoAi);
  const act = useAction();
  const qc = useQueryClient();
  const { data: file } = useFile(c.file_id);
  const src = CAPTURE_SOURCES.find((s) => s.id === c.source_type);
  const link = safeUrl(c.source_url);
  const resultHref = c.result_item_id ? `/go/${c.result_item_id}` : null;

  return (
    <Modal
      title={c.title}
      onClose={onClose}
      wide
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            className="text-danger"
            onClick={async () => {
              if (await confirmAction({ title: 'Move this capture to the trash?', message: 'You can restore it from Archive & Trash.', confirm: 'Move to trash', danger: true })) {
                if (await act(() => api.trashItem(c.id), 'Moved to trash')) onClose();
              }
            }}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
          <Button variant="ghost" onClick={() => setAiOpen(true)}>
            <Bot className="h-4 w-4" /> {c.ai_suggestions ? 'AI suggestions' : 'Process with AI'}
          </Button>
          <span className="flex-1" />
          {c.status !== 'archived' && (
            <Button onClick={() => act(() => docs.setCaptureStatus([c.id], 'archived'), 'Archived').then(onClose)}>
              <Archive className="h-4 w-4" /> Archive
            </Button>
          )}
          {c.status === 'unprocessed' && (
            <Button onClick={() => act(() => docs.setCaptureStatus([c.id], 'under_review'), 'Marked for review')}>Mark for review</Button>
          )}
          <Button variant="primary" onClick={onOrganize}>
            <FolderInput className="h-4 w-4" /> {c.status === 'organized' ? 'Organise again' : 'Organise'}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        <p className="text-xs text-muted">
          {src?.icon} {src?.label} · captured {timeAgo(c.created_at)}
        </p>
        {resultHref && (
          <Link href={resultHref} className="inline-flex items-center gap-1 rounded-lg bg-accent-soft px-3 py-1.5 text-accent">
            Open the organised result <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        )}
        {link && (
          <a href={link} target="_blank" rel="noopener noreferrer nofollow" className="block break-all text-accent underline">
            {c.source_url}
          </a>
        )}
        {c.original_text && (
          <section>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Original (unchanged)</h3>
            <pre className="max-h-[40vh] overflow-y-auto whitespace-pre-wrap rounded-lg bg-surface-2 p-3 font-sans text-sm text-ink">{c.original_text}</pre>
          </section>
        )}
        {file && (
          <Link href={`/files/${file.id}`} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 hover:bg-surface-2">
            📎 <span className="flex-1 truncate">{file.file_name}</span>
            <span className="text-xs text-muted">{docs.formatBytes(file.size_bytes)}</span>
          </Link>
        )}
        <section>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Personal notes</h3>
          <AutoSaveText label="Personal notes" value={c.personal_notes} invalidate={["captures"]} onSave={async (v) => {
              await docs.updateCapture(c.id, { personal_notes: v });
              qc.setQueryData<Capture[]>(['captures'], (list) => list?.map((x) => (x.id === c.id ? { ...x, personal_notes: v } : x)));
            }} />
        </section>
        <TagRow itemId={c.id} />
        <section>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Keywords</h3>
          <KeywordsPanel itemId={c.id} itemType="capture" title={c.title} />
        </section>
        <section>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Knowledge Highlights</h3>
          <HighlightsPanel itemId={c.id} itemType="capture" title={c.title} />
        </section>
        {c.ai_suggestions?.accepted && (
          <section className="rounded-lg border border-dashed border-line p-3">
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">AI summary (accepted, stored separately)</h3>
            <p className="whitespace-pre-line text-ink">{c.ai_suggestions.summary}</p>
          </section>
        )}
      </div>
      {aiOpen && (
        <CaptureAiReview
          capture={c}
          onClose={() => setAiOpen(false)}
          onOrganized={(href) => {
            setAiOpen(false);
            onClose();
            router.push(href);
          }}
        />
      )}
    </Modal>
  );
}

function OrganizeDialog({ items, onClose, onDone }: { items: Capture[]; onClose: () => void; onDone: () => void }) {
  const router = useRouter();
  const act = useAction();
  const { data: collections = [] } = useCollections();
  const live = collections.filter((c) => !c.archived_at);
  const [collectionId, setCollectionId] = useState(items[0]?.destination_collection_id ?? '');
  const [busy, setBusy] = useState(false);

  async function go() {
    if (!collectionId) return;
    setBusy(true);
    let last: { id: string; type: string } | null = null;
    let failed = 0;
    await act(async () => {
      for (const c of items) {
        try {
          last = await docs.organizeCapture(c, collectionId);
        } catch (e) {
          failed += 1;
          toast(`“${c.title}”: ${errorMessage(e)}`, 'error');
        }
      }
    });
    setBusy(false);
    if (failed < items.length) {
      toast(items.length === 1 ? 'Organised' : `Organised ${items.length - failed} of ${items.length}`);
      onDone();
      const one = last as { id: string; type: string } | null;
      if (items.length === 1 && one) router.push(itemHref(one.type, one.id));
    }
  }

  return (
    <Modal
      title={items.length === 1 ? 'Organise into a collection' : `Organise ${items.length} items`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={go} disabled={!collectionId || busy}>
            {busy ? 'Organising…' : 'Organise'}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-sm">
        <select
          value={collectionId}
          onChange={(e) => setCollectionId(e.target.value)}
          className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm"
          aria-label="Collection"
        >
          <option value="">Choose a collection…</option>
          {live.map((c) => (
            <option key={c.id} value={c.id}>
              {c.icon} {c.name}
            </option>
          ))}
        </select>
        <ul className="space-y-1 text-muted">
          <li>• Notes, conversations, transcripts and web text become a <b className="text-ink">page</b>.</li>
          <li>• Articles and DOIs become an <b className="text-ink">article</b> (details looked up automatically).</li>
          <li>• Meeting transcripts become a <b className="text-ink">meeting record</b>; work updates become a <b className="text-ink">Work Journal entry</b>.</li>
          <li>• Files are <b className="text-ink">linked</b> to the collection — stored once.</li>
        </ul>
        <p className="text-xs text-muted">The original capture stays in the Inbox under “Organized”, unchanged.</p>
      </div>
    </Modal>
  );
}
