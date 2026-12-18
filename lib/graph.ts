/**
 * Builds what a knowledge map shows: which nodes are visible in the chosen
 * content mode, and every connection with a plain-language reason.
 * Pure function — no database or React — so it can be tested directly.
 */
import { withinDepth } from './layout';
import type { ConnectionSuggestion, ItemKeyword, MapContentMode, MapEdge, MapFilters, MapItem, MapNode, Relationship } from './types';

export interface HighlightInfo {
  source_id: string | null;
  importance: number;
  kind: string;
  page_number: number | null;
}

export interface GraphInput {
  mode: MapContentMode;
  rows: MapNode[];
  items: Map<string, MapItem>;
  highlights: Map<string, HighlightInfo>;
  itemKeywords: ItemKeyword[];
  keywords: Map<string, { name: string; color: string }>;
  rels: Relationship[];
  relTypes: Map<string, { label: string; color: string }>;
  suggestions: ConnectionSuggestion[];
  mapEdges: MapEdge[];
  filters: MapFilters;
  homes: Record<string, string[]>;
  tagMap: Record<string, string[]>;
  showSuggested: boolean;
  /** Show a keyword when at least this many visible items carry it (important ones always show). */
  keywordMin: number;
}

export type GEdgeKind = 'relation' | 'ai' | 'keyword-approved' | 'suggestion' | 'keyword' | 'cooccur' | 'source' | 'map';

export interface GNode {
  id: string; // map_nodes.id
  kind: 'item' | 'keyword' | 'custom';
  row: MapNode;
  itemId?: string;
  keywordId?: string;
  title: string;
  itemType?: string;
  color: string | null;
  importance?: number;
  degree: number;
}

export interface GEdge {
  id: string;
  source: string; // map node ids
  target: string;
  kind: GEdgeKind;
  label?: string;
  color: string;
  dashed: boolean;
  width: number;
  reason: string;
  rel?: Relationship;
  suggestion?: ConnectionSuggestion;
  mapEdge?: MapEdge;
  keywordId?: string;
  itemIds?: string[];
  /** For item → keyword lines: the keyword on that item (with its original sentence and page). */
  ik?: ItemKeyword;
  itemType?: string;
}

export interface GraphOutput {
  nodes: GNode[];
  edges: GEdge[];
  /** Keywords that should appear but have no map node yet (create them). */
  missingKeywordIds: string[];
  hiddenRows: MapNode[];
}

export const NEUTRAL = '#94A3B8';

export function buildGraph(g: GraphInput): GraphOutput {
  const f = g.filters;
  const showItems = g.mode !== 'topic';
  const showKeywords = g.mode === 'topic' || g.mode === 'combined';
  const hiddenRows = g.rows.filter((r) => r.hidden);
  const kwByItem = new Map<string, ItemKeyword[]>();
  for (const k of g.itemKeywords) if (k.show_on_map) (kwByItem.get(k.item_id) ?? kwByItem.set(k.item_id, []).get(k.item_id)!).push(k);

  // ---------- Items that pass mode + filters ----------
  const itemOk = (r: MapNode) => {
    const it = r.item_id ? g.items.get(r.item_id) : undefined;
    if (!it || it.deleted_at) return false;
    if (f.types?.length && !f.types.includes(it.item_type)) return false;
    if (f.collections?.length && !(g.homes[it.id] ?? []).some((c) => f.collections!.includes(c))) return false;
    if (f.tags?.length && !(g.tagMap[it.id] ?? []).some((t) => f.tags!.includes(t))) return false;
    if (f.keywords?.length && !(kwByItem.get(it.id) ?? []).some((k) => f.keywords!.includes(k.keyword_id))) return false;
    if (f.from && it.created_at.slice(0, 10) < f.from) return false;
    if (f.to && it.created_at.slice(0, 10) > f.to) return false;
    return true;
  };
  const candidateItems = g.rows.filter((r) => r.kind === 'item' && !r.hidden && itemOk(r));
  const modeItems = candidateItems.filter((r) => {
    const t = g.items.get(r.item_id!)!.item_type;
    if (g.mode === 'document') return t !== 'highlight';
    if (g.mode === 'knowledge') return t === 'highlight';
    return true;
  });
  const visibleItemRows = showItems ? modeItems : [];
  const rowByItem = new Map(visibleItemRows.map((r) => [r.item_id!, r]));

  // ---------- Keyword nodes ----------
  const kwRowById = new Map(g.rows.filter((r) => r.kind === 'keyword' && r.keyword_id).map((r) => [r.keyword_id!, r]));
  const kwCount = new Map<string, { n: number; important: boolean; items: string[] }>();
  // In topic view the documents are not drawn, but their keywords still count.
  const countFrom = g.mode === 'topic' ? candidateItems : modeItems;
  for (const r of countFrom)
    for (const k of kwByItem.get(r.item_id!) ?? []) {
      const e = kwCount.get(k.keyword_id) ?? { n: 0, important: false, items: [] };
      e.n++;
      e.important ||= k.important;
      e.items.push(r.item_id!);
      kwCount.set(k.keyword_id, e);
    }
  const wantedKw = new Set<string>();
  if (showKeywords) {
    for (const [id, e] of kwCount) if (e.n >= g.keywordMin || e.important) wantedKw.add(id);
    for (const r of kwRowById.values()) if (r.origin === 'manual') wantedKw.add(r.keyword_id!);
    if (f.keywords?.length) for (const id of [...wantedKw]) if (!f.keywords.includes(id)) wantedKw.delete(id);
  }
  const missingKeywordIds: string[] = [];
  const kwRows: MapNode[] = [];
  for (const id of wantedKw) {
    if (!g.keywords.has(id)) continue;
    const r = kwRowById.get(id);
    if (!r) missingKeywordIds.push(id);
    else if (!r.hidden) kwRows.push(r);
  }

  const customRows = g.rows.filter((r) => r.kind === 'custom' && !r.hidden);

  // ---------- Nodes ----------
  let nodes: GNode[] = [
    ...visibleItemRows.map((r) => {
      const it = g.items.get(r.item_id!)!;
      const hl = g.highlights.get(it.id);
      return { id: r.id, kind: 'item' as const, row: r, itemId: it.id, title: it.title, itemType: it.item_type, color: r.color, importance: hl?.importance, degree: 0 };
    }),
    ...kwRows.map((r) => {
      const k = g.keywords.get(r.keyword_id!)!;
      return { id: r.id, kind: 'keyword' as const, row: r, keywordId: r.keyword_id!, title: k.name, color: r.color ?? k.color, degree: 0 };
    }),
    ...customRows.map((r) => ({ id: r.id, kind: 'custom' as const, row: r, title: r.label || 'Untitled', color: r.color, degree: 0 })),
  ];
  const visibleIds = new Set(nodes.map((n) => n.id));
  const kwNodeById = new Map(kwRows.map((r) => [r.keyword_id!, r.id]));

  // ---------- Edges ----------
  const edges: GEdge[] = [];
  const linkedPairs = new Set<string>();
  const pair = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

  // 1. Saved relationships between items.
  for (const r of g.rels) {
    const s = rowByItem.get(r.source_id);
    const t = rowByItem.get(r.target_id);
    linkedPairs.add(pair(r.source_id, r.target_id));
    if (!s || !t) continue;
    if (f.relations?.length && !f.relations.includes(r.relation_type)) continue;
    const isAi = r.status === 'suggested';
    if (isAi && !g.showSuggested) continue;
    const type = g.relTypes.get(r.relation_type);
    const typeLabel = r.label || type?.label || r.relation_type.replace(/_/g, ' ');
    edges.push({
      id: `rel:${r.id}`,
      source: s.id,
      target: t.id,
      kind: isAi ? 'ai' : r.origin === 'keyword' ? 'keyword-approved' : 'relation',
      label: typeLabel,
      color: type?.color ?? NEUTRAL,
      dashed: isAi,
      width: 1.8,
      reason: isAi
        ? `Suggested by AI (“${typeLabel}”) — not yet approved by you.`
        : r.origin === 'keyword'
          ? `You approved this connection. ${r.reason || 'They share keywords.'}`
          : `You linked these as “${typeLabel}”.`,
      rel: r,
    });
  }

  // 2. Keyword-based suggestions between visible items (not yet linked or rejected).
  if (g.showSuggested && showItems)
    for (const s of g.suggestions) {
      const a = rowByItem.get(s.a);
      const b = rowByItem.get(s.b);
      if (!a || !b || linkedPairs.has(pair(s.a, s.b))) continue;
      edges.push({
        id: `sug:${s.a}|${s.b}`,
        source: a.id,
        target: b.id,
        kind: 'suggestion',
        label: s.keywords.length > 1 ? `${s.keywords.length} shared keywords` : s.keywords[0]?.name,
        color: NEUTRAL,
        dashed: true,
        width: 1.2,
        reason: `${s.reason}. This is only a suggestion — a shared keyword is not evidence of a relationship.`,
        suggestion: s,
      });
    }

  // 3. Item → keyword (combined view).
  if (g.mode === 'combined')
    for (const r of visibleItemRows)
      for (const k of kwByItem.get(r.item_id!) ?? []) {
        const kn = kwNodeById.get(k.keyword_id);
        if (!kn) continue;
        edges.push({
          id: `kw:${r.id}|${kn}`,
          source: r.id,
          target: kn,
          kind: 'keyword',
          color: g.keywords.get(k.keyword_id)?.color ?? NEUTRAL,
          dashed: false,
          width: k.important ? 2.2 : 1,
          reason: `“${g.keywords.get(k.keyword_id)?.name}” is ${k.important ? 'an important' : 'a'} keyword you saved on “${g.items.get(r.item_id!)?.title}”${k.page_number ? ` (page ${k.page_number})` : ''}.`,
          keywordId: k.keyword_id,
          itemIds: [r.item_id!],
          ik: k,
          itemType: g.items.get(r.item_id!)?.item_type,
        });
      }

  // 4. Keyword ↔ keyword when they appear on the same items (topic view).
  if (g.mode === 'topic') {
    const ids = [...kwNodeById.keys()];
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const a = new Set(kwCount.get(ids[i])?.items ?? []);
        const both = (kwCount.get(ids[j])?.items ?? []).filter((x) => a.has(x));
        if (!both.length) continue;
        const names = both.slice(0, 3).map((x) => `“${g.items.get(x)?.title}”`);
        edges.push({
          id: `co:${ids[i]}|${ids[j]}`,
          source: kwNodeById.get(ids[i])!,
          target: kwNodeById.get(ids[j])!,
          kind: 'cooccur',
          label: both.length > 1 ? `${both.length}` : undefined,
          color: NEUTRAL,
          dashed: false,
          width: Math.min(1 + both.length * 0.6, 4),
          reason: `Both keywords are on ${both.length} item${both.length === 1 ? '' : 's'} on this map: ${names.join(', ')}${both.length > 3 ? '…' : ''}. Appearing together is not evidence of a relationship.`,
          itemIds: both,
        });
      }
  }

  // 5. Highlight → the document it came from.
  for (const r of visibleItemRows) {
    const hl = g.highlights.get(r.item_id!);
    if (!hl?.source_id) continue;
    const src = rowByItem.get(hl.source_id);
    if (!src) continue;
    edges.push({
      id: `src:${r.id}`,
      source: src.id,
      target: r.id,
      kind: 'source',
      label: hl.page_number ? `p. ${hl.page_number}` : undefined,
      color: '#CA8A04',
      dashed: true,
      width: 1.4,
      reason: `This Knowledge Highlight was taken from “${g.items.get(hl.source_id)?.title}”${hl.page_number ? `, page ${hl.page_number}` : ''}.`,
    });
  }

  // 6. Connections drawn only on this map.
  for (const e of g.mapEdges) {
    if (!visibleIds.has(e.source_node) || !visibleIds.has(e.target_node)) continue;
    edges.push({ id: `map:${e.id}`, source: e.source_node, target: e.target_node, kind: 'map', label: e.label || undefined, color: '#64748B', dashed: false, width: 1.6, reason: `You connected these on this map${e.label ? ` (“${e.label}”)` : ''}.`, mapEdge: e });
  }

  // ---------- Focus (show only nodes near one node) ----------
  if (f.focus && f.depth) {
    const focusRow = nodes.find((n) => n.itemId === f.focus || n.id === f.focus);
    if (focusRow) {
      const keep = withinDepth(
        focusRow.id,
        f.depth,
        edges.map((e) => ({ source: e.source, target: e.target })),
      );
      nodes = nodes.filter((n) => keep.has(n.id));
    }
  }
  const finalIds = new Set(nodes.map((n) => n.id));
  const finalEdges = edges.filter((e) => finalIds.has(e.source) && finalIds.has(e.target) && e.source !== e.target);
  const deg = new Map<string, number>();
  for (const e of finalEdges) {
    deg.set(e.source, (deg.get(e.source) ?? 0) + 1);
    deg.set(e.target, (deg.get(e.target) ?? 0) + 1);
  }
  for (const n of nodes) n.degree = deg.get(n.id) ?? 0;

  return { nodes, edges: finalEdges, missingKeywordIds, hiddenRows };
}

/** Neighbours that are connected only to `nodeId` (what “collapse” hides). */
export function leafNeighbours(nodeId: string, edges: GEdge[]): string[] {
  const deg = new Map<string, number>();
  for (const e of edges) {
    deg.set(e.source, (deg.get(e.source) ?? 0) + 1);
    deg.set(e.target, (deg.get(e.target) ?? 0) + 1);
  }
  const out = new Set<string>();
  for (const e of edges) {
    const other = e.source === nodeId ? e.target : e.target === nodeId ? e.source : null;
    if (other && (deg.get(other) ?? 0) <= 1) out.add(other);
  }
  return [...out];
}
