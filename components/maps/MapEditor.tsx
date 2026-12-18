'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  applyNodeChanges,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeChange,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Archive, Bell, EyeOff, Filter, Link2, Maximize2, Minimize2, Pencil, Plus, Search, Share2, Shuffle, Trash2, Wand2 } from 'lucide-react';
import { Button, EmptyState, IconButton, Input, Loading, Menu } from '../ui';
import { TitleField } from '../journal/WorkEntryView';
import {
  AddItemsDialog,
  ConnectDialog,
  DynamicDialog,
  EdgeDetails,
  FiltersPanel,
  HiddenPanel,
  KeywordPickerDialog,
  Legend,
  NodeDetails,
  RelationDialog,
  ReviewPanel,
} from './MapPanels';
import { useAction, useCollections, useAllTags, useKeywords, useMap, useMapNodes, useRelationshipTypes } from '@/lib/hooks';
import * as api from '@/lib/api';
import * as docs from '@/lib/docs';
import * as kn from '@/lib/knowledge';
import * as maps from '@/lib/maps';
import { arrange } from '@/lib/layout';
import { buildGraph, leafNeighbours, type GEdge, type GNode, type HighlightInfo } from '@/lib/graph';
import { confirmAction, promptText, toast } from '@/lib/store';
import { ITEM_ICON, ITEM_TYPE_LABEL, MAP_CONTENT_MODES, MAP_LAYOUTS, MAP_NODE_COLORS } from '@/lib/constants';
import { cn, errorMessage } from '@/lib/utils';
import type { ItemType, KnowledgeMap, MapContentMode, MapDynamicSource, MapEdge, MapFilters, MapLayout, MapNode, MapSettings, NodeSize } from '@/lib/types';

// Stable empty values: a fresh [] or {} on every render would re-run the
// effects below in an endless loop ("Maximum update depth exceeded").
const NO_LIST: never[] = [];
const NO_MAP: Record<string, string[]> = {};
const NO_SETTINGS: MapSettings = {};
const NO_FILTERS: MapFilters = {};
const NO_DYNAMIC: MapDynamicSource = {};

const SIZES: Record<NodeSize, { w: number; h: number; text: string }> = {
  sm: { w: 170, h: 44, text: 'text-xs' },
  md: { w: 210, h: 56, text: 'text-sm' },
  lg: { w: 260, h: 72, text: 'text-base' },
};
const KW_SIZES: Record<NodeSize, { w: number; h: number }> = { sm: { w: 120, h: 34 }, md: { w: 150, h: 40 }, lg: { w: 190, h: 50 } };

type NodeData = {
  kind: GNode['kind'];
  title: string;
  type?: string;
  color: string;
  size: NodeSize;
  highlight: boolean;
  dim: boolean;
  pinned: boolean;
  importance?: number;
  degree: number;
};
type MapRFNode = Node<NodeData, 'item' | 'keyword' | 'custom'>;

const handleCls = '!h-2.5 !w-2.5 !border-2 !border-surface';

const ItemNode = memo(function ItemNode({ data, selected }: NodeProps<MapRFNode>) {
  const s = SIZES[data.size];
  const isHl = data.type === 'highlight';
  return (
    <div
      className={cn(
        'flex items-center gap-2 border-2 bg-surface px-3 shadow-sm transition-opacity',
        isHl ? 'rounded-2xl border-dashed' : 'rounded-xl',
        selected && 'ring-2 ring-accent ring-offset-2 ring-offset-bg',
        data.highlight && 'ring-2 ring-amber-400',
        data.dim && 'opacity-35',
      )}
      style={{ width: s.w, minHeight: s.h, borderColor: data.color }}
    >
      <Handle type="target" position={Position.Left} className={cn(handleCls, '!bg-muted')} />
      <span className={data.size === 'lg' ? 'text-2xl' : 'text-lg'}>{ITEM_ICON[data.type ?? 'page'] ?? '•'}</span>
      <span className="min-w-0 flex-1 py-1.5">
        <span className={cn('line-clamp-2 font-medium leading-tight text-ink', s.text)}>{data.title}</span>
        {data.size !== 'sm' && (
          <span className="block text-[10px] uppercase tracking-wide text-muted">
            {isHl ? `Highlight ${'★'.repeat(data.importance ?? 0)}` : ITEM_TYPE_LABEL[data.type ?? '']?.replace(/s$/, '')}
            {data.pinned && ' · 📌'}
          </span>
        )}
      </span>
      <Handle type="source" position={Position.Right} className={cn(handleCls, '!bg-accent')} />
    </div>
  );
});

const KeywordNode = memo(function KeywordNode({ data, selected }: NodeProps<MapRFNode>) {
  const s = KW_SIZES[data.size];
  return (
    <div
      className={cn('flex items-center justify-center rounded-full border-2 px-3 text-center font-semibold shadow-sm transition-opacity', selected && 'ring-2 ring-accent ring-offset-2 ring-offset-bg', data.highlight && 'ring-2 ring-amber-400', data.dim && 'opacity-35')}
      style={{ minWidth: s.w, height: s.h, borderColor: data.color, background: `color-mix(in srgb, ${data.color} 16%, var(--surface))`, color: 'var(--ink)' }}
    >
      <Handle type="target" position={Position.Left} className={cn(handleCls, '!bg-muted')} />
      <span className={cn('truncate', data.size === 'lg' ? 'text-base' : 'text-sm')}>
        🔑 {data.title}
        {data.pinned && ' 📌'}
      </span>
      <Handle type="source" position={Position.Right} className={cn(handleCls, '!bg-accent')} />
    </div>
  );
});

const CustomNode = memo(function CustomNode({ data, selected }: NodeProps<MapRFNode>) {
  const s = SIZES[data.size];
  return (
    <div
      className={cn('flex items-center gap-2 rounded-md border-2 border-dotted bg-surface-2 px-3 shadow-sm', selected && 'ring-2 ring-accent ring-offset-2 ring-offset-bg', data.highlight && 'ring-2 ring-amber-400', data.dim && 'opacity-35')}
      style={{ width: s.w, minHeight: s.h, borderColor: data.color }}
    >
      <Handle type="target" position={Position.Left} className={cn(handleCls, '!bg-muted')} />
      <span className="text-lg">◆</span>
      <span className={cn('line-clamp-3 flex-1 py-1.5 font-medium leading-tight text-ink', s.text)}>
        {data.title}
        {data.pinned && ' 📌'}
      </span>
      <Handle type="source" position={Position.Right} className={cn(handleCls, '!bg-accent')} />
    </div>
  );
});

const nodeTypes = { item: ItemNode, keyword: KeywordNode, custom: CustomNode };

const sizeOf = (n: GNode) => (n.kind === 'keyword' ? KW_SIZES[n.row.size] : SIZES[n.row.size]);

export function MapEditor({ id }: { id: string }) {
  const { data: map, isPending } = useMap(id);
  if (isPending) return <Loading />;
  if (!map)
    return (
      <div className="mx-auto max-w-xl p-6">
        <EmptyState title="Map not found">It may have been permanently deleted.</EmptyState>
      </div>
    );
  return (
    <ReactFlowProvider>
      <Editor map={map} />
    </ReactFlowProvider>
  );
}

type Panel = { kind: 'node'; id: string } | { kind: 'edge'; edge: GEdge } | { kind: 'hidden' } | { kind: 'review' } | null;
type AddMode = { title: string; types?: ItemType[] } | null;

function Editor({ map }: { map: KnowledgeMap }) {
  const router = useRouter();
  const act = useAction();
  const qc = useQueryClient();
  const flow = useReactFlow();
  const { data: mapNodes = NO_LIST, isPending: loadingNodes } = useMapNodes(map.id);
  const { data: relTypes = NO_LIST } = useRelationshipTypes();
  const { data: collections = NO_LIST } = useCollections();
  const { data: allTags = NO_LIST } = useAllTags();
  const { data: keywordList = NO_LIST } = useKeywords();
  const { data: mapEdges = NO_LIST } = useQuery({ queryKey: ['map-edges', map.id], queryFn: () => maps.listMapEdges(map.id).catch(() => [] as MapEdge[]) });

  const settings: MapSettings = map.settings ?? NO_SETTINGS;
  const filters: MapFilters = settings.filters ?? NO_FILTERS;
  const showLabels = settings.showLabels ?? true;
  const showSuggested = settings.showSuggested ?? true;
  const contentMode: MapContentMode = settings.contentMode ?? 'combined';
  const keywordMin = settings.keywordMin ?? 1;
  const isDynamic = settings.mode === 'dynamic';

  const itemIds = useMemo(() => mapNodes.filter((n) => n.item_id).map((n) => n.item_id!), [mapNodes]);
  const has = itemIds.length > 0;
  const { data: items = NO_LIST } = useQuery({ queryKey: ['map-items', itemIds], queryFn: () => maps.itemsByIds(itemIds), enabled: has });
  const { data: rels = NO_LIST } = useQuery({ queryKey: ['map-rels', map.id, itemIds], queryFn: () => maps.relationshipsAmong(itemIds), enabled: has });
  const { data: homes = NO_MAP } = useQuery({ queryKey: ['map-homes', itemIds], queryFn: () => docs.membershipsFor(itemIds), enabled: has });
  const { data: tagMap = NO_MAP } = useQuery({ queryKey: ['map-tags', itemIds], queryFn: () => docs.tagsFor(itemIds), enabled: has });
  const { data: itemKws = NO_LIST } = useQuery({ queryKey: ['map-kws', itemIds], queryFn: () => kn.keywordsForItems(itemIds).catch(() => []), enabled: has });
  const hlIds = useMemo(() => items.filter((i) => i.item_type === 'highlight').map((i) => i.id), [items]);
  const { data: hls = NO_LIST } = useQuery({ queryKey: ['map-hls', hlIds], queryFn: () => kn.highlightsByIds(hlIds).catch(() => []), enabled: hlIds.length > 0 });
  const { data: suggestions = NO_LIST } = useQuery({
    queryKey: ['map-sugg', itemIds],
    queryFn: () => kn.connectionSuggestions(itemIds).catch(() => []),
    enabled: itemIds.length > 1 && showSuggested,
  });

  const [fullscreen, setFullscreen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [query, setQuery] = useState('');
  const [hit, setHit] = useState(0);
  const [adding, setAdding] = useState<AddMode>(null);
  const [addingKw, setAddingKw] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [dynamicOpen, setDynamicOpen] = useState(false);
  const [pendingLink, setPendingLink] = useState<{ from: GNode; to: GNode } | null>(null);
  const [editRel, setEditRel] = useState<GEdge | null>(null);
  const [showMini, setShowMini] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [lastAdded, setLastAdded] = useState<string[]>([]);

  const saveSettings = (patch: Partial<MapSettings>) =>
    act(async () => {
      const next = { ...settings, ...patch };
      await maps.updateMap(map.id, { settings: next });
      qc.setQueryData<KnowledgeMap | null>(['map', map.id], (old) => (old ? { ...old, settings: next } : old));
    });
  const setFilters = (f: MapFilters) => saveSettings({ filters: f });
  const reloadNodes = () => qc.invalidateQueries({ queryKey: ['map-nodes', map.id] });

  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const relTypeMap = useMemo(() => new Map(relTypes.map((t) => [t.key, { label: t.label, color: t.color }])), [relTypes]);
  const kwMap = useMemo(() => new Map(keywordList.map((k) => [k.id, { name: k.name, color: k.color }])), [keywordList]);
  const hlMap = useMemo(() => new Map<string, HighlightInfo>(hls.map((h) => [h.id, { source_id: h.source_id, importance: h.importance, kind: h.kind, page_number: h.page_number }])), [hls]);

  // ---------------- What to show ----------------
  const graph = useMemo(
    () =>
      buildGraph({
        mode: contentMode,
        rows: mapNodes,
        items: itemById,
        highlights: hlMap,
        itemKeywords: itemKws,
        keywords: kwMap,
        rels,
        relTypes: relTypeMap,
        suggestions,
        mapEdges,
        filters,
        homes,
        tagMap,
        showSuggested,
        keywordMin,
      }),
    [contentMode, mapNodes, itemById, hlMap, itemKws, kwMap, rels, relTypeMap, suggestions, mapEdges, filters, homes, tagMap, showSuggested, keywordMin],
  );
  const nodeById = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph.nodes]);
  const rowById = useMemo(() => new Map(mapNodes.map((n) => [n.id, n])), [mapNodes]);
  const onMapItems = useMemo(() => new Set(itemIds), [itemIds]);
  const onMapKeywords = useMemo(() => new Set(mapNodes.filter((n) => n.keyword_id).map((n) => n.keyword_id!)), [mapNodes]);

  // Keywords that should appear but have no node yet: place them next to their documents.
  const tried = useRef(new Set<string>());
  useEffect(() => {
    const fresh = graph.missingKeywordIds.filter((id) => !tried.current.has(id));
    if (!fresh.length) return;
    fresh.forEach((id) => tried.current.add(id));
    const rowsByItem = new Map(mapNodes.filter((n) => n.item_id).map((n) => [n.item_id!, n]));
    const list = fresh.map((kid, i) => {
      const near = itemKws.filter((k) => k.keyword_id === kid).map((k) => rowsByItem.get(k.item_id)).filter(Boolean) as MapNode[];
      const cx = near.length ? near.reduce((s, n) => s + n.x, 0) / near.length : i * 180;
      const cy = near.length ? near.reduce((s, n) => s + n.y, 0) / near.length : -160;
      return { keywordId: kid, x: cx + 40 + (i % 4) * 30, y: cy - 120 - (i % 3) * 50 };
    });
    maps
      .addKeywordNodes(map.id, list, 'derived')
      .then(reloadNodes)
      .catch(() => {});
  }, [graph.missingKeywordIds]);

  // Dynamic maps update themselves when opened.
  const synced = useRef(false);
  const syncNow = useCallback(async () => {
    if (!settings.dynamic) return;
    setSyncing(true);
    try {
      const fresh = await maps.listNodes(map.id);
      const r = await maps.syncDynamicMap(map.id, settings.dynamic, fresh);
      setLastAdded(r.added);
      if (r.added.length || r.removed) toast(`Map updated: ${r.added.length} added${r.removed ? `, ${r.removed} no longer matching` : ''}.`);
      await maps.updateMap(map.id, { settings: { ...settings, lastSyncAt: new Date().toISOString() } });
      await qc.invalidateQueries();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setSyncing(false);
    }
  }, [map.id, settings, qc]);
  useEffect(() => {
    if (isDynamic && !synced.current && !loadingNodes) {
      synced.current = true;
      syncNow();
    }
  }, [isDynamic, loadingNodes, syncNow]);

  // ---------------- Search ----------------
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return NO_LIST as GNode[];
    return graph.nodes.filter((n) => n.title.toLowerCase().includes(q));
  }, [query, graph.nodes]);

  // ---------------- React Flow nodes (local state so dragging is smooth) ----------------
  const [nodes, setNodes] = useState<MapRFNode[]>([]);
  const selectedNodeId = panel?.kind === 'node' ? panel.id : null;
  useEffect(() => {
    const matchIds = new Set(matches.map((m) => m.id));
    setNodes((prev) => {
      const prevSel = new Set(prev.filter((p) => p.selected).map((p) => p.id));
      return graph.nodes.map((n) => ({
        id: n.id,
        type: n.kind,
        position: { x: n.row.x, y: n.row.y },
        draggable: !n.row.pinned,
        selected: prevSel.has(n.id) || n.id === selectedNodeId,
        data: {
          kind: n.kind,
          title: n.title,
          type: n.itemType,
          color: n.color ?? (n.kind === 'keyword' ? '#7C6A9E' : n.kind === 'custom' ? '#64748B' : map.color),
          size: n.row.size,
          highlight: matchIds.has(n.id),
          dim: matches.length > 0 && !matchIds.has(n.id),
          pinned: n.row.pinned,
          importance: n.importance,
          degree: n.degree,
        },
      }));
    });
  }, [graph.nodes, matches, map.color, selectedNodeId]);
  const onNodesChange = useCallback((changes: NodeChange<MapRFNode>[]) => setNodes((nds) => applyNodeChanges(changes, nds)), []);

  const edges: Edge[] = useMemo(
    () =>
      graph.edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        label: showLabels && e.kind !== 'keyword' ? e.label : undefined,
        labelStyle: { fontSize: 11, fill: e.color },
        labelBgStyle: { fill: 'var(--surface)' },
        style: { stroke: e.color, strokeWidth: e.width, strokeDasharray: e.dashed ? '6 4' : undefined, opacity: e.kind === 'keyword' ? 0.7 : 1 },
        markerEnd: e.kind === 'relation' || e.kind === 'keyword-approved' || e.kind === 'ai' || e.kind === 'map' ? { type: MarkerType.ArrowClosed, color: e.color, width: 16, height: 16 } : undefined,
        interactionWidth: 18,
        data: { g: e },
      })),
    [graph.edges, showLabels],
  );

  // ---------------- Positions ----------------
  const persistPositions = useCallback(
    async (moved: { id: string; x: number; y: number }[]) => {
      if (!moved.length) return;
      qc.setQueryData<MapNode[]>(['map-nodes', map.id], (old) =>
        old?.map((n) => {
          const m = moved.find((x) => x.id === n.id);
          return m ? { ...n, x: Math.round(m.x), y: Math.round(m.y) } : n;
        }),
      );
      try {
        await maps.saveNodePositions(moved);
      } catch (e) {
        toast(errorMessage(e), 'error');
      }
    },
    [qc, map.id],
  );

  async function applyLayout(kind: MapLayout) {
    const center = panel?.kind === 'node' ? panel.id : null;
    const pinned = Object.fromEntries(graph.nodes.filter((n) => n.row.pinned).map((n) => [n.id, { x: n.row.x, y: n.row.y }]));
    const pos = arrange(
      kind,
      graph.nodes.map((n) => ({ id: n.id, group: n.kind === 'item' ? n.itemType ?? 'other' : n.kind, ...sizeOf(n) })),
      graph.edges.map((e) => ({ source: e.source, target: e.target })),
      { center, pinned },
    );
    const moved = graph.nodes.filter((n) => !n.row.pinned && pos[n.id]).map((n) => ({ id: n.id, x: pos[n.id].x, y: pos[n.id].y }));
    await persistPositions(moved);
    if (kind !== map.layout) {
      await maps.updateMap(map.id, { layout: kind });
      qc.setQueryData<KnowledgeMap | null>(['map', map.id], (old) => (old ? { ...old, layout: kind } : old));
    }
    setTimeout(() => flow.fitView({ padding: 0.2, duration: 400 }), 60);
  }

  const goToMatch = (i: number) => {
    const n = matches[i];
    if (!n) return;
    const s = sizeOf(n);
    flow.setCenter(n.row.x + s.w / 2, n.row.y + s.h / 2, { zoom: 1.2, duration: 400 });
    setPanel({ kind: 'node', id: n.id });
  };

  // ---------------- Adding ----------------
  const freeSpot = () => {
    const xs = mapNodes.map((n) => n.x);
    return { x: xs.length ? Math.max(...xs) + 320 : 0, y: 0 };
  };

  async function addItems(ids: string[], near?: { x: number; y: number }) {
    const fresh = [...new Set(ids)].filter((i) => !onMapItems.has(i));
    const hiddenRows = mapNodes.filter((n) => n.item_id && ids.includes(n.item_id) && n.hidden);
    if (hiddenRows.length) await act(() => maps.setNodesHidden(hiddenRows.map((r) => r.id), false));
    if (!fresh.length) return hiddenRows.length ? undefined : toast('Those items are already on the map.');
    const start = near ?? freeSpot();
    const cols = Math.ceil(Math.sqrt(fresh.length));
    const placed = fresh.map((id, i) =>
      near
        ? { id, x: near.x + 300 * Math.cos((2 * Math.PI * i) / fresh.length), y: near.y + 170 * Math.sin((2 * Math.PI * i) / fresh.length) }
        : { id, x: start.x + (i % cols) * 250, y: start.y + Math.floor(i / cols) * 110 },
    );
    if (await act(() => maps.addNodes(map.id, placed), `Added ${fresh.length} item${fresh.length === 1 ? '' : 's'}`)) setTimeout(() => flow.fitView({ padding: 0.2, duration: 400 }), 300);
  }

  async function addKeywords(keywordIds: string[], withItems: boolean) {
    const s = freeSpot();
    await act(() => maps.addKeywordNodes(map.id, keywordIds.map((k, i) => ({ keywordId: k, x: s.x + (i % 4) * 190, y: s.y - 140 - Math.floor(i / 4) * 70 })), 'manual'), 'Keywords added');
    if (withItems) {
      const lists = await Promise.all(keywordIds.map((k) => kn.itemsWithKeyword(k)));
      await addItems(lists.flat().map((i) => i.id));
    }
    if (contentMode === 'document' || contentMode === 'knowledge') toast('Keywords show in Combined and Topic view.');
  }

  async function connect(from: GNode, to: GNode, type: string, label: string) {
    if (from.kind === 'item' && to.kind === 'item') {
      if (await act(() => maps.createRelationship(from.itemId!, to.itemId!, type, label || null), 'Connected')) setPendingLink(null);
    } else if (await act(() => maps.createMapEdge(map.id, from.id, to.id, label), 'Connected on this map')) {
      setPendingLink(null);
      qc.invalidateQueries({ queryKey: ['map-edges', map.id] });
    }
  }

  // ---------------- Node actions ----------------
  const selectedNode = panel?.kind === 'node' ? nodeById.get(panel.id) ?? null : null;
  const nodeActions = (n: GNode) => ({
    onClose: () => setPanel(null),
    onFocus: () => setFilters({ ...filters, focus: n.itemId ?? n.id, depth: filters.depth || 1 }),
    onTogglePin: () => act(() => maps.updateNode(n.id, { pinned: !n.row.pinned }), n.row.pinned ? 'Unpinned' : 'Pinned — automatic layout will leave it in place'),
    onHide: async () => {
      if (await act(() => maps.updateNode(n.id, { hidden: true }), 'Hidden on this map')) setPanel(null);
    },
    onRemove: async () => {
      const what = n.kind === 'item' ? `“${n.title}” stays in BioKnowledge with all its links and keywords` : n.kind === 'keyword' ? `The keyword “${n.title}” stays on your documents` : 'This custom node exists only on this map and will be removed';
      if (await confirmAction({ title: 'Remove from this map?', message: `${what}. Only this map changes.`, confirm: 'Remove from map' })) {
        // Keyword nodes that come from documents would come straight back — hide them instead.
        const derived = n.kind === 'keyword' && graph.edges.some((e) => e.keywordId === n.keywordId || e.kind === 'cooccur');
        if (await act(() => (derived ? maps.updateNode(n.id, { hidden: true, origin: 'derived' }) : maps.removeNode(n.id)), derived ? 'Hidden (it comes from your documents’ keywords)' : 'Removed from map')) setPanel(null);
      }
    },
    onColor: (c: string | null) => act(() => maps.updateNode(n.id, { color: c })),
    onSize: (s: NodeSize) => act(() => maps.updateNode(n.id, { size: s })),
    onAddItems: (ids: string[]) => addItems(ids, { x: n.row.x, y: n.row.y }),
    onAddKeywords: (ids: string[]) => addKeywords(ids, false),
    onEditCustom: (patch: { label?: string; note?: string }) => act(() => maps.updateNode(n.id, patch)),
    onExpand: async () => {
      try {
        // Show hidden neighbours first, then bring in connected items from the library.
        const hiddenNear = mapNodes.filter((r) => r.hidden && ((n.itemId && rels.some((x) => (x.source_id === n.itemId && x.target_id === r.item_id) || (x.target_id === n.itemId && x.source_id === r.item_id))) || (n.keywordId && r.item_id && itemKws.some((k) => k.item_id === r.item_id && k.keyword_id === n.keywordId))));
        if (hiddenNear.length) await maps.setNodesHidden(hiddenNear.map((r) => r.id), false);
        let ids: string[] = [];
        if (n.kind === 'item') {
          ids = await maps.neighbourIds(n.itemId!);
          if (n.itemType === 'highlight') {
            const src = hlMap.get(n.itemId!)?.source_id;
            if (src) ids.push(src);
          } else ids.push(...(await kn.listHighlights({ sourceId: n.itemId! })).map((h) => h.id));
        } else if (n.kind === 'keyword') ids = (await kn.itemsWithKeyword(n.keywordId!)).map((i) => i.id);
        const fresh = ids.filter((i) => !onMapItems.has(i));
        if (fresh.length) await addItems(fresh, { x: n.row.x, y: n.row.y });
        else {
          await reloadNodes();
          toast(hiddenNear.length ? `Showing ${hiddenNear.length} hidden node${hiddenNear.length === 1 ? '' : 's'}` : 'Everything connected is already on the map.');
        }
      } catch (e) {
        toast(errorMessage(e), 'error');
      }
    },
    onCollapse: async () => {
      const leaves = leafNeighbours(n.id, graph.edges);
      if (!leaves.length) return toast('Nothing to collapse — its neighbours are connected to other nodes too.');
      await act(() => maps.setNodesHidden(leaves, true), `Collapsed ${leaves.length} node${leaves.length === 1 ? '' : 's'} (see “Hidden” to show them again)`);
    },
  });

  const labelOfRow = (id: string) => {
    const r = rowById.get(id);
    if (!r) return '…';
    if (r.kind === 'keyword') return `🔑 ${kwMap.get(r.keyword_id!)?.name ?? 'Keyword'}`;
    if (r.kind === 'custom') return `◆ ${r.label}`;
    const it = itemById.get(r.item_id!);
    return `${ITEM_ICON[it?.item_type ?? 'page']} ${it?.title ?? '…'}`;
  };
  const nodeTitle = (id: string) => nodeById.get(id)?.title ?? '…';

  const activeFilterCount =
    (filters.types?.length ?? 0) +
    (filters.relations?.length ?? 0) +
    (filters.collections?.length ?? 0) +
    (filters.tags?.length ?? 0) +
    (filters.keywords?.length ?? 0) +
    (filters.from ? 1 : 0) +
    (filters.to ? 1 : 0) +
    (filters.focus && filters.depth ? 1 : 0);
  const pendingSuggestions = suggestions.filter((s) => onMapItems.has(s.a) && onMapItems.has(s.b)).length;
  const emptyMap = mapNodes.length === 0;
  const nothingVisible = !emptyMap && graph.nodes.length === 0;

  return (
    <div className={cn('flex flex-col bg-bg', fullscreen ? 'fixed inset-0 z-40' : 'h-[calc(100dvh-3.5rem)]')}>
      {/* Header */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2">
        <Link href="/maps" className="text-sm text-muted hover:text-ink">
          Maps
        </Link>
        <span className="text-muted">›</span>
        <span className="text-xl">{map.icon}</span>
        <div className="min-w-40 flex-1 [&_textarea]:!text-lg">
          <TitleField id={map.id} value={map.title} />
        </div>
        {isDynamic && (
          <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent" title="This map follows collections, keywords or types">
            Dynamic
          </span>
        )}
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setHit(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && matches.length) {
                const next = (hit + 1) % matches.length;
                setHit(next);
                goToMatch(e.shiftKey ? hit : next);
              }
            }}
            placeholder="Find on map"
            className="h-8 w-36 pl-8 text-sm"
          />
          {query && <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-muted">{matches.length}</span>}
        </div>
        <select value={contentMode} onChange={(e) => saveSettings({ contentMode: e.target.value as MapContentMode })} className="h-8 rounded-lg border border-line bg-surface px-2 text-sm" aria-label="What to show" title="What to show (independent of the layout)">
          {MAP_CONTENT_MODES.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
        <select value={map.layout} onChange={(e) => applyLayout(e.target.value as MapLayout)} className="h-8 rounded-lg border border-line bg-surface px-2 text-sm" aria-label="Layout" title="Apply a layout">
          {MAP_LAYOUTS.map((l) => (
            <option key={l.id} value={l.id}>
              {l.label}
            </option>
          ))}
        </select>
        <IconButton label="Tidy up: automatic layout without overlaps (pinned nodes stay)" onClick={() => applyLayout(map.layout)}>
          <Wand2 className="h-4 w-4" />
        </IconButton>
        <Button size="sm" variant={filtersOpen || activeFilterCount ? 'primary' : 'secondary'} onClick={() => setFiltersOpen((v) => !v)}>
          <Filter className="h-4 w-4" /> Filters{activeFilterCount ? ` (${activeFilterCount})` : ''}
        </Button>
        <Button size="sm" variant={panel?.kind === 'review' ? 'primary' : 'secondary'} onClick={() => setPanel(panel?.kind === 'review' ? null : { kind: 'review' })} title="New possible connections and dynamic updates">
          <Bell className="h-4 w-4" /> Updates{pendingSuggestions ? ` (${pendingSuggestions})` : ''}
        </Button>
        {graph.hiddenRows.length > 0 && (
          <Button size="sm" variant={panel?.kind === 'hidden' ? 'primary' : 'secondary'} onClick={() => setPanel(panel?.kind === 'hidden' ? null : { kind: 'hidden' })}>
            <EyeOff className="h-4 w-4" /> {graph.hiddenRows.length}
          </Button>
        )}
        <Menu
          label="Add to map"
          trigger={
            <span className="inline-flex h-7 items-center gap-1 rounded-md bg-accent px-2.5 text-sm font-medium text-on-accent">
              <Plus className="h-4 w-4" /> Add
            </span>
          }
          items={[
            { label: 'Documents & PDFs', icon: <span>{ITEM_ICON.file}</span>, onClick: () => setAdding({ title: 'Add documents', types: ['file'] }) },
            { label: 'Articles', icon: <span>{ITEM_ICON.article}</span>, onClick: () => setAdding({ title: 'Add articles', types: ['article'] }) },
            { label: 'Notes (pages)', icon: <span>{ITEM_ICON.page}</span>, onClick: () => setAdding({ title: 'Add notes', types: ['page'] }) },
            { label: 'Work entries', icon: <span>{ITEM_ICON.work_entry}</span>, onClick: () => setAdding({ title: 'Add work entries', types: ['work_entry'] }) },
            { label: 'Meeting notes', icon: <span>{ITEM_ICON.meeting}</span>, onClick: () => setAdding({ title: 'Add meeting notes', types: ['meeting'] }) },
            { label: 'Knowledge Highlights', icon: <span>{ITEM_ICON.highlight}</span>, onClick: () => setAdding({ title: 'Add Knowledge Highlights', types: ['highlight'] }) },
            { label: 'Anything (search everything)', icon: <Search className="h-4 w-4" />, onClick: () => setAdding({ title: 'Add to this map' }) },
            'sep',
            { label: 'Keywords', icon: <span>🔑</span>, onClick: () => setAddingKw(true) },
            {
              label: 'Custom node',
              icon: <span>◆</span>,
              onClick: async () => {
                const label = await promptText({ title: 'Custom node', label: 'Text', placeholder: 'e.g. Open question: capsid dose?', confirm: 'Add' });
                if (label) {
                  const s = freeSpot();
                  await act(() => maps.addCustomNode(map.id, label, s.x, s.y - 120), 'Added');
                }
              },
            },
            { label: 'Manual connection', icon: <Link2 className="h-4 w-4" />, onClick: () => setConnecting(true) },
          ]}
        />
        <IconButton label={fullscreen ? 'Exit full screen' : 'Full screen'} onClick={() => setFullscreen((f) => !f)}>
          {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </IconButton>
        <Menu
          label="Map options"
          items={[
            { label: isDynamic ? 'Map contents: dynamic…' : 'Map contents: manual…', icon: <Shuffle className="h-4 w-4" />, onClick: () => setDynamicOpen(true) },
            'sep',
            { label: showLabels ? 'Hide connection labels' : 'Show connection labels', onClick: () => saveSettings({ showLabels: !showLabels }) },
            { label: showSuggested ? 'Hide suggested connections' : 'Show suggested connections', onClick: () => saveSettings({ showSuggested: !showSuggested }) },
            { label: showMini ? 'Hide mini-map' : 'Show mini-map', onClick: () => setShowMini((v) => !v) },
            'sep',
            {
              label: 'Edit description',
              icon: <Pencil className="h-4 w-4" />,
              onClick: async () => {
                const d = await promptText({ title: 'Map description', label: 'Description', initial: map.description || ' ' });
                if (d !== null) act(() => maps.updateMap(map.id, { description: d.trim() }), 'Saved');
              },
            },
            {
              label: 'Change icon',
              onClick: async () => {
                const i = await promptText({ title: 'Map icon', label: 'Emoji', initial: map.icon });
                if (i) act(() => maps.updateMap(map.id, { icon: i.slice(0, 8) }));
              },
            },
            ...MAP_NODE_COLORS.slice(0, 5).map((c) => ({
              label: `Default colour ${c}`,
              icon: <span className="h-3 w-3 rounded-full" style={{ background: c }} />,
              onClick: () => act(() => maps.updateMap(map.id, { color: c })),
            })),
            'sep',
            { label: 'Archive map', icon: <Archive className="h-4 w-4" />, onClick: () => act(() => api.archiveItem(map.id, true), 'Archived').then(() => router.push('/maps')) },
            {
              label: 'Delete map',
              icon: <Trash2 className="h-4 w-4" />,
              danger: true,
              onClick: async () => {
                if (await confirmAction({ title: 'Move this map to the trash?', message: 'Only the map is removed. The documents, highlights, keywords and links on it stay untouched.', confirm: 'Move to trash', danger: true }))
                  if (await act(() => api.trashItem(map.id), 'Map moved to trash')) router.push('/maps');
              },
            },
          ]}
        />
      </div>

      <div className="relative flex min-h-0 flex-1">
        {filtersOpen && (
          <FiltersPanel
            filters={filters}
            onChange={setFilters}
            relTypes={relTypes}
            collections={collections.map((c) => ({ id: c.id, label: `${c.icon} ${c.name}` }))}
            tags={allTags.map((t) => t.name)}
            keywords={keywordList.filter((k) => itemKws.some((ik) => ik.keyword_id === k.id)).map((k) => ({ id: k.id, name: k.name }))}
            keywordMin={keywordMin}
            onKeywordMin={(n) => saveSettings({ keywordMin: n })}
            focusLabel={filters.focus ? graph.nodes.find((n) => n.itemId === filters.focus || n.id === filters.focus)?.title ?? itemById.get(filters.focus)?.title ?? 'selected node' : null}
            onClose={() => setFiltersOpen(false)}
          />
        )}

        <div className="relative min-w-0 flex-1">
          {loadingNodes ? (
            <Loading />
          ) : emptyMap ? (
            <div className="flex h-full items-center justify-center p-6">
              <EmptyState
                icon={<Share2 />}
                title="This map is empty"
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button variant="primary" onClick={() => setAdding({ title: 'Add to this map' })}>
                      Add items
                    </Button>
                    <Button onClick={() => setAddingKw(true)}>Add keywords</Button>
                    <Button onClick={() => setDynamicOpen(true)}>Make it dynamic</Button>
                  </div>
                }
              >
                Choose documents, articles, notes, meetings, work entries, highlights or keywords — or let the map follow a collection or keyword.
              </EmptyState>
            </div>
          ) : (
            <>
              <ReactFlow
                nodes={nodes}
                edges={edges}
                nodeTypes={nodeTypes}
                onNodesChange={onNodesChange}
                onNodeDragStop={(_, __, dragged) => persistPositions(dragged.map((d) => ({ id: d.id, x: d.position.x, y: d.position.y })))}
                onNodeClick={(_, n) => setPanel({ kind: 'node', id: n.id })}
                onPaneClick={() => setPanel((p) => (p?.kind === 'node' || p?.kind === 'edge' ? null : p))}
                onConnect={(c: Connection) => {
                  const from = c.source ? nodeById.get(c.source) : undefined;
                  const to = c.target ? nodeById.get(c.target) : undefined;
                  if (!from || !to || from.id === to.id) return;
                  if (from.kind === 'item' && to.kind === 'item') setPendingLink({ from, to });
                  else
                    promptText({ title: 'Connect on this map', label: 'Label (optional)', placeholder: 'e.g. raises the question', confirm: 'Connect' }).then((label) => {
                      if (label !== null) connect(from, to, 'related_to', label);
                    });
                }}
                onEdgeClick={(_, e) => setPanel({ kind: 'edge', edge: (e.data as { g: GEdge }).g })}
                fitView
                fitViewOptions={{ padding: 0.2 }}
                minZoom={0.1}
                maxZoom={2.5}
                proOptions={{ hideAttribution: true }}
                colorMode="system"
              >
                <Background gap={24} />
                <Controls showInteractive={false} />
                {showMini && <MiniMap pannable zoomable nodeColor={(n) => (n.data as NodeData).color} className="!hidden sm:!block" />}
              </ReactFlow>
              {nothingVisible && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                  <div className="pointer-events-auto max-w-sm rounded-xl border border-line bg-surface p-4 text-center text-sm shadow">
                    <p className="font-medium text-ink">Nothing to show in “{MAP_CONTENT_MODES.find((m) => m.id === contentMode)?.label}”</p>
                    <p className="mt-1 text-muted">
                      {contentMode === 'topic'
                        ? 'Topic view shows keywords. Add keywords to the documents on this map (Keywords & highlights), or lower “Keywords shown” in Filters.'
                        : contentMode === 'knowledge'
                          ? 'Knowledge view shows Knowledge Highlights. Add some with “+ Add → Knowledge Highlights”.'
                          : 'Your filters hide everything. Clear them in Filters.'}
                    </p>
                    <Button size="sm" className="mt-3" onClick={() => saveSettings({ contentMode: 'combined' })}>
                      Switch to Combined
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
          <Legend
            relTypes={relTypes.filter((t) => graph.edges.some((e) => e.rel?.relation_type === t.key))}
            hasSuggestions={graph.edges.some((e) => e.kind === 'suggestion')}
            hasKeywords={graph.nodes.some((n) => n.kind === 'keyword')}
            hasSources={graph.edges.some((e) => e.kind === 'source')}
          />
        </div>

        {panel?.kind === 'node' && selectedNode && <NodeDetails node={selectedNode} item={selectedNode.itemId ? itemById.get(selectedNode.itemId) ?? null : null} onMap={onMapItems} a={nodeActions(selectedNode)} />}
        {panel?.kind === 'edge' && (
          <EdgeDetails
            edge={panel.edge}
            from={nodeTitle(panel.edge.source)}
            to={nodeTitle(panel.edge.target)}
            onClose={() => setPanel(null)}
            onApproveSuggestion={async () => {
              if (panel.edge.suggestion && (await act(() => kn.approveConnection(panel.edge.suggestion!), 'Connected'))) setPanel(null);
            }}
            onRejectSuggestion={async () => {
              if (panel.edge.suggestion && (await act(() => kn.rejectConnection(panel.edge.suggestion!.a, panel.edge.suggestion!.b), 'Dismissed'))) setPanel(null);
            }}
            onApproveAi={async () => {
              if (panel.edge.rel && (await act(() => maps.updateRelationship(panel.edge.rel!.id, { status: 'approved' }), 'Approved'))) setPanel(null);
            }}
            onEditRelation={() => setEditRel(panel.edge)}
            onDeleteRelation={async () => {
              if (panel.edge.rel && (await confirmAction({ title: 'Delete this link?', message: 'The link is removed everywhere (it is the same link shown in “Related information”). Both items stay.', confirm: 'Delete link', danger: true })))
                if (await act(() => maps.deleteRelationship(panel.edge.rel!.id), 'Link deleted')) setPanel(null);
            }}
            onDeleteMapEdge={async () => {
              if (panel.edge.mapEdge && (await act(() => maps.deleteMapEdge(panel.edge.mapEdge!.id), 'Deleted'))) {
                setPanel(null);
                qc.invalidateQueries({ queryKey: ['map-edges', map.id] });
              }
            }}
            onRenameMapEdge={async () => {
              const label = await promptText({ title: 'Connection label', label: 'Label', initial: panel.edge.mapEdge?.label ?? '' });
              if (label !== null && panel.edge.mapEdge && (await act(() => maps.updateMapEdge(panel.edge.mapEdge!.id, label)))) qc.invalidateQueries({ queryKey: ['map-edges', map.id] });
            }}
          />
        )}
        {panel?.kind === 'hidden' && (
          <HiddenPanel
            rows={graph.hiddenRows}
            labelOf={labelOfRow}
            onShow={(id) => act(() => maps.setNodesHidden([id], false))}
            onShowAll={() => act(() => maps.setNodesHidden(graph.hiddenRows.map((r) => r.id), false), 'Showing everything')}
            onClose={() => setPanel(null)}
          />
        )}
        {panel?.kind === 'review' && (
          <ReviewPanel
            itemIds={itemIds}
            dynamic={isDynamic}
            lastAdded={lastAdded}
            onSync={syncNow}
            syncing={syncing}
            onClose={() => setPanel(null)}
            labelOf={(id) => itemById.get(id)?.title ?? '…'}
          />
        )}
      </div>

      {adding && (
        <AddItemsDialog
          title={adding.title}
          types={adding.types}
          exclude={itemIds}
          onClose={() => setAdding(null)}
          onAdd={async (ids) => {
            setAdding(null);
            await addItems(ids);
          }}
        />
      )}
      {addingKw && (
        <KeywordPickerDialog
          onMapIds={onMapKeywords}
          onClose={() => setAddingKw(false)}
          onAdd={async (ids, withItems) => {
            setAddingKw(false);
            await addKeywords(ids, withItems);
          }}
        />
      )}
      {connecting && (
        <ConnectDialog
          nodes={graph.nodes}
          relTypes={relTypes}
          onClose={() => setConnecting(false)}
          onSave={async (from, to, type, label) => {
            setConnecting(false);
            await connect(from, to, type, label);
          }}
        />
      )}
      {dynamicOpen && (
        <DynamicDialog
          initialMode={isDynamic ? 'dynamic' : 'manual'}
          initial={settings.dynamic ?? NO_DYNAMIC}
          collections={collections.map((c) => ({ id: c.id, label: `${c.icon} ${c.name}` }))}
          onClose={() => setDynamicOpen(false)}
          onSave={async (mode, src) => {
            setDynamicOpen(false);
            const next = { ...settings, mode, dynamic: src };
            if (await act(() => maps.updateMap(map.id, { settings: next }), mode === 'dynamic' ? 'Dynamic map saved' : 'Manual map')) {
              qc.setQueryData<KnowledgeMap | null>(['map', map.id], (old) => (old ? { ...old, settings: next } : old));
              if (mode === 'dynamic') {
                setSyncing(true);
                try {
                  const fresh = await maps.listNodes(map.id);
                  const r = await maps.syncDynamicMap(map.id, src, fresh);
                  setLastAdded(r.added);
                  toast(`${r.added.length} item${r.added.length === 1 ? '' : 's'} added from your sources.`);
                  await qc.invalidateQueries();
                  if (r.added.length) setTimeout(() => applyLayout(map.layout), 600);
                } catch (e) {
                  toast(errorMessage(e), 'error');
                } finally {
                  setSyncing(false);
                }
              }
            }
          }}
        />
      )}
      {pendingLink && (
        <RelationDialog
          title="Connect these items"
          from={pendingLink.from.title}
          to={pendingLink.to.title}
          relTypes={relTypes}
          onClose={() => setPendingLink(null)}
          onSave={(type, label) => connect(pendingLink.from, pendingLink.to, type, label)}
        />
      )}
      {editRel?.rel && (
        <RelationDialog
          title="Change relationship"
          from={nodeTitle(editRel.source)}
          to={nodeTitle(editRel.target)}
          relTypes={relTypes}
          initialType={editRel.rel.relation_type}
          initialLabel={editRel.rel.label ?? ''}
          onClose={() => setEditRel(null)}
          onSave={async (type, label) => {
            if (await act(() => maps.updateRelationship(editRel.rel!.id, { relation_type: type, label: label || null }), 'Saved')) {
              setEditRel(null);
              setPanel(null);
            }
          }}
        />
      )}
    </div>
  );
}

