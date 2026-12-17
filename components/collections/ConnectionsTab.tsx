'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Share2 } from 'lucide-react';
import { Button, EmptyState, Loading } from '../ui';
import { itemHref } from '../journal/LinkedItems';
import { useRelationshipTypes } from '@/lib/hooks';
import * as maps from '@/lib/maps';
import { openNewMap } from '@/lib/store';
import { ITEM_ICON } from '@/lib/constants';
import type { Collection } from '@/lib/types';

/** Relationships between the items of one collection, and a shortcut to map them. */
export function ConnectionsTab({ collection }: { collection: Collection }) {
  const { data: relTypes = [] } = useRelationshipTypes();
  const { data, isPending } = useQuery({
    queryKey: ['collection-connections', collection.id],
    queryFn: async () => {
      const ids = await maps.collectionItemIds(collection.id);
      const [items, rels] = await Promise.all([maps.itemsByIds(ids), maps.relationshipsAmong(ids)]);
      return { ids, items: new Map(items.filter((i) => !i.deleted_at).map((i) => [i.id, i])), rels };
    },
  });

  if (isPending || !data) return <Loading />;
  const rels = data.rels.filter((r) => data.items.has(r.source_id) && data.items.has(r.target_id));
  const t = (key: string) => relTypes.find((x) => x.key === key);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex-1 text-sm text-muted">
          {rels.length} relationship{rels.length === 1 ? '' : 's'} between the {data.items.size} items in this collection.
        </p>
        <Button size="sm" variant="primary" disabled={!data.items.size} onClick={() => openNewMap({ title: `${collection.name} map`, itemIds: [...data.items.keys()] })}>
          <Share2 className="h-4 w-4" /> Open as a knowledge map
        </Button>
      </div>
      {rels.length === 0 ? (
        <EmptyState title="No connections yet">
          Link items from their “Related information” panel, or draw connections on a knowledge map. They will be listed here.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {rels.map((r) => {
            const a = data.items.get(r.source_id)!;
            const b = data.items.get(r.target_id)!;
            const type = t(r.relation_type);
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm">
                <Link href={itemHref(a.item_type, a.id)} className="min-w-0 max-w-[40%] truncate text-ink hover:underline">
                  {ITEM_ICON[a.item_type]} {a.title}
                </Link>
                <span className="inline-flex shrink-0 items-center gap-1 text-xs" style={{ color: type?.color }}>
                  <ArrowRight className="h-3 w-3" />
                  {r.label || type?.label || r.relation_type}
                  {r.status === 'suggested' && ' (suggested)'}
                </span>
                <Link href={itemHref(b.item_type, b.id)} className="min-w-0 max-w-[40%] truncate text-ink hover:underline">
                  {ITEM_ICON[b.item_type]} {b.title}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
