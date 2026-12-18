'use client';

import { useEffect, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { Button, Input, Segmented, Spinner } from '../ui';
import { useAllTags, useCollections, useKeywords, useTabs } from '@/lib/hooks';
import * as kn from '@/lib/knowledge';
import * as maps from '@/lib/maps';
import { toast } from '@/lib/store';
import { ITEM_ICON, ITEM_TYPE_LABEL } from '@/lib/constants';
import { cn, errorMessage, timeAgo } from '@/lib/utils';
import type { ItemType, MapItem } from '@/lib/types';

const ALL_TYPES: ItemType[] = ['page', 'article', 'file', 'highlight', 'meeting', 'work_entry', 'capture', 'map'];
const NONE: string[] = [];

/**
 * Choose exactly what goes on a map: individual items from any module,
 * a whole collection (or one of its tabs), or everything with a tag.
 */
export function SourcePicker({
  selected,
  onChange,
  exclude = NONE,
  types: initialTypes,
}: {
  selected: string[];
  onChange: (ids: string[]) => void;
  exclude?: string[];
  /** Start the search limited to these information types. */
  types?: ItemType[];
}) {
  const [mode, setMode] = useState<'items' | 'collection' | 'tag' | 'keyword'>('items');
  return (
    <div className="space-y-3">
      <Segmented
        label="Choose from"
        value={mode}
        onChange={setMode}
        options={[
          { id: 'items', label: 'Individual items' },
          { id: 'collection', label: 'Collection' },
          { id: 'tag', label: 'Tag' },
          { id: 'keyword', label: 'Keyword' },
        ]}
      />
      {mode === 'items' && <ItemSearch selected={selected} onChange={onChange} exclude={exclude} initialTypes={initialTypes} />}
      {mode === 'keyword' && <KeywordSource selected={selected} onChange={onChange} exclude={exclude} />}
      {mode === 'collection' && <CollectionSource selected={selected} onChange={onChange} exclude={exclude} />}
      {mode === 'tag' && <TagSource selected={selected} onChange={onChange} exclude={exclude} />}
      <p className="text-xs text-muted">{selected.length} item{selected.length === 1 ? '' : 's'} selected.</p>
    </div>
  );
}

function ItemSearch({ selected, onChange, exclude, initialTypes }: { selected: string[]; onChange: (ids: string[]) => void; exclude: string[]; initialTypes?: ItemType[] }) {
  const [q, setQ] = useState('');
  const [types, setTypes] = useState<ItemType[]>(initialTypes?.length ? initialTypes : ALL_TYPES);
  const [items, setItems] = useState<MapItem[] | null>(null);

  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      maps
        .searchAnyItems(q, types.length ? types : ALL_TYPES)
        .then((r) => alive && setItems(r.filter((i) => !exclude.includes(i.id))))
        .catch(() => alive && setItems([]));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q, types, exclude]);

  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by title" className="h-9 pl-9" />
      </div>
      <div className="flex flex-wrap gap-1">
        {ALL_TYPES.map((t) => {
          const on = types.includes(t);
          return (
            <button
              key={t}
              type="button"
              onClick={() => setTypes(on ? types.filter((x) => x !== t) : [...types, t])}
              className={cn('rounded-full border px-2.5 py-1 text-xs', on ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted')}
            >
              {ITEM_ICON[t]} {ITEM_TYPE_LABEL[t]}
            </button>
          );
        })}
      </div>
      <div className="max-h-64 overflow-y-auto rounded-lg border border-line">
        {items === null ? (
          <div className="flex items-center gap-2 p-3 text-sm text-muted">
            <Spinner /> Searching…
          </div>
        ) : items.length === 0 ? (
          <p className="p-3 text-sm text-muted">Nothing found.</p>
        ) : (
          <ul className="divide-y divide-line">
            {items.map((i) => {
              const on = selected.includes(i.id);
              return (
                <li key={i.id}>
                  <button type="button" onClick={() => toggle(i.id)} className={cn('flex w-full items-center gap-2 px-3 py-2 text-left text-sm', on ? 'bg-accent-soft' : 'hover:bg-surface-2')}>
                    <span className={cn('flex h-4 w-4 shrink-0 items-center justify-center rounded border', on ? 'border-accent bg-accent text-on-accent' : 'border-line')}>
                      {on && <Check className="h-3 w-3" />}
                    </span>
                    <span>{ITEM_ICON[i.item_type]}</span>
                    <span className="min-w-0 flex-1 truncate text-ink">{i.title}</span>
                    <span className="text-xs text-muted">{timeAgo(i.updated_at)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

function CollectionSource({ selected, onChange, exclude }: { selected: string[]; onChange: (ids: string[]) => void; exclude: string[] }) {
  const { data: collections = [] } = useCollections();
  const [collectionId, setCollectionId] = useState('');
  const [tabId, setTabId] = useState('');
  const { data: tabs = [] } = useTabs(collectionId);
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-2">
      <select value={collectionId} onChange={(e) => { setCollectionId(e.target.value); setTabId(''); }} className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm" aria-label="Collection">
        <option value="">Choose a collection…</option>
        {collections.map((c) => (
          <option key={c.id} value={c.id}>
            {c.icon} {c.name}
          </option>
        ))}
      </select>
      {collectionId && (
        <select value={tabId} onChange={(e) => setTabId(e.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm" aria-label="Tab">
          <option value="">Entire collection</option>
          {tabs
            .filter((t) => t.kind !== 'overview' && t.kind !== 'connections')
            .map((t) => (
              <option key={t.id} value={t.id}>
                Only the “{t.name}” tab
              </option>
            ))}
        </select>
      )}
      <Button
        size="sm"
        disabled={!collectionId || busy}
        onClick={async () => {
          setBusy(true);
          try {
            const ids = (await maps.collectionItemIds(collectionId, tabId || null)).filter((id) => !exclude.includes(id));
            onChange([...new Set([...selected, ...ids])]);
            toast(ids.length ? `Added ${ids.length} item${ids.length === 1 ? '' : 's'} to the selection` : 'That collection has no items yet');
          } catch (e) {
            toast(errorMessage(e), 'error');
          } finally {
            setBusy(false);
          }
        }}
      >
        Add these items
      </Button>
    </div>
  );
}

function TagSource({ selected, onChange, exclude }: { selected: string[]; onChange: (ids: string[]) => void; exclude: string[] }) {
  const { data: tags = [] } = useAllTags();
  const [tagId, setTagId] = useState('');
  return (
    <div className="space-y-2">
      <select value={tagId} onChange={(e) => setTagId(e.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm" aria-label="Tag">
        <option value="">Choose a tag…</option>
        {tags.map((t) => (
          <option key={t.id} value={t.id}>
            #{t.name}
          </option>
        ))}
      </select>
      <Button
        size="sm"
        disabled={!tagId}
        onClick={async () => {
          try {
            const ids = (await maps.tagItemIds(tagId)).filter((id) => !exclude.includes(id));
            onChange([...new Set([...selected, ...ids])]);
            toast(`Added ${ids.length} tagged item${ids.length === 1 ? '' : 's'}`);
          } catch (e) {
            toast(errorMessage(e), 'error');
          }
        }}
      >
        Add tagged items
      </Button>
    </div>
  );
}

function KeywordSource({ selected, onChange, exclude }: { selected: string[]; onChange: (ids: string[]) => void; exclude: string[] }) {
  const { data: keywords = [] } = useKeywords();
  const [keywordId, setKeywordId] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-2">
      <select value={keywordId} onChange={(e) => setKeywordId(e.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm" aria-label="Keyword">
        <option value="">Choose a keyword…</option>
        {keywords.map((k) => (
          <option key={k.id} value={k.id}>
            {k.name} ({k.item_count})
          </option>
        ))}
      </select>
      <Button
        size="sm"
        disabled={!keywordId || busy}
        onClick={async () => {
          setBusy(true);
          try {
            const items = await kn.itemsWithKeyword(keywordId);
            const ids = items.map((i) => i.id).filter((id) => !exclude.includes(id));
            onChange([...new Set([...selected, ...ids])]);
            toast(`${ids.length} item${ids.length === 1 ? '' : 's'} selected`);
          } catch (e) {
            toast(errorMessage(e), 'error');
          } finally {
            setBusy(false);
          }
        }}
      >
        Select everything with this keyword
      </Button>
      {!keywords.length && <p className="text-xs text-muted">No keywords yet — add them in any document’s “Keywords & highlights”.</p>}
    </div>
  );
}
