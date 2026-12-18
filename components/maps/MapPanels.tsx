'use client';

/** Side panels and dialogs used by the map editor. */
import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronsDownUp, ChevronsUpDown, Crosshair, ExternalLink, EyeOff, Pin, PinOff, Plus, RefreshCw, Search, Sparkles, Trash2, X } from 'lucide-react';
import { Button, Field, IconButton, Input, Modal, Segmented, Spinner, Textarea } from '../ui';
import { SourcePicker } from './SourcePicker';
import { itemHref } from '../journal/LinkedItems';
import { sourceHref } from '../knowledge/HighlightView';
import { ReviewConnections } from '../knowledge/KeywordsView';
import { useAction, useKeywordItems, useKeywords } from '@/lib/hooks';
import * as kn from '@/lib/knowledge';
import * as maps from '@/lib/maps';
import { HIGHLIGHT_KINDS, ITEM_ICON, ITEM_TYPE_LABEL, MAP_NODE_COLORS } from '@/lib/constants';
import { cn } from '@/lib/utils';
import type { GEdge, GNode } from '@/lib/graph';
import type { ItemType, Keyword, MapDynamicSource, MapFilters, MapItem, NodeSize, RelationshipType } from '@/lib/types';

const chip = (on: boolean) => cn('rounded-full border px-2.5 py-1 text-xs', on ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted hover:text-ink');

export function PanelShell({ title, onClose, children, side = 'right' }: { title: ReactNode; onClose: () => void; children: ReactNode; side?: 'left' | 'right' }) {
  return (
    <aside
      className={cn(
        'absolute inset-y-0 z-20 flex w-80 max-w-[92vw] flex-col border-line bg-surface shadow-xl lg:static lg:shadow-none',
        side === 'right' ? 'right-0 border-l' : 'left-0 border-r',
      )}
    >
      <div className="flex items-start gap-2 border-b border-line p-3">
        <div className="min-w-0 flex-1">{title}</div>
        <IconButton label="Close panel" onClick={onClose} className="h-7 w-7">
          <X className="h-4 w-4" />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 text-sm">{children}</div>
    </aside>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">{title}</p>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------
// Node details
// ---------------------------------------------------------------------
export interface NodeActions {
  onExpand: () => void;
  onCollapse: () => void;
  onFocus: () => void;
  onTogglePin: () => void;
  onHide: () => void;
  onRemove: () => void;
  onColor: (c: string | null) => void;
  onSize: (s: NodeSize) => void;
  onAddItems: (ids: string[]) => void;
  onAddKeywords: (ids: string[]) => void;
  onEditCustom: (patch: { label?: string; note?: string }) => void;
  onClose: () => void;
}

export function NodeDetails({ node, item, onMap, a }: { node: GNode; item: MapItem | null; onMap: Set<string>; a: NodeActions }) {
  const title = (
    <>
      <p className="text-[11px] uppercase tracking-wide text-muted">
        {node.kind === 'keyword' ? 'Keyword' : node.kind === 'custom' ? 'Custom node' : ITEM_TYPE_LABEL[node.itemType ?? '']?.replace(/s$/, '')}
        {node.row.pinned && ' · 📌 pinned'}
      </p>
      <p className="font-medium leading-snug text-ink">
        {node.kind === 'item' && <span className="mr-1">{ITEM_ICON[node.itemType ?? 'page']}</span>}
        {node.title}
      </p>
    </>
  );
  return (
    <PanelShell title={title} onClose={a.onClose}>
      {node.kind === 'keyword' && <KeywordBody keywordId={node.keywordId!} keywordName={node.title} onMap={onMap} a={a} />}
      {node.kind === 'item' && item && (item.item_type === 'highlight' ? <HighlightBody item={item} onMap={onMap} a={a} /> : <DocumentBody item={item} onMap={onMap} a={a} />)}
      {node.kind === 'custom' && <CustomBody node={node} a={a} />}

      <Group title="On this map">
        <div className="grid grid-cols-2 gap-1.5">
          <Button size="sm" onClick={a.onExpand} title="Show what is connected to this node">
            <ChevronsUpDown className="h-4 w-4" /> Expand
          </Button>
          <Button size="sm" onClick={a.onCollapse} title="Hide nodes that are only connected to this one">
            <ChevronsDownUp className="h-4 w-4" /> Collapse
          </Button>
          <Button size="sm" onClick={a.onTogglePin}>
            {node.row.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />} {node.row.pinned ? 'Unpin' : 'Pin'}
          </Button>
          <Button size="sm" onClick={a.onHide}>
            <EyeOff className="h-4 w-4" /> Hide
          </Button>
          <Button size="sm" className="col-span-2" onClick={a.onFocus}>
            <Crosshair className="h-4 w-4" /> Focus: only nearby nodes
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <button type="button" aria-label="Default colour" onClick={() => a.onColor(null)} className={cn('h-6 w-6 rounded-full border border-dashed border-line text-[10px] text-muted', !node.row.color && 'ring-2 ring-ink ring-offset-2 ring-offset-surface')}>
            ∅
          </button>
          {MAP_NODE_COLORS.map((c) => (
            <button key={c} type="button" aria-label={`Colour ${c}`} onClick={() => a.onColor(c)} className={cn('h-6 w-6 rounded-full', node.row.color === c && 'ring-2 ring-ink ring-offset-2 ring-offset-surface')} style={{ background: c }} />
          ))}
        </div>
        <div className="mt-2">
          <Segmented<NodeSize>
            label="Size"
            value={node.row.size}
            onChange={a.onSize}
            options={[
              { id: 'sm', label: 'Small' },
              { id: 'md', label: 'Medium' },
              { id: 'lg', label: 'Large' },
            ]}
          />
        </div>
        <Button size="sm" variant="ghost" className="mt-2 w-full text-danger" onClick={a.onRemove}>
          <X className="h-4 w-4" /> Remove from this map
        </Button>
        <p className="mt-1 text-[11px] text-muted">Removing or hiding never deletes the original information.</p>
      </Group>
    </PanelShell>
  );
}

function KeywordChips({ itemId }: { itemId: string }) {
  const act = useAction();
  const { data = [] } = useQuery({ queryKey: ['item-keywords', itemId], queryFn: () => kn.itemKeywords(itemId), retry: false });
  if (!data.length) return <p className="text-xs text-muted">No keywords yet — add them in the item’s Keywords panel.</p>;
  return (
    <>
      <div className="flex flex-wrap gap-1">
        {data.map((k) => (
          <button
            key={k.id}
            type="button"
            aria-pressed={k.show_on_map}
            title={k.show_on_map ? 'On the map — tap to take this keyword off' : 'Tap to show this keyword on the map'}
            onClick={() => act(() => kn.updateItemKeyword(k.id, { show_on_map: !k.show_on_map }))}
            className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs', k.show_on_map ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted hover:text-ink', k.important && 'ring-1 ring-amber-400')}
          >
            {k.show_on_map ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
            {k.name}
          </button>
        ))}
      </div>
      <p className="mt-1 text-[11px] text-muted">Highlighted keywords are shown on maps. Tap to choose or unchoose.</p>
    </>
  );
}

function DocumentBody({ item, onMap, a }: { item: MapItem; onMap: Set<string>; a: NodeActions }) {
  const { data: preview, isPending } = useQuery({ queryKey: ['map-preview', item.id], queryFn: () => maps.itemPreview(item.id, item.item_type) });
  const { data: hls = [] } = useQuery({ queryKey: ['highlights', item.id], queryFn: () => kn.listHighlights({ sourceId: item.id }), retry: false });
  const missing = hls.filter((h) => !onMap.has(h.id));
  return (
    <>
      <Link href={itemHref(item.item_type, item.id)} className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-accent hover:bg-surface-2">
        Open original <ExternalLink className="h-3.5 w-3.5" />
      </Link>
      <Group title="Keywords on the map">
        <KeywordChips itemId={item.id} />
      </Group>
      {hls.length > 0 && (
      <Group title={`Knowledge Highlights (${hls.length})`}>
        {(
          <>
            <ul className="space-y-1">
              {hls.map((h) => (
                <li key={h.id} className="flex items-start gap-1.5">
                  <span>{HIGHLIGHT_KINDS.find((k) => k.id === h.kind)?.icon}</span>
                  <Link href={`/highlights/${h.id}`} className="min-w-0 flex-1 text-ink hover:underline">
                    <span className="line-clamp-2">{h.title}</span>
                  </Link>
                  {onMap.has(h.id) ? <span className="text-[11px] text-muted">on map</span> : (
                    <button type="button" className="text-xs text-accent hover:underline" onClick={() => a.onAddItems([h.id])}>
                      + map
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {missing.length > 1 && (
              <Button size="sm" className="mt-2 w-full" onClick={() => a.onAddItems(missing.map((h) => h.id))}>
                <Plus className="h-4 w-4" /> Add all {missing.length} highlights
              </Button>
            )}
          </>
        )}
      </Group>
      )}
      <Group title="Preview">{isPending ? <Spinner /> : preview ? <p className="whitespace-pre-line text-muted">{preview}</p> : <p className="text-muted">No preview.</p>}</Group>
    </>
  );
}

function HighlightBody({ item, onMap, a }: { item: MapItem; onMap: Set<string>; a: NodeActions }) {
  const { data: h, isPending } = useQuery({ queryKey: ['highlight', item.id], queryFn: () => kn.getHighlight(item.id) });
  if (isPending) return <Spinner />;
  if (!h) return <p className="text-muted">Not found.</p>;
  const href = sourceHref(h);
  return (
    <>
      <p className="text-xs text-amber-500">
        {'★'.repeat(h.importance)} <span className="text-muted">{HIGHLIGHT_KINDS.find((k) => k.id === h.kind)?.label}</span>
      </p>
      {h.content && (
        <blockquote className="whitespace-pre-line border-l-4 pl-2 font-serif text-ink" style={{ borderColor: h.color }}>
          {h.content}
        </blockquote>
      )}
      {h.note && (
        <Group title="Your note">
          <p className="whitespace-pre-line text-ink">{h.note}</p>
        </Group>
      )}
      <Group title="Source">
        {h.source_id ? (
          <div className="space-y-1.5">
            <p className="text-ink">
              {ITEM_ICON[h.source_type ?? 'page']} {h.source_title}
              {h.page_number ? `, page ${h.page_number}` : ''}
              {h.location ? ` · ${h.location}` : ''}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {href && (
                <Link href={href} className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-xs text-accent hover:bg-surface-2">
                  Open at source <ExternalLink className="h-3 w-3" />
                </Link>
              )}
              {!onMap.has(h.source_id) && (
                <button type="button" className="rounded-lg border border-line px-2 py-1 text-xs text-accent hover:bg-surface-2" onClick={() => a.onAddItems([h.source_id!])}>
                  + Add source to map
                </button>
              )}
            </div>
          </div>
        ) : (
          <p className="text-muted">No source recorded.</p>
        )}
      </Group>
      <Group title="Keywords">
        <KeywordChips itemId={item.id} />
      </Group>
      <Link href={`/highlights/${h.id}`} className="inline-flex items-center gap-1 text-accent hover:underline">
        Open highlight <ExternalLink className="h-3.5 w-3.5" />
      </Link>
    </>
  );
}

function KeywordBody({ keywordId, keywordName, onMap, a }: { keywordId: string; keywordName: string; onMap: Set<string>; a: NodeActions }) {
  const { data: items = [], isPending } = useKeywordItems(keywordId);
  const docs = items.filter((i) => i.item_type !== 'highlight');
  const hls = items.filter((i) => i.item_type === 'highlight');
  const missing = items.filter((i) => !onMap.has(i.id));
  const row = (i: (typeof items)[number]) => (
    <li key={i.id}>
      <div className="flex items-start gap-1.5">
        <span>{ITEM_ICON[i.item_type]}</span>
        <Link href={itemHref(i.item_type, i.id)} className="min-w-0 flex-1 text-ink hover:underline">
          <span className="line-clamp-2">
            {i.important && '★ '}
            {i.title}
          </span>
        </Link>
        {onMap.has(i.id) ? <span className="text-[11px] text-muted">on map</span> : (
          <button type="button" className="text-xs text-accent hover:underline" onClick={() => a.onAddItems([i.id])}>
            + map
          </button>
        )}
      </div>
      {i.context && (
        <Link href={kn.keywordHref({ ...i, name: keywordName }, i.item_type, i.id)} className="ml-6 mt-0.5 block text-[12px] leading-snug text-muted hover:text-ink" title="Open the original place">
          “{i.context}”{i.page_number ? <span className="text-accent"> · p. {i.page_number} ↗</span> : <span className="text-accent"> ↗</span>}
        </Link>
      )}
    </li>
  );
  return (
    <>
      <Link href={`/keywords?k=${keywordId}`} className="inline-flex items-center gap-1 text-accent hover:underline">
        Keyword settings & synonyms <ExternalLink className="h-3.5 w-3.5" />
      </Link>
      {isPending ? (
        <Spinner />
      ) : (
        <>
          <Group title={`Where “${keywordName}” appears (${docs.length})`}>{docs.length ? <ul className="space-y-2">{docs.map(row)}</ul> : <p className="text-xs text-muted">None.</p>}</Group>
          <Group title={`Knowledge Highlights (${hls.length})`}>{hls.length ? <ul className="space-y-1">{hls.map(row)}</ul> : <p className="text-xs text-muted">None.</p>}</Group>
          {missing.length > 0 && (
            <Button size="sm" className="w-full" onClick={() => a.onAddItems(missing.map((i) => i.id))}>
              <Plus className="h-4 w-4" /> Add all {missing.length} to this map
            </Button>
          )}
        </>
      )}
    </>
  );
}

function CustomBody({ node, a }: { node: GNode; a: NodeActions }) {
  const [label, setLabel] = useState(node.row.label);
  const [note, setNote] = useState(node.row.note);
  return (
    <>
      <Field label="Label">
        <Input value={label} onChange={(e) => setLabel(e.target.value)} onBlur={() => label !== node.row.label && a.onEditCustom({ label })} />
      </Field>
      <Field label="Note" hint="Only on this map.">
        <Textarea rows={4} value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== node.row.note && a.onEditCustom({ note })} />
      </Field>
    </>
  );
}

// ---------------------------------------------------------------------
// Connection details ("why are these connected?")
// ---------------------------------------------------------------------
export function EdgeDetails({
  edge,
  from,
  to,
  onClose,
  onApproveSuggestion,
  onRejectSuggestion,
  onApproveAi,
  onEditRelation,
  onDeleteRelation,
  onDeleteMapEdge,
  onRenameMapEdge,
}: {
  edge: GEdge;
  from: string;
  to: string;
  onClose: () => void;
  onApproveSuggestion: () => void;
  onRejectSuggestion: () => void;
  onApproveAi: () => void;
  onEditRelation: () => void;
  onDeleteRelation: () => void;
  onDeleteMapEdge: () => void;
  onRenameMapEdge: () => void;
}) {
  const kindLabel: Record<GEdge['kind'], string> = {
    relation: 'Your link',
    'keyword-approved': 'Approved keyword connection',
    ai: 'AI suggestion',
    suggestion: 'Possible connection (shared keyword)',
    keyword: 'Keyword',
    cooccur: 'Keywords used together',
    source: 'Highlight source',
    map: 'Connection on this map',
  };
  return (
    <PanelShell
      title={
        <>
          <p className="text-[11px] uppercase tracking-wide text-muted">{kindLabel[edge.kind]}</p>
          <p className="font-medium leading-snug text-ink">
            {from} <span className="text-muted">↔</span> {to}
          </p>
        </>
      }
      onClose={onClose}
    >
      <Group title="Why they are connected">
        <p className="text-ink">{edge.reason}</p>
      </Group>
      {edge.ik?.context && edge.itemIds?.[0] && (
        <Group title="Original place">
          <Link href={kn.keywordHref(edge.ik, edge.itemType ?? 'page', edge.itemIds[0])} className="block rounded-lg bg-surface-2 p-2.5 text-ink hover:bg-surface-2/70">
            <span className="block text-[13px] leading-snug">“{edge.ik.context}”</span>
            <span className="mt-1 inline-flex items-center gap-1 text-xs text-accent">
              Open {edge.ik.page_number ? `at page ${edge.ik.page_number}` : 'the document'} <ExternalLink className="h-3 w-3" />
            </span>
          </Link>
        </Group>
      )}
      {edge.kind === 'suggestion' && (
        <div className="flex gap-1.5">
          <Button size="sm" className="flex-1" onClick={onRejectSuggestion}>
            <X className="h-4 w-4" /> Not related
          </Button>
          <Button size="sm" variant="primary" className="flex-1" onClick={onApproveSuggestion}>
            <Check className="h-4 w-4" /> Connect
          </Button>
        </div>
      )}
      {edge.kind === 'ai' && (
        <Button size="sm" variant="primary" className="w-full" onClick={onApproveAi}>
          <Sparkles className="h-4 w-4" /> Approve suggestion
        </Button>
      )}
      {(edge.kind === 'relation' || edge.kind === 'keyword-approved' || edge.kind === 'ai') && (
        <div className="flex gap-1.5">
          <Button size="sm" className="flex-1" onClick={onEditRelation}>
            Change type
          </Button>
          <Button size="sm" variant="ghost" className="flex-1 text-danger" onClick={onDeleteRelation}>
            <Trash2 className="h-4 w-4" /> Delete link
          </Button>
        </div>
      )}
      {edge.kind === 'map' && (
        <div className="flex gap-1.5">
          <Button size="sm" className="flex-1" onClick={onRenameMapEdge}>
            Edit label
          </Button>
          <Button size="sm" variant="ghost" className="flex-1 text-danger" onClick={onDeleteMapEdge}>
            <Trash2 className="h-4 w-4" /> Delete
          </Button>
        </div>
      )}
      {(edge.kind === 'keyword' || edge.kind === 'cooccur') && <p className="text-xs text-muted">Change keywords in the item’s “Keywords & highlights” panel, or hide a keyword from maps there.</p>}
      {(edge.kind === 'relation' || edge.kind === 'keyword-approved') && <p className="text-xs text-muted">This is the same link shown in “Related information”, so it appears on every map with both items.</p>}
    </PanelShell>
  );
}

// ---------------------------------------------------------------------
// Hidden nodes
// ---------------------------------------------------------------------
export function HiddenPanel({ rows, labelOf, onShow, onShowAll, onClose }: { rows: { id: string }[]; labelOf: (id: string) => string; onShow: (id: string) => void; onShowAll: () => void; onClose: () => void }) {
  return (
    <PanelShell title={<p className="font-medium text-ink">Hidden on this map ({rows.length})</p>} onClose={onClose}>
      {!rows.length ? (
        <p className="text-muted">Nothing is hidden.</p>
      ) : (
        <>
          <ul className="space-y-1">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-ink">{labelOf(r.id)}</span>
                <button type="button" className="text-xs text-accent hover:underline" onClick={() => onShow(r.id)}>
                  Show
                </button>
              </li>
            ))}
          </ul>
          <Button size="sm" className="w-full" onClick={onShowAll}>
            Show all
          </Button>
        </>
      )}
    </PanelShell>
  );
}

// ---------------------------------------------------------------------
// Updates / review
// ---------------------------------------------------------------------
export function ReviewPanel({ itemIds, dynamic, lastAdded, onSync, syncing, onClose, labelOf }: { itemIds: string[]; dynamic: boolean; lastAdded: string[]; onSync: () => void; syncing: boolean; onClose: () => void; labelOf: (itemId: string) => string }) {
  return (
    <PanelShell title={<p className="font-medium text-ink">Updates for this map</p>} onClose={onClose}>
      {dynamic && (
        <Group title="Dynamic map">
          <Button size="sm" className="w-full" onClick={onSync} disabled={syncing}>
            {syncing ? <Spinner className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />} {syncing ? 'Updating…' : 'Update from sources now'}
          </Button>
          {lastAdded.length > 0 && (
            <div className="mt-2">
              <p className="text-xs text-muted">Added at the last update:</p>
              <ul className="mt-1 space-y-0.5">
                {lastAdded.slice(0, 20).map((id) => (
                  <li key={id} className="truncate text-ink">
                    + {labelOf(id)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Group>
      )}
      <Group title="New possible connections">
        <ReviewConnections itemIds={itemIds} compact />
      </Group>
    </PanelShell>
  );
}

// ---------------------------------------------------------------------
// Filters
// ---------------------------------------------------------------------
export function FiltersPanel({
  filters,
  onChange,
  relTypes,
  collections,
  tags,
  keywords,
  keywordMin,
  onKeywordMin,
  focusLabel,
  onClose,
}: {
  filters: MapFilters;
  onChange: (f: MapFilters) => void;
  relTypes: { key: string; label: string; color: string }[];
  collections: { id: string; label: string }[];
  tags: string[];
  keywords: { id: string; name: string }[];
  keywordMin: number;
  onKeywordMin: (n: number) => void;
  focusLabel: string | null;
  onClose: () => void;
}) {
  const [kq, setKq] = useState('');
  const toggle = (k: 'types' | 'relations' | 'collections' | 'tags' | 'keywords', v: string) => {
    const cur = filters[k] ?? [];
    onChange({ ...filters, [k]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] });
  };
  const kwShown = keywords.filter((k) => !kq || k.name.toLowerCase().includes(kq.toLowerCase())).slice(0, 40);
  return (
    <PanelShell
      side="left"
      title={
        <div className="flex items-center gap-2">
          <p className="font-medium text-ink">Filters</p>
          <button type="button" className="text-xs text-accent hover:underline" onClick={() => onChange({})}>
            Clear all
          </button>
        </div>
      }
      onClose={onClose}
    >
      <p className="text-xs text-muted">Nothing selected in a group means “show all”. Filters only hide things on this map.</p>
      <Group title="Keywords shown">
        <div className="flex flex-wrap gap-1">
          {[1, 2, 3].map((n) => (
            <button key={n} type="button" className={chip(keywordMin === n)} onClick={() => onKeywordMin(n)}>
              {n === 1 ? 'All chosen keywords' : `Shared by ${n}+ items`}
            </button>
          ))}
        </div>
        <p className="mt-1 text-[11px] text-muted">Only keywords you chose for maps (🗺) appear. ★ important ones always show.</p>
      </Group>
      <Group title="Only items with keyword">
        <Input value={kq} onChange={(e) => setKq(e.target.value)} placeholder="Find keyword" className="mb-1.5 h-8 text-xs" />
        <div className="flex flex-wrap gap-1">
          {kwShown.map((k) => (
            <button key={k.id} type="button" className={chip(filters.keywords?.includes(k.id) ?? false)} onClick={() => toggle('keywords', k.id)}>
              {k.name}
            </button>
          ))}
          {!keywords.length && <p className="text-xs text-muted">No keywords yet.</p>}
        </div>
      </Group>
      <Group title="Information types">
        <div className="flex flex-wrap gap-1">
          {Object.entries(ITEM_TYPE_LABEL).map(([k, label]) => (
            <button key={k} type="button" className={chip(filters.types?.includes(k) ?? false)} onClick={() => toggle('types', k)}>
              {ITEM_ICON[k]} {label}
            </button>
          ))}
        </div>
      </Group>
      <Group title="Relationship types">
        <div className="flex flex-wrap gap-1">
          {relTypes.map((t) => (
            <button key={t.key} type="button" className={chip(filters.relations?.includes(t.key) ?? false)} onClick={() => toggle('relations', t.key)}>
              <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: t.color }} />
              {t.label}
            </button>
          ))}
        </div>
      </Group>
      <Group title="Collections">
        <div className="flex flex-wrap gap-1">
          {collections.map((c) => (
            <button key={c.id} type="button" className={chip(filters.collections?.includes(c.id) ?? false)} onClick={() => toggle('collections', c.id)}>
              {c.label}
            </button>
          ))}
        </div>
      </Group>
      {tags.length > 0 && (
        <Group title="Tags">
          <div className="flex flex-wrap gap-1">
            {tags.map((t) => (
              <button key={t} type="button" className={chip(filters.tags?.includes(t) ?? false)} onClick={() => toggle('tags', t)}>
                #{t}
              </button>
            ))}
          </div>
        </Group>
      )}
      <Group title="Created between">
        <div className="flex w-full items-center gap-1">
          <Input type="date" value={filters.from ?? ''} onChange={(e) => onChange({ ...filters, from: e.target.value || undefined })} className="h-8 text-xs" aria-label="From" />
          <span className="text-muted">–</span>
          <Input type="date" value={filters.to ?? ''} onChange={(e) => onChange({ ...filters, to: e.target.value || undefined })} className="h-8 text-xs" aria-label="To" />
        </div>
      </Group>
      <Group title="Connection depth">
        {focusLabel ? (
          <div className="w-full space-y-2">
            <p className="text-xs text-muted">
              Around <b className="text-ink">{focusLabel}</b>
            </p>
            <div className="flex gap-1">
              {[1, 2, 3].map((d) => (
                <button key={d} type="button" className={chip(filters.depth === d)} onClick={() => onChange({ ...filters, depth: d })}>
                  {d} step{d === 1 ? '' : 's'}
                </button>
              ))}
            </div>
            <button type="button" className="text-xs text-accent hover:underline" onClick={() => onChange({ ...filters, focus: null, depth: 0 })}>
              Show the whole map
            </button>
          </div>
        ) : (
          <p className="text-xs text-muted">Select a node and choose “Focus” to show only nodes within 1–3 steps of it.</p>
        )}
      </Group>
    </PanelShell>
  );
}

export function Legend({ relTypes, hasSuggestions, hasKeywords, hasSources }: { relTypes: { key: string; label: string; color: string }[]; hasSuggestions: boolean; hasKeywords: boolean; hasSources: boolean }) {
  if (!relTypes.length && !hasSuggestions && !hasKeywords && !hasSources) return null;
  return (
    <div className="pointer-events-none absolute left-3 top-3 z-10 hidden max-w-sm flex-wrap gap-x-3 gap-y-1 rounded-lg border border-line bg-surface/90 px-3 py-2 text-[11px] text-muted sm:flex">
      {relTypes.map((t) => (
        <span key={t.key} className="inline-flex items-center gap-1">
          <span className="h-0.5 w-4" style={{ background: t.color }} /> {t.label}
        </span>
      ))}
      {hasKeywords && (
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-[#7C6A9E]" /> keyword
        </span>
      )}
      {hasSuggestions && (
        <span className="inline-flex items-center gap-1">
          <span className="h-0 w-4 border-t-2 border-dashed border-muted" /> suggestion (tap to review)
        </span>
      )}
      {hasSources && (
        <span className="inline-flex items-center gap-1">
          <span className="h-0 w-4 border-t-2 border-dashed border-[#CA8A04]" /> highlight source
        </span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
// Dialogs
// ---------------------------------------------------------------------
export function AddItemsDialog({ title, types, exclude, onClose, onAdd }: { title: string; types?: ItemType[]; exclude: string[]; onClose: () => void; onAdd: (ids: string[]) => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <Modal
      title={title}
      onClose={onClose}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!selected.length} onClick={() => onAdd(selected)}>
            Add {selected.length || ''}
          </Button>
        </>
      }
    >
      <SourcePicker selected={selected} onChange={setSelected} exclude={exclude} types={types} />
    </Modal>
  );
}

export function KeywordPickerDialog({ onMapIds, onClose, onAdd }: { onMapIds: Set<string>; onClose: () => void; onAdd: (keywordIds: string[], withItems: boolean) => void }) {
  const { data: keywords = [] } = useKeywords();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string[]>([]);
  const [withItems, setWithItems] = useState(false);
  const shown = useMemo(() => keywords.filter((k: Keyword) => !q || k.name.toLowerCase().includes(q.toLowerCase()) || k.synonyms.some((s) => s.toLowerCase().includes(q.toLowerCase()))), [keywords, q]);
  return (
    <Modal
      title="Add keywords"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!sel.length} onClick={() => onAdd(sel, withItems)}>
            Add {sel.length || ''}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a keyword" className="pl-9" autoFocus />
        </div>
        <div className="max-h-72 overflow-y-auto rounded-lg border border-line">
          {!shown.length ? (
            <p className="p-3 text-sm text-muted">{keywords.length ? 'Nothing matches.' : 'No keywords yet. Add some in any document’s “Keywords & highlights”, or on the Keywords page.'}</p>
          ) : (
            <ul className="divide-y divide-line">
              {shown.map((k) => {
                const on = sel.includes(k.id);
                return (
                  <li key={k.id}>
                    <button type="button" onClick={() => setSel(on ? sel.filter((x) => x !== k.id) : [...sel, k.id])} className={cn('flex w-full items-center gap-2 px-3 py-2 text-left text-sm', on ? 'bg-accent-soft' : 'hover:bg-surface-2')}>
                      <span className={cn('flex h-4 w-4 shrink-0 items-center justify-center rounded border', on ? 'border-accent bg-accent text-on-accent' : 'border-line')}>{on && <Check className="h-3 w-3" />}</span>
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: k.color }} />
                      <span className="min-w-0 flex-1 truncate text-ink">{k.name}</span>
                      {onMapIds.has(k.id) && <span className="text-[11px] text-muted">on map</span>}
                      <span className="text-xs text-muted">{k.item_count}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <label className="flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={withItems} onChange={(e) => setWithItems(e.target.checked)} />
          Also add every document and highlight that has these keywords
        </label>
      </div>
    </Modal>
  );
}

export function ConnectDialog({
  nodes,
  relTypes,
  onClose,
  onSave,
}: {
  nodes: GNode[];
  relTypes: RelationshipType[];
  onClose: () => void;
  onSave: (from: GNode, to: GNode, type: string, label: string) => void;
}) {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [type, setType] = useState('related_to');
  const [label, setLabel] = useState('');
  const from = nodes.find((n) => n.id === a);
  const to = nodes.find((n) => n.id === b);
  const bothItems = from?.kind === 'item' && to?.kind === 'item';
  const sel = (v: string, set: (v: string) => void, aria: string) => (
    <select value={v} onChange={(e) => set(e.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm" aria-label={aria}>
      <option value="">Choose…</option>
      {nodes.map((n) => (
        <option key={n.id} value={n.id}>
          {n.kind === 'keyword' ? '🔑 ' : n.kind === 'custom' ? '◆ ' : `${ITEM_ICON[n.itemType ?? 'page']} `}
          {n.title}
        </option>
      ))}
    </select>
  );
  return (
    <Modal
      title="Add a manual connection"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!from || !to || a === b} onClick={() => from && to && onSave(from, to, type, label.trim())}>
            Connect
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="From">{sel(a, setA, 'From')}</Field>
        <Field label="To">{sel(b, setB, 'To')}</Field>
        {bothItems ? (
          <Field label="Relationship" hint="Saved as a normal link between the two items, so it also shows in “Related information” and on other maps.">
            <div className="flex flex-wrap gap-1.5">
              {relTypes.map((t) => (
                <button key={t.key} type="button" onClick={() => setType(t.key)} className={chip(type === t.key)}>
                  <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: t.color }} />
                  {t.label}
                </button>
              ))}
            </div>
          </Field>
        ) : (
          <p className="text-xs text-muted">Connections to keywords or custom nodes are saved on this map only.</p>
        )}
        <Field label="Label" hint="Optional.">
          <Input value={label} onChange={(e) => setLabel(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

export function DynamicDialog({
  initialMode,
  initial,
  collections,
  onClose,
  onSave,
}: {
  initialMode: 'manual' | 'dynamic';
  initial: MapDynamicSource;
  collections: { id: string; label: string }[];
  onClose: () => void;
  onSave: (mode: 'manual' | 'dynamic', src: MapDynamicSource) => void;
}) {
  const { data: keywords = [] } = useKeywords();
  const [mode, setMode] = useState(initialMode);
  const [src, setSrc] = useState<MapDynamicSource>(initial);
  const [kq, setKq] = useState('');
  const toggle = (k: keyof MapDynamicSource, v: string) => {
    const cur = src[k] ?? [];
    setSrc({ ...src, [k]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] });
  };
  const empty = !src.collections?.length && !src.keywords?.length && !src.types?.length;
  return (
    <Modal
      title="What this map contains"
      onClose={onClose}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={mode === 'dynamic' && empty} onClick={() => onSave(mode, src)}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <Segmented
          label="Map mode"
          value={mode}
          onChange={setMode}
          options={[
            { id: 'manual', label: 'Manual — only what I add' },
            { id: 'dynamic', label: 'Dynamic — follows sources' },
          ]}
        />
        {mode === 'manual' ? (
          <p className="text-muted">The map keeps exactly the items you add. Nothing appears on its own.</p>
        ) : (
          <>
            <p className="text-muted">
              Each time you open the map (or tap “Update”), items from these sources are added, and items it added earlier that no longer match are taken off — unless you pinned them. Items you added by hand always stay. Items with “Show on knowledge maps” switched off are left out.
            </p>
            <Group title="Collections">
              <div className="flex flex-wrap gap-1">
                {collections.map((c) => (
                  <button key={c.id} type="button" className={chip(src.collections?.includes(c.id) ?? false)} onClick={() => toggle('collections', c.id)}>
                    {c.label}
                  </button>
                ))}
              </div>
            </Group>
            <Group title="Keywords">
              <Input value={kq} onChange={(e) => setKq(e.target.value)} placeholder="Find keyword" className="mb-1.5 h-8 text-xs" />
              <div className="flex max-h-40 flex-wrap gap-1 overflow-y-auto">
                {keywords
                  .filter((k) => !kq || k.name.toLowerCase().includes(kq.toLowerCase()) || src.keywords?.includes(k.id))
                  .slice(0, 60)
                  .map((k) => (
                    <button key={k.id} type="button" className={chip(src.keywords?.includes(k.id) ?? false)} onClick={() => toggle('keywords', k.id)}>
                      {k.name}
                    </button>
                  ))}
              </div>
            </Group>
            <Group title="Only these information types (optional)">
              <div className="flex flex-wrap gap-1">
                {(['page', 'article', 'file', 'highlight', 'meeting', 'work_entry', 'capture'] as const).map((t) => (
                  <button key={t} type="button" className={chip(src.types?.includes(t) ?? false)} onClick={() => toggle('types', t)}>
                    {ITEM_ICON[t]} {ITEM_TYPE_LABEL[t]}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[11px] text-muted">With no collection or keyword chosen, types alone bring in your most recent 400 items of those types.</p>
            </Group>
          </>
        )}
      </div>
    </Modal>
  );
}

export function RelationDialog({
  title,
  from,
  to,
  relTypes,
  initialType = 'related_to',
  initialLabel = '',
  onClose,
  onSave,
}: {
  title: string;
  from?: string;
  to?: string;
  relTypes: { key: string; label: string; color: string }[];
  initialType?: string;
  initialLabel?: string;
  onClose: () => void;
  onSave: (type: string, label: string) => void;
}) {
  const [type, setType] = useState(initialType);
  const [label, setLabel] = useState(initialLabel);
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => onSave(type, label.trim())}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <p className="rounded-lg bg-surface-2 p-3">
          <b className="text-ink">{from ?? '…'}</b> <span className="text-muted">→</span> <b className="text-ink">{to ?? '…'}</b>
        </p>
        <Field label="Relationship">
          <div className="flex flex-wrap gap-1.5">
            {relTypes.map((t) => (
              <button key={t.key} type="button" onClick={() => setType(t.key)} className={cn('rounded-full border px-3 py-1.5 text-xs', type === t.key ? 'border-accent bg-accent-soft text-accent' : 'border-line text-ink hover:bg-surface-2')}>
                <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: t.color }} />
                {t.label}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Label" hint="Optional — e.g. “confirms the dose response”.">
          <Input value={label} onChange={(e) => setLabel(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
