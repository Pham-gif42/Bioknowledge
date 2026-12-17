'use client';

import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { Input, Loading, Modal } from './ui';
import * as docs from '@/lib/docs';
import { closeDialog } from '@/lib/store';
import { ITEM_ICON } from '@/lib/constants';
import { timeAgo } from '@/lib/utils';
import type { ItemSummary, ItemType } from '@/lib/types';

const NONE: string[] = [];

/** Search-and-choose any existing item (page, article, file…). */
export function ItemPicker({
  title,
  types,
  exclude = NONE,
  resolve,
}: {
  title: string;
  types: ItemType[];
  exclude?: string[];
  resolve: (v: ItemSummary | null) => void;
}) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<ItemSummary[] | null>(null);

  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      docs
        .searchItems(q, types)
        .then((r) => alive && setItems(r.filter((i) => !exclude.includes(i.id))))
        .catch(() => alive && setItems([]));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q, types, exclude]);

  const done = (v: ItemSummary | null) => {
    closeDialog();
    resolve(v);
  };

  return (
    <Modal title={title} onClose={() => done(null)}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by title" className="pl-9" />
      </div>
      <div className="mt-3 max-h-[50vh] overflow-y-auto">
        {items === null ? (
          <Loading />
        ) : items.length === 0 ? (
          <p className="p-3 text-sm text-muted">Nothing found.</p>
        ) : (
          <ul className="divide-y divide-line">
            {items.map((i) => (
              <li key={i.id}>
                <button type="button" onClick={() => done(i)} className="flex w-full items-center gap-2 px-2 py-2.5 text-left text-sm hover:bg-surface-2">
                  <span>{ITEM_ICON[i.item_type] ?? '•'}</span>
                  <span className="min-w-0 flex-1 truncate text-ink">{i.title}</span>
                  <span className="text-xs text-muted">{timeAgo(i.updated_at)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
