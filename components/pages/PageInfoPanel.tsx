'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Bot, Link2, Network, Plus, Quote, X } from 'lucide-react';
import { IconButton, PhaseBadge } from '../ui';
import { LinkedItems } from '../journal/LinkedItems';
import { HighlightsPanel, KeywordsPanel } from '../knowledge/KnowledgeSettings';
import { AskAiButton } from '../ai/AiActions';
import { useAction } from '@/lib/hooks';
import * as api from '@/lib/api';
import { openMoveDialog, toast } from '@/lib/store';
import { SENSITIVITY } from '@/lib/constants';
import { formatDate } from '@/lib/utils';
import type { Membership, PageRow, Sensitivity } from '@/lib/types';

/** The right-hand panel: details, collections, sensitivity, and slots for later phases. */
export function PageInfoPanel({ page, memberships, onClose }: { page: PageRow; memberships: Membership[]; onClose: () => void }) {
  const act = useAction();
  const homes = memberships.filter((m) => m.collections && !m.collections.deleted_at);

  return (
    <aside className="fixed inset-y-0 right-0 z-30 w-80 shrink-0 overflow-y-auto border-l border-line bg-surface p-4 shadow-xl xl:static xl:z-auto xl:shadow-none">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-ink">Details</h2>
        <IconButton label="Close details" onClick={onClose}>
          <X className="h-4 w-4" />
        </IconButton>
      </div>

      <dl className="space-y-1.5 text-sm">
        <div className="flex justify-between gap-2">
          <dt className="text-muted">Created</dt>
          <dd className="text-right text-ink">{formatDate(page.created_at, true)}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-muted">Last modified</dt>
          <dd className="text-right text-ink">{formatDate(page.updated_at, true)}</dd>
        </div>
      </dl>

      <Section title="Collections">
        <ul className="space-y-1">
          {homes.map((m) => (
            <li key={m.id} className="flex items-center gap-2 rounded-lg px-1 py-1 text-sm">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: m.collections!.color }} />
              <Link href={`/collections/${m.collection_id}`} className="min-w-0 flex-1 truncate text-ink hover:underline">
                {m.collections!.icon} {m.collections!.name}
              </Link>
              <button
                type="button"
                className="rounded p-1 text-muted hover:bg-surface-2"
                aria-label={`Remove from ${m.collections!.name}`}
                onClick={() => {
                  if (homes.length <= 1 && !page.parent_page_id) {
                    toast('A page needs at least one home. Use “Move to…” instead.', 'error');
                    return;
                  }
                  act(() => api.removeMembership(m.id), 'Removed from collection');
                }}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
          {homes.length === 0 && (
            <li className="text-sm text-muted">{page.parent_page_id ? 'Lives inside its parent page.' : 'Not in any collection.'}</li>
          )}
        </ul>
        <button
          type="button"
          onClick={() => openMoveDialog({ pageId: page.id, title: page.title })}
          className="mt-1 inline-flex items-center gap-1 text-sm text-accent hover:underline"
        >
          <Plus className="h-3.5 w-3.5" /> Add to collection
        </button>
      </Section>

      <Section title="Sensitivity">
        <select
          value={page.sensitivity}
          onChange={(e) => act(() => api.updateItem(page.id, { sensitivity: e.target.value as Sensitivity }))}
          className="h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm"
          aria-label="Sensitivity"
        >
          {SENSITIVITY.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        <p className="mt-1 text-xs text-muted">{SENSITIVITY.find((s) => s.id === page.sensitivity)?.hint}</p>
      </Section>

      <Section title="Keywords">
        <KeywordsPanel itemId={page.id} itemType="page" title={page.title} />
      </Section>

      <Section title="Knowledge Highlights">
        <HighlightsPanel itemId={page.id} itemType="page" title={page.title} />
      </Section>

      <Section title="Related information">
        <LinkedItems itemId={page.id} />
      </Section>
      <Section title="AI assistant">
        <AskAiButton id={page.id} title={page.title} type="page" label="Ask AI about this page" />
      </Section>
    </aside>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-5 border-t border-line pt-4">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{title}</h3>
      {children}
    </section>
  );
}

function Later({ icon, title, phase }: { icon: ReactNode; title: string; phase: number }) {
  return (
    <div className="mt-3 flex items-center gap-2 rounded-lg border border-dashed border-line px-3 py-2 text-sm text-muted">
      {icon}
      <span className="flex-1">{title}</span>
      <PhaseBadge phase={phase} />
    </div>
  );
}
