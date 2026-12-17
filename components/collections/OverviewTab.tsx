'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FilePlus2 } from 'lucide-react';
import { Button, EmptyState, PhaseBadge } from '../ui';
import { PageLink } from '../pages/PageViews';
import { useAction, useCollectionStats } from '@/lib/hooks';
import * as api from '@/lib/api';
import { TAB_KINDS } from '@/lib/constants';
import { formatDate } from '@/lib/utils';
import type { Collection, CollectionTab, Placement } from '@/lib/types';

export function OverviewTab({
  collection,
  tabs,
  placements,
}: {
  collection: Collection;
  tabs: CollectionTab[];
  placements: Placement[];
}) {
  const router = useRouter();
  const act = useAction();
  const { data: stats = {} } = useCollectionStats();
  const s = stats[collection.id];
  const recent = [...placements].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 8);
  const favorites = placements.filter((p) => p.is_favorite).slice(0, 6);

  async function newPage() {
    let id = '';
    if (await act(async () => void (id = await api.createPage({ collectionId: collection.id })))) router.push(`/pages/${id}`);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-serif text-lg text-ink">Recently updated</h2>
            <Button size="sm" variant="primary" onClick={newPage}>
              <FilePlus2 className="h-4 w-4" /> New page
            </Button>
          </div>
          {recent.length === 0 ? (
            <EmptyState title="An empty, flexible workspace">
              Add pages, create folders, or add your own tabs. This collection takes whatever shape your work needs.
            </EmptyState>
          ) : (
            <div className="rounded-xl border border-line bg-surface p-1.5">
              {recent.map((p) => (
                <PageLink key={p.placement_id} page={p} />
              ))}
            </div>
          )}
        </section>
        {favorites.length > 0 && (
          <section>
            <h2 className="mb-2 font-serif text-lg text-ink">Favorites here</h2>
            <div className="rounded-xl border border-line bg-surface p-1.5">
              {favorites.map((p) => (
                <PageLink key={p.placement_id} page={p} />
              ))}
            </div>
          </section>
        )}
      </div>

      <aside className="space-y-4">
        <div className="rounded-xl border border-line bg-surface p-4">
          <h3 className="text-sm font-semibold text-ink">At a glance</h3>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted">Pages</dt>
              <dd className="text-ink">{placements.length}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">Articles</dt>
              <dd className="text-ink">{s?.articles ?? 0}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">Files</dt>
              <dd className="text-ink">{s?.files ?? 0}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">Created</dt>
              <dd className="text-ink">{formatDate(collection.created_at)}</dd>
            </div>
          </dl>
        </div>
        <div className="rounded-xl border border-line bg-surface p-4">
          <h3 className="text-sm font-semibold text-ink">Tabs</h3>
          <ul className="mt-2 space-y-1">
            {tabs
              .filter((t) => t.kind !== 'overview')
              .map((t) => (
                <li key={t.id}>
                  <Link
                    href={`/collections/${collection.id}?tab=${t.id}`}
                    className="flex items-center justify-between rounded-lg px-2 py-1.5 text-sm text-ink hover:bg-surface-2"
                  >
                    {t.name}
                    {TAB_KINDS[t.kind].phase && <PhaseBadge phase={TAB_KINDS[t.kind].phase!} />}
                  </Link>
                </li>
              ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
