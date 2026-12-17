'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { memo, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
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
import {
  Archive,
  Crosshair,
  ExternalLink,
  Filter,
  Maximize2,
  Minimize2,
  Pencil,
  Plus,
  Search,
  Share2,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { Button, EmptyState, Field, IconButton, Input, Loading, Menu, Modal, PhaseBadge, Spinner } from '../ui';
import { SourcePicker } from './SourcePicker';
import { TitleField } from '../journal/WorkEntryView';
import { itemHref } from '../journal/LinkedItems';
import { useAction, useCollections, useAllTags, useMap, useMapNodes, useRelationshipTypes } from '@/lib/hooks';
import * as api from '@/lib/api';
import * as docs from '@/lib/docs';
import * as maps from '@/lib/maps';
import { layout, withinDepth } from '@/lib/layout';
import { confirmAction, promptText, toast } from '@/lib/store';
import { ITEM_ICON, ITEM_TYPE_LABEL, MAP_LAYOUTS, MAP_NODE_COLORS } from '@/lib/constants';
import { cn, errorMessage } from '@/lib/utils';
import type { ItemType, KnowledgeMap, MapFilters, MapItem, MapLayout, MapNode, MapSettings, NodeSize, Relationship } from '@/lib/types';

const SIZES: Record<NodeSize, { w: number; h: number; text: string }> = {
  sm: { w: 170, h: 44, text: 'text-xs' },
  md: { w: 210, h: 56, text: 'text-sm' },
  lg: { w: 260, h: 72, text: 'text-base' },
};

type ItemNodeData = {
  title: string;
  type: ItemType;
  color: string;
  size: NodeSize;
  highlight: boolean;
  dim: boolean;
};
type ItemNodeType = Node<ItemNodeData, 'item'>;

const ItemNode = memo(function ItemNode({ data, selected }: NodeProps<ItemNodeType>) {
  const s = SIZES[data.size];
  return (
    <div
      className={cn(
        'flex items-center gap-2 rounded-xl border-2 bg-surface px-3 shadow-sm transition-opacity',
        selected && 'ring-2 ring-accent ring-offset-2 ring-offset-bg',
        data.highlight && 'ring-2 ring-amber-400',
        data.dim && 'opacity-35',
      )}
      style={{ width: s.w, minHeight: s.h, borderColor: data.color }}
    >
      <Handle type="target" position={Position.Left} className="!h-2.5 !w-2.5 !border-2 !border-surface !bg-muted" />
      <span className={data.size === 'lg' ? 'text-2xl' : 'text-lg'}>{ITEM_ICON[data.type] ?? '•'}</span>
      <span className="min-w-0 flex-1 py-1.5">
        <span className={cn('line-clamp-2 font-medium leading-tight text-ink', s.text)}>{data.title}</span>
        {data.size !== 'sm' && <span className="block text-[10px] uppercase tracking-wide text-muted">{ITEM_TYPE_LABEL[data.type]?.replace(/s$/, '')}</span>}
      </span>
      <Handle type="source" position={Position.Right} className="!h-2.5 !w-2.5 !border-2 !border-surface !bg-accent" />
    </div>
  );
});

const nodeTypes = { item: ItemNode };

// Stable empty values: a fresh [] or {} on every render would re-run the
// effects below in an endless loop ("Maximum update depth exceeded").
const NO_LIST: never[] = [];
const NO_MAP: Record<string, string[]> = {};
const NO_SETTINGS: MapSettings = {};
const NO_FILTERS: MapFilters = {};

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

function Editor({ map }: { map: KnowledgeMap }) {
  const router = useRouter();
  const act = useAction();
  const qc = useQueryClient();
  const flow = useReactFlow();
  const { data: mapNodes = NO_LIST, isPending: loadingNodes } = useMapNodes(map.id);
  const { data: relTypes = NO_LIST } = useRelationshipTypes();
  const { data: collections = NO_LIST } = useCollections();
  const { data: allTags = NO_LIST } = useAllTags();

  const itemIds = useMemo(() => mapNodes.map((n) => n.item_id), [mapNodes]);
  const { data: items = NO_LIST } = useQuery({ queryKey: ['map-items', itemIds], queryFn: () => maps.itemsByIds(itemIds), enabled: itemIds.length > 0 });
  const { data: rels = NO_LIST } = useQuery({ queryKey: ['map-rels', map.id, itemIds], queryFn: () => maps.relationshipsAmong(itemIds), enabled: itemIds.length > 0 });
  const { data: homes = NO_MAP } = useQuery({ queryKey: ['map-homes', itemIds], queryFn: () => docs.membershipsFor(itemIds), enabled: itemIds.length > 0 });
  const { data: tagMap = NO_MAP } = useQuery({ queryKey: ['map-tags', itemIds], queryFn: () => docs.tagsFor(itemIds), enabled: itemIds.length > 0 });

  const settings: MapSettings = map.settings ?? NO_SETTINGS;
  const filters: MapFilters = settings.filters ?? NO_FILTERS;
  const showLabels = settings.showLabels ?? true;
  const showSuggested = settings.showSuggested ?? true;

  const [fullscreen, setFullscreen] = useState(false);
  const [panel, setPanel] = useState<'filters' | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null); // map node id
  const [query, setQuery] = useState('');
  const [hit, setHit] = useState(0);
  const [adding, setAdding] = useState(false);
  const [pendingLink, setPendingLink] = useState<Connection | null>(null);
  const [editEdge, setEditEdge] = useState<Relationship | null>(null);
  const [showMini, setShowMini] = useState(true);

  const saveSettings = (patch: Partial<MapSettings>) =>
    act(async () => {
      const next = { ...settings, ...patch };
      await maps.updateMap(map.id, { settings: next });
      qc.setQueryData<KnowledgeMap | null>(['map', map.id], (old) => (old ? { ...old, settings: next } : old));
    });
  const setFilters = (f: MapFilters) => saveSettings({ filters: f });

  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const relTypeByKey = useMemo(() => new Map(relTypes.map((t) => [t.key, t])), [relTypes]);

  // ---------------- Filtering ----------------
  const visibleNodes = useMemo(() => {
    let list = mapNodes.filter((n) => {
      const it = itemById.get(n.item_id);
      if (!it || it.deleted_at) return false;
      if (filters.types?.length && !filters.types.includes(it.item_type)) return false;
      if (filters.collections?.length && !(homes[it.id] ?? []).some((c) => filters.collections!.includes(c))) return false;
      if (filters.tags?.length && !(tagMap[it.id] ?? []).some((t) => filters.tags!.includes(t))) return false;
      if (filters.from && it.created_at.slice(0, 10) < filters.from) return false;
      if (filters.to && it.created_at.slice(0, 10) > filters.to) return false;
      return true;
    });
    if (filters.focus && filters.depth) {
      const focusNode = mapNodes.find((n) => n.item_id === filters.focus);
      if (focusNode) {
        const keep = withinDepth(focusNode.item_id, filters.depth, rels.map((r) => ({ source: r.source_id, target: r.target_id })));
        list = list.filter((n) => keep.has(n.item_id));
      }
    }
    return list;
  }, [mapNodes, itemById, filters, homes, tagMap, rels]);

  const visibleItemIds = useMemo(() => new Set(visibleNodes.map((n) => n.item_id)), [visibleNodes]);
  const visibleRels = useMemo(
    () =>
      rels.filter(
        (r) =>
          visibleItemIds.has(r.source_id) &&
          visibleItemIds.has(r.target_id) &&
          (!filters.relations?.length || filters.relations.includes(r.relation_type)) &&
          (showSuggested || r.status === 'approved'),
      ),
    [rels, visibleItemIds, filters.relations, showSuggested],
  );

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [] as MapNode[];
    return visibleNodes.filter((n) => itemById.get(n.item_id)?.title.toLowerCase().includes(q));
  }, [query, visibleNodes, itemById]);

  // ---------------- Nodes (local state so dragging is smooth) ----------------
  const [nodes, setNodes] = useState<ItemNodeType[]>([]);
  useEffect(() => {
    const matchIds = new Set(matches.map((m) => m.id));
    setNodes((prev) => {
      const prevSel = new Set(prev.filter((p) => p.selected).map((p) => p.id));
      return visibleNodes.map((n) => {
        const it = itemById.get(n.item_id)!;
        return {
          id: n.id,
          type: 'item' as const,
          position: { x: n.x, y: n.y },
          selected: prevSel.has(n.id) || n.id === selectedId,
          data: {
            title: it.title,
            type: it.item_type,
            color: n.color ?? map.color,
            size: n.size,
            highlight: matchIds.has(n.id),
            dim: matches.length > 0 && !matchIds.has(n.id),
          },
        };
      });
    });
  }, [visibleNodes, itemById, matches, map.color, selectedId]);

  const onNodesChange = useCallback((changes: NodeChange<ItemNodeType>[]) => setNodes((nds) => applyNodeChanges(changes, nds)), []);

  const nodeIdByItem = useMemo(() => new Map(mapNodes.map((n) => [n.item_id, n.id])), [mapNodes]);
  const itemByNodeId = useMemo(() => new Map(mapNodes.map((n) => [n.id, n.item_id])), [mapNodes]);

  const edges: Edge[] = useMemo(
    () =>
      visibleRels.map((r) => {
        const t = relTypeByKey.get(r.relation_type);
        const color = t?.color ?? '#94A3B8';
        const suggested = r.status === 'suggested';
        return {
          id: r.id,
          source: nodeIdByItem.get(r.source_id)!,
          target: nodeIdByItem.get(r.target_id)!,
          label: showLabels ? r.label || t?.label || r.relation_type.replace(/_/g, ' ') : undefined,
          labelStyle: { fontSize: 11, fill: color },
          labelBgStyle: { fill: 'var(--surface)' },
          style: { stroke: color, strokeWidth: 1.8, strokeDasharray: suggested ? '6 4' : undefined },
          markerEnd: { type: MarkerType.ArrowClosed, color, width: 16, height: 16 },
          data: { rel: r },
        };
      }),
    [visibleRels, relTypeByKey, nodeIdByItem, showLabels],
  );

  // ---------------- Persisting positions ----------------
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
    const focusItem = filters.focus ?? (selectedId ? itemByNodeId.get(selectedId) : null) ?? null;
    const pos = layout(
      kind,
      visibleNodes.map((n) => ({ id: n.item_id, group: itemById.get(n.item_id)?.item_type ?? 'other', ...SIZES[n.size] })),
      visibleRels.map((r) => ({ source: r.source_id, target: r.target_id })),
      focusItem,
    );
    const moved = visibleNodes.map((n) => ({ id: n.id, x: pos[n.item_id]?.x ?? n.x, y: pos[n.item_id]?.y ?? n.y }));
    await persistPositions(moved);
    if (kind !== map.layout) {
      await maps.updateMap(map.id, { layout: kind });
      qc.setQueryData<KnowledgeMap | null>(['map', map.id], (old) => (old ? { ...old, layout: kind } : old));
    }
    setTimeout(() => flow.fitView({ padding: 0.2, duration: 400 }), 50);
  }

  const goToMatch = (i: number) => {
    const n = matches[i];
    if (!n) return;
    const s = SIZES[n.size];
    flow.setCenter(n.x + s.w / 2, n.y + s.h / 2, { zoom: 1.2, duration: 400 });
    setSelectedId(n.id);
  };

  // ---------------- Adding items ----------------
  async function addItems(ids: string[], near?: { x: number; y: number }) {
    const fresh = ids.filter((i) => !nodeIdByItem.has(i));
    if (!fresh.length) return toast('Those items are already on the map.');
    const maxX = mapNodes.length ? Math.max(...mapNodes.map((n) => n.x)) + 300 : 0;
    const cols = Math.ceil(Math.sqrt(fresh.length));
    const placed = fresh.map((id, i) =>
      near
        ? { id, x: near.x + 280 * Math.cos((2 * Math.PI * i) / fresh.length), y: near.y + 160 * Math.sin((2 * Math.PI * i) / fresh.length) }
        : { id, x: maxX + (i % cols) * 240, y: Math.floor(i / cols) * 100 },
    );
    if (await act(() => maps.addNodes(map.id, placed), `Added ${fresh.length} item${fresh.length === 1 ? '' : 's'}`)) {
      setTimeout(() => flow.fitView({ padding: 0.2, duration: 400 }), 300);
    }
  }

  const selectedNode = mapNodes.find((n) => n.id === selectedId) ?? null;
  const selectedItem = selectedNode ? itemById.get(selectedNode.item_id) ?? null : null;
  const activeFilterCount =
    (filters.types?.length ?? 0) + (filters.relations?.length ?? 0) + (filters.collections?.length ?? 0) + (filters.tags?.length ?? 0) + (filters.from ? 1 : 0) + (filters.to ? 1 : 0) + (filters.focus && filters.depth ? 1 : 0);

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
            className="h-8 w-40 pl-8 text-sm"
          />
          {query && <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-muted">{matches.length}</span>}
        </div>
        <select
          value={map.layout}
          onChange={(e) => applyLayout(e.target.value as MapLayout)}
          className="h-8 rounded-lg border border-line bg-surface px-2 text-sm"
          aria-label="Layout"
          title="Apply a layout"
        >
          {MAP_LAYOUTS.map((l) => (
            <option key={l.id} value={l.id}>
              {l.label}
            </option>
          ))}
        </select>
        <IconButton label="Re-apply automatic layout" onClick={() => applyLayout(map.layout)}>
          <Wand2 className="h-4 w-4" />
        </IconButton>
        <Button size="sm" variant={panel === 'filters' || activeFilterCount ? 'primary' : 'secondary'} onClick={() => setPanel((p) => (p ? null : 'filters'))}>
          <Filter className="h-4 w-4" /> Filters{activeFilterCount ? ` (${activeFilterCount})` : ''}
        </Button>
        <Button size="sm" variant="primary" onClick={() => setAdding(true)}>
          <Plus className="h-4 w-4" /> Add
        </Button>
        <IconButton label={fullscreen ? 'Exit full screen' : 'Full screen'} onClick={() => setFullscreen((f) => !f)}>
          {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </IconButton>
        <Menu
          label="Map options"
          items={[
            { label: showLabels ? 'Hide relationship labels' : 'Show relationship labels', onClick: () => saveSettings({ showLabels: !showLabels }) },
            { label: showSuggested ? 'Hide AI suggestions' : 'Show AI suggestions', onClick: () => saveSettings({ showSuggested: !showSuggested }) },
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
                if (await confirmAction({ title: 'Move this map to the trash?', message: 'Only the map is removed. The pages, articles and other items on it — and their links — stay untouched.', confirm: 'Move to trash', danger: true }))
                  if (await act(() => api.trashItem(map.id), 'Map moved to trash')) router.push('/maps');
              },
            },
          ]}
        />
      </div>

      <div className="relative flex min-h-0 flex-1">
        {panel === 'filters' && (
          <FiltersPanel
            filters={filters}
            onChange={setFilters}
            relTypes={relTypes}
            collections={collections.map((c) => ({ id: c.id, label: `${c.icon} ${c.name}` }))}
            tags={allTags.map((t) => t.name)}
            focusItem={filters.focus ? itemById.get(filters.focus) ?? null : null}
            onClose={() => setPanel(null)}
          />
        )}

        <div className="relative min-w-0 flex-1">
          {loadingNodes ? (
            <Loading />
          ) : mapNodes.length === 0 ? (
            <div className="flex h-full items-center justify-center p-6">
              <EmptyState icon={<Share2 />} title="This map is empty" action={<Button variant="primary" onClick={() => setAdding(true)}>Add items</Button>}>
                Choose notes, articles, PDFs, meetings and work entries from anywhere in BioKnowledge.
              </EmptyState>
            </div>
          ) : (
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              onNodesChange={onNodesChange}
              onNodeDragStop={(_, __, dragged) => persistPositions(dragged.map((d) => ({ id: d.id, x: d.position.x, y: d.position.y })))}
              onNodeClick={(_, n) => setSelectedId(n.id)}
              onPaneClick={() => setSelectedId(null)}
              onConnect={(c) => c.source && c.target && c.source !== c.target && setPendingLink(c)}
              onEdgeClick={(_, e) => setEditEdge((e.data as { rel: Relationship }).rel)}
              fitView
              fitViewOptions={{ padding: 0.2 }}
              minZoom={0.1}
              maxZoom={2.5}
              proOptions={{ hideAttribution: true }}
              colorMode="system"
            >
              <Background gap={24} />
              <Controls showInteractive={false} />
              {showMini && <MiniMap pannable zoomable nodeColor={(n) => (n.data as ItemNodeData).color} className="!hidden sm:!block" />}
            </ReactFlow>
          )}
          <Legend relTypes={relTypes.filter((t) => visibleRels.some((r) => r.relation_type === t.key))} />
        </div>

        {selectedNode && selectedItem && (
          <NodePanel
            node={selectedNode}
            item={selectedItem}
            onClose={() => setSelectedId(null)}
            onFocus={() => setFilters({ ...filters, focus: selectedItem.id, depth: filters.depth || 1 })}
            onExpand={async () => {
              try {
                const ids = await maps.neighbourIds(selectedItem.id);
                await addItems(ids, { x: selectedNode.x, y: selectedNode.y });
              } catch (e) {
                toast(errorMessage(e), 'error');
              }
            }}
            onRemove={async () => {
              if (await confirmAction({ title: 'Remove from this map?', message: `“${selectedItem.title}” stays in BioKnowledge with all its links — it is only taken off this map.`, confirm: 'Remove from map' })) {
                if (await act(() => maps.removeNode(selectedNode.id), 'Removed from map')) setSelectedId(null);
              }
            }}
          />
        )}
      </div>

      {adding && (
        <AddItemsDialog
          exclude={itemIds}
          onClose={() => setAdding(false)}
          onAdd={async (ids) => {
            setAdding(false);
            await addItems(ids);
          }}
        />
      )}
      {pendingLink && (
        <RelationDialog
          title="Connect these items"
          from={itemById.get(itemByNodeId.get(pendingLink.source!) ?? '')}
          to={itemById.get(itemByNodeId.get(pendingLink.target!) ?? '')}
          relTypes={relTypes}
          onClose={() => setPendingLink(null)}
          onSave={async (type, label) => {
            const s = itemByNodeId.get(pendingLink.source!);
            const t = itemByNodeId.get(pendingLink.target!);
            if (s && t && (await act(() => maps.createRelationship(s, t, type, label), 'Connected'))) setPendingLink(null);
          }}
        />
      )}
      {editEdge && (
        <RelationDialog
          title="Edit relationship"
          from={itemById.get(editEdge.source_id)}
          to={itemById.get(editEdge.target_id)}
          relTypes={relTypes}
          initialType={editEdge.relation_type}
          initialLabel={editEdge.label ?? ''}
          suggested={editEdge.status === 'suggested'}
          onClose={() => setEditEdge(null)}
          onApprove={async () => {
            if (await act(() => maps.updateRelationship(editEdge.id, { status: 'approved' }), 'Approved')) setEditEdge(null);
          }}
          onDelete={async () => {
            if (await confirmAction({ title: 'Delete this relationship?', message: 'The link is removed everywhere (it is the same link shown in “Related information”). Both items stay.', confirm: 'Delete link', danger: true }))
              if (await act(() => maps.deleteRelationship(editEdge.id), 'Link deleted')) setEditEdge(null);
          }}
          onSave={async (type, label) => {
            if (await act(() => maps.updateRelationship(editEdge.id, { relation_type: type, label: label || null }), 'Saved')) setEditEdge(null);
          }}
        />
      )}
    </div>
  );
}

function Legend({ relTypes }: { relTypes: { key: string; label: string; color: string }[] }) {
  if (!relTypes.length) return null;
  return (
    <div className="pointer-events-none absolute left-3 top-3 z-10 hidden max-w-xs flex-wrap gap-x-3 gap-y-1 rounded-lg border border-line bg-surface/90 px-3 py-2 text-[11px] text-muted sm:flex">
      {relTypes.map((t) => (
        <span key={t.key} className="inline-flex items-center gap-1">
          <span className="h-0.5 w-4" style={{ background: t.color }} /> {t.label}
        </span>
      ))}
      <span className="inline-flex items-center gap-1">
        <span className="h-0 w-4 border-t-2 border-dashed border-muted" /> AI suggestion
      </span>
    </div>
  );
}

function NodePanel({
  node,
  item,
  onClose,
  onFocus,
  onExpand,
  onRemove,
}: {
  node: MapNode;
  item: MapItem;
  onClose: () => void;
  onFocus: () => void;
  onExpand: () => void;
  onRemove: () => void;
}) {
  const act = useAction();
  const { data: preview, isPending } = useQuery({ queryKey: ['preview', item.id], queryFn: () => maps.itemPreview(item.id, item.item_type) });
  return (
    <aside className="absolute inset-y-0 right-0 z-20 flex w-80 flex-col border-l border-line bg-surface shadow-xl lg:static lg:shadow-none">
      <div className="flex items-start gap-2 border-b border-line p-3">
        <span className="text-xl">{ITEM_ICON[item.item_type]}</span>
        <div className="min-w-0 flex-1">
          <p className="font-medium leading-snug text-ink">{item.title}</p>
          <p className="text-xs text-muted">{ITEM_TYPE_LABEL[item.item_type]?.replace(/s$/, '')}</p>
        </div>
        <IconButton label="Close" onClick={onClose} className="h-7 w-7">
          <X className="h-4 w-4" />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 text-sm">
        {isPending ? <Spinner /> : preview ? <p className="whitespace-pre-line text-muted">{preview}</p> : <p className="text-muted">No preview.</p>}
        <Link href={itemHref(item.item_type, item.id)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-sm font-medium text-on-accent">
          <ExternalLink className="h-4 w-4" /> Open original
        </Link>
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">Node colour</p>
          <div className="flex flex-wrap gap-1.5">
            {MAP_NODE_COLORS.map((c) => (
              <button key={c} type="button" aria-label={`Colour ${c}`} onClick={() => act(() => maps.updateNode(node.id, { color: c }))} className={cn('h-6 w-6 rounded-full', node.color === c && 'ring-2 ring-ink ring-offset-2 ring-offset-surface')} style={{ background: c }} />
            ))}
            <button type="button" onClick={() => act(() => maps.updateNode(node.id, { color: null }))} className="rounded-full border border-line px-2 text-xs text-muted">
              Map default
            </button>
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">Node size</p>
          <div className="flex gap-1">
            {(['sm', 'md', 'lg'] as NodeSize[]).map((s) => (
              <button key={s} type="button" onClick={() => act(() => maps.updateNode(node.id, { size: s }))} className={cn('flex-1 rounded-lg border px-2 py-1 text-xs', node.size === s ? 'border-accent bg-accent-soft text-accent' : 'border-line')}>
                {{ sm: 'Small', md: 'Medium', lg: 'Large' }[s]}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1.5">
          <Button size="sm" className="w-full" onClick={onExpand}>
            <Plus className="h-4 w-4" /> Add its connected items
          </Button>
          <Button size="sm" className="w-full" onClick={onFocus}>
            <Crosshair className="h-4 w-4" /> Focus: show only nearby items
          </Button>
          <Button size="sm" variant="ghost" className="w-full text-danger" onClick={onRemove}>
            <X className="h-4 w-4" /> Remove from map
          </Button>
        </div>
        <p className="text-xs text-muted">Tip: drag from the dot on the right edge of a card to another card to connect them.</p>
      </div>
    </aside>
  );
}

function FiltersPanel({
  filters,
  onChange,
  relTypes,
  collections,
  tags,
  focusItem,
  onClose,
}: {
  filters: MapFilters;
  onChange: (f: MapFilters) => void;
  relTypes: { key: string; label: string; color: string }[];
  collections: { id: string; label: string }[];
  tags: string[];
  focusItem: MapItem | null;
  onClose: () => void;
}) {
  const toggle = (k: 'types' | 'relations' | 'collections' | 'tags', v: string) => {
    const cur = filters[k] ?? [];
    onChange({ ...filters, [k]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] });
  };
  const chip = (on: boolean) => cn('rounded-full border px-2.5 py-1 text-xs', on ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted hover:text-ink');
  return (
    <aside className="absolute inset-y-0 left-0 z-20 w-72 space-y-4 overflow-y-auto border-r border-line bg-surface p-3 text-sm shadow-xl lg:static lg:shadow-none">
      <div className="flex items-center justify-between">
        <h3 className="font-medium text-ink">Filters</h3>
        <div className="flex items-center gap-1">
          <button type="button" className="text-xs text-accent hover:underline" onClick={() => onChange({})}>
            Clear all
          </button>
          <IconButton label="Close filters" onClick={onClose} className="h-7 w-7">
            <X className="h-4 w-4" />
          </IconButton>
        </div>
      </div>
      <p className="text-xs text-muted">Nothing selected in a group means “show all”. Filters only hide items on this map.</p>
      <FilterGroup title="Information types">
        {Object.entries(ITEM_TYPE_LABEL).map(([k, label]) => (
          <button key={k} type="button" className={chip(filters.types?.includes(k) ?? false)} onClick={() => toggle('types', k)}>
            {ITEM_ICON[k]} {label}
          </button>
        ))}
      </FilterGroup>
      <FilterGroup title="Relationship types">
        {relTypes.map((t) => (
          <button key={t.key} type="button" className={chip(filters.relations?.includes(t.key) ?? false)} onClick={() => toggle('relations', t.key)}>
            <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: t.color }} />
            {t.label}
          </button>
        ))}
      </FilterGroup>
      <FilterGroup title="Collections">
        {collections.map((c) => (
          <button key={c.id} type="button" className={chip(filters.collections?.includes(c.id) ?? false)} onClick={() => toggle('collections', c.id)}>
            {c.label}
          </button>
        ))}
      </FilterGroup>
      {tags.length > 0 && (
        <FilterGroup title="Tags">
          {tags.map((t) => (
            <button key={t} type="button" className={chip(filters.tags?.includes(t) ?? false)} onClick={() => toggle('tags', t)}>
              #{t}
            </button>
          ))}
        </FilterGroup>
      )}
      <FilterGroup title="Created between">
        <div className="flex w-full items-center gap-1">
          <Input type="date" value={filters.from ?? ''} onChange={(e) => onChange({ ...filters, from: e.target.value || undefined })} className="h-8 text-xs" aria-label="From" />
          <span className="text-muted">–</span>
          <Input type="date" value={filters.to ?? ''} onChange={(e) => onChange({ ...filters, to: e.target.value || undefined })} className="h-8 text-xs" aria-label="To" />
        </div>
      </FilterGroup>
      <FilterGroup title="Connection depth">
        {focusItem ? (
          <div className="w-full space-y-2">
            <p className="text-xs text-muted">
              Around <b className="text-ink">{focusItem.title}</b>
            </p>
            <div className="flex gap-1">
              {[1, 2, 3].map((d) => (
                <button key={d} type="button" className={chip(filters.depth === d)} onClick={() => onChange({ ...filters, depth: d })}>
                  {d} link{d === 1 ? '' : 's'} away
                </button>
              ))}
            </div>
            <button type="button" className="text-xs text-accent hover:underline" onClick={() => onChange({ ...filters, focus: null, depth: 0 })}>
              Show the whole map
            </button>
          </div>
        ) : (
          <p className="text-xs text-muted">Select an item on the map and choose “Focus” to show only items within 1–3 links of it.</p>
        )}
      </FilterGroup>
    </aside>
  );
}

function FilterGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{title}</p>
      <div className="flex flex-wrap gap-1">{children}</div>
    </section>
  );
}

function AddItemsDialog({ exclude, onClose, onAdd }: { exclude: string[]; onClose: () => void; onAdd: (ids: string[]) => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <Modal
      title="Add to this map"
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
      <SourcePicker selected={selected} onChange={setSelected} exclude={exclude} />
    </Modal>
  );
}

function RelationDialog({
  title,
  from,
  to,
  relTypes,
  initialType = 'related_to',
  initialLabel = '',
  suggested,
  onClose,
  onSave,
  onDelete,
  onApprove,
}: {
  title: string;
  from?: MapItem;
  to?: MapItem;
  relTypes: { key: string; label: string; color: string }[];
  initialType?: string;
  initialLabel?: string;
  suggested?: boolean;
  onClose: () => void;
  onSave: (type: string, label: string) => void;
  onDelete?: () => void;
  onApprove?: () => void;
}) {
  const [type, setType] = useState(initialType);
  const [label, setLabel] = useState(initialLabel);
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <div className="flex w-full items-center gap-2">
          {onDelete && (
            <Button variant="ghost" className="text-danger" onClick={onDelete}>
              <Trash2 className="h-4 w-4" /> Delete link
            </Button>
          )}
          <span className="flex-1" />
          {suggested && onApprove && (
            <Button onClick={onApprove}>
              <Sparkles className="h-4 w-4" /> Approve suggestion
            </Button>
          )}
          <Button variant="primary" onClick={() => onSave(type, label.trim())}>
            Save
          </Button>
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        <p className="rounded-lg bg-surface-2 p-3">
          <b className="text-ink">{from?.title ?? '…'}</b> <span className="text-muted">→</span> <b className="text-ink">{to?.title ?? '…'}</b>
        </p>
        {suggested && (
          <p className="text-xs text-muted">
            This link was suggested by AI and is not yet approved. <PhaseBadge phase={5} />
          </p>
        )}
        <Field label="Relationship">
          <div className="flex flex-wrap gap-1.5">
            {relTypes.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setType(t.key)}
                className={cn('rounded-full border px-3 py-1.5 text-xs', type === t.key ? 'border-accent bg-accent-soft text-accent' : 'border-line text-ink hover:bg-surface-2')}
              >
                <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: t.color }} />
                {t.label}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Label (optional)" hint="Shown on the line instead of the type name.">
          <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. same capsid, n = 12" />
        </Field>
      </div>
    </Modal>
  );
}
