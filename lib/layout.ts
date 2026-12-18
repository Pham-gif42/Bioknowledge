/**
 * Automatic map layouts. Pure functions, no dependencies:
 * network (force-directed), mind map (rings), tree (top-down layers),
 * workflow (left-to-right layers), cluster (grouped by type).
 */
import type { MapLayout } from './types';

export interface LNode {
  id: string;
  group: string;
  w: number;
  h: number;
}
export interface LEdge {
  source: string;
  target: string;
}
export type Positions = Record<string, { x: number; y: number }>;

export function layout(kind: MapLayout, nodes: LNode[], edges: LEdge[], center?: string | null): Positions {
  if (!nodes.length) return {};
  const ids = new Set(nodes.map((n) => n.id));
  const es = edges.filter((e) => ids.has(e.source) && ids.has(e.target) && e.source !== e.target);
  switch (kind) {
    case 'tree':
      return layered(nodes, es, 'TB');
    case 'workflow':
      return layered(nodes, es, 'LR');
    case 'mindmap':
      return rings(nodes, es, center);
    case 'cluster':
      return clusters(nodes);
    default:
      return force(nodes, es);
  }
}

function neighbours(nodes: LNode[], edges: LEdge[]) {
  const adj = new Map<string, Set<string>>(nodes.map((n) => [n.id, new Set<string>()]));
  for (const e of edges) {
    adj.get(e.source)!.add(e.target);
    adj.get(e.target)!.add(e.source);
  }
  return adj;
}

/** Layers follow link direction (source above / left of target). */
function layered(nodes: LNode[], edges: LEdge[], dir: 'TB' | 'LR'): Positions {
  const incoming = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  const out = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  for (const e of edges) {
    incoming.set(e.target, (incoming.get(e.target) ?? 0) + 1);
    out.get(e.source)!.push(e.target);
  }
  const level = new Map<string, number>();
  const queue: string[] = nodes.filter((n) => !incoming.get(n.id)).map((n) => n.id);
  if (!queue.length) queue.push(nodes[0].id);
  for (const id of queue) level.set(id, 0);
  // Breadth-first; any node not reached (cycles) starts a new root.
  for (let guard = 0; guard < nodes.length + 1; guard++) {
    while (queue.length) {
      const id = queue.shift()!;
      for (const t of out.get(id) ?? []) {
        if (!level.has(t)) {
          level.set(t, level.get(id)! + 1);
          queue.push(t);
        }
      }
    }
    const missing = nodes.find((n) => !level.has(n.id));
    if (!missing) break;
    level.set(missing.id, 0);
    queue.push(missing.id);
  }
  const layers: string[][] = [];
  for (const n of nodes) (layers[level.get(n.id)!] ??= []).push(n.id);
  // One pass of barycentre ordering keeps lines from crossing too much.
  const order = new Map<string, number>();
  layers.forEach((layer, li) => {
    if (li > 0) {
      const parentsOf = (id: string) => edges.filter((e) => e.target === id).map((e) => order.get(e.source)).filter((v): v is number => v !== undefined);
      layer.sort((a, b) => avg(parentsOf(a)) - avg(parentsOf(b)));
    }
    layer.forEach((id, i) => order.set(id, i));
  });
  const size = new Map(nodes.map((n) => [n.id, n]));
  const pos: Positions = {};
  const gapMain = dir === 'TB' ? 130 : 300;
  const gapCross = dir === 'TB' ? 260 : 110;
  layers.forEach((layer, li) => {
    const span = (layer.length - 1) * gapCross;
    layer.forEach((id, i) => {
      const cross = i * gapCross - span / 2;
      const n = size.get(id)!;
      pos[id] = dir === 'TB' ? { x: cross - n.w / 2, y: li * gapMain } : { x: li * gapMain, y: cross - n.h / 2 };
    });
  });
  return pos;
}

function avg(v: number[]) {
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : Number.MAX_SAFE_INTEGER / 2;
}

/** Concentric rings around the chosen (or most connected) item. */
function rings(nodes: LNode[], edges: LEdge[], center?: string | null): Positions {
  const adj = neighbours(nodes, edges);
  const root = center && adj.has(center) ? center : [...adj.entries()].sort((a, b) => b[1].size - a[1].size)[0][0];
  const ring = new Map<string, number>([[root, 0]]);
  const parent = new Map<string, string>();
  const queue = [root];
  while (queue.length) {
    const id = queue.shift()!;
    for (const n of adj.get(id)!) {
      if (!ring.has(n)) {
        ring.set(n, ring.get(id)! + 1);
        parent.set(n, id);
        queue.push(n);
      }
    }
  }
  const maxRing = Math.max(0, ...ring.values());
  for (const n of nodes) if (!ring.has(n.id)) ring.set(n.id, maxRing + 1); // unconnected items on the outside
  const byRing: string[][] = [];
  for (const [id, r] of ring) (byRing[r] ??= []).push(id);
  const angle = new Map<string, number>([[root, 0]]);
  const pos: Positions = {};
  const size = new Map(nodes.map((n) => [n.id, n]));
  byRing.forEach((ids, r) => {
    if (r === 0) {
      const n = size.get(root)!;
      pos[root] = { x: -n.w / 2, y: -n.h / 2 };
      return;
    }
    ids.sort((a, b) => (angle.get(parent.get(a) ?? '') ?? 0) - (angle.get(parent.get(b) ?? '') ?? 0));
    const radius = Math.max(r * 260, (ids.length * 220) / (2 * Math.PI));
    ids.forEach((id, i) => {
      const a = (2 * Math.PI * i) / ids.length - Math.PI / 2;
      angle.set(id, a);
      const n = size.get(id)!;
      pos[id] = { x: Math.cos(a) * radius - n.w / 2, y: Math.sin(a) * radius - n.h / 2 };
    });
  });
  return pos;
}

/** One block per type of information. */
function clusters(nodes: LNode[]): Positions {
  const groups = new Map<string, LNode[]>();
  for (const n of nodes) (groups.get(n.group) ?? groups.set(n.group, []).get(n.group)!).push(n);
  const pos: Positions = {};
  let offsetX = 0;
  for (const [, list] of groups) {
    const cols = Math.max(1, Math.ceil(Math.sqrt(list.length)));
    list.forEach((n, i) => {
      pos[n.id] = { x: offsetX + (i % cols) * 240, y: Math.floor(i / cols) * 100 + 60 };
    });
    offsetX += cols * 240 + 140;
  }
  return pos;
}

/** Fruchterman–Reingold style force layout, deterministic start. */
function force(nodes: LNode[], edges: LEdge[]): Positions {
  const n = nodes.length;
  const k = 220;
  const p = nodes.map((nd, i) => {
    const a = (2 * Math.PI * i) / n;
    const r = 60 * Math.sqrt(n);
    return { id: nd.id, x: Math.cos(a) * r, y: Math.sin(a) * r, dx: 0, dy: 0 };
  });
  const index = new Map(p.map((v, i) => [v.id, i]));
  let temp = 80 * Math.sqrt(n);
  const iterations = n > 150 ? 120 : 260;
  for (let it = 0; it < iterations; it++) {
    for (const v of p) {
      v.dx = 0;
      v.dy = 0;
    }
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const a = p[i];
        const b = p[j];
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        let d = Math.hypot(dx, dy);
        if (d < 0.01) {
          dx = 0.1 * (i - j);
          dy = 0.1;
          d = Math.hypot(dx, dy);
        }
        const f = (k * k) / d;
        a.dx += (dx / d) * f;
        a.dy += (dy / d) * f;
        b.dx -= (dx / d) * f;
        b.dy -= (dy / d) * f;
      }
    for (const e of edges) {
      const a = p[index.get(e.source)!];
      const b = p[index.get(e.target)!];
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const d = Math.max(Math.hypot(dx, dy), 0.01);
      const f = (d * d) / k;
      a.dx -= (dx / d) * f;
      a.dy -= (dy / d) * f;
      b.dx += (dx / d) * f;
      b.dy += (dy / d) * f;
    }
    for (const v of p) {
      // gentle pull to the centre keeps disconnected items close
      v.dx -= v.x * 0.02;
      v.dy -= v.y * 0.02;
      const d = Math.max(Math.hypot(v.dx, v.dy), 0.01);
      v.x += (v.dx / d) * Math.min(d, temp);
      v.y += (v.dy / d) * Math.min(d, temp);
    }
    temp *= 0.97;
  }
  const size = new Map(nodes.map((nd) => [nd.id, nd]));
  return Object.fromEntries(p.map((v) => [v.id, { x: Math.round(v.x - size.get(v.id)!.w / 2), y: Math.round(v.y - size.get(v.id)!.h / 2) }]));
}

/** Nodes within `depth` links of `focus`. */
export function withinDepth(focus: string, depth: number, edges: LEdge[]): Set<string> {
  const seen = new Set([focus]);
  let frontier = [focus];
  for (let d = 0; d < depth; d++) {
    const next: string[] = [];
    for (const id of frontier)
      for (const e of edges) {
        const other = e.source === id ? e.target : e.target === id ? e.source : null;
        if (other && !seen.has(other)) {
          seen.add(other);
          next.push(other);
        }
      }
    frontier = next;
  }
  return seen;
}

/**
 * Push apart boxes that overlap (keeps `fixed` nodes where they are).
 * Positions are top-left corners. Runs a few passes of pairwise separation.
 */
export function resolveOverlaps(nodes: LNode[], pos: Positions, fixed: Set<string> = new Set(), gap = 28, passes = 80): Positions {
  const out: Positions = {};
  for (const n of nodes) if (pos[n.id]) out[n.id] = { ...pos[n.id] };
  const list = nodes.filter((n) => out[n.id]);
  for (let pass = 0; pass < passes; pass++) {
    let moved = false;
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        const pa = out[a.id];
        const pb = out[b.id];
        const ax = pa.x + a.w / 2;
        const ay = pa.y + a.h / 2;
        const bx = pb.x + b.w / 2;
        const by = pb.y + b.h / 2;
        const ox = (a.w + b.w) / 2 + gap - Math.abs(ax - bx);
        const oy = (a.h + b.h) / 2 + gap - Math.abs(ay - by);
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        const fa = fixed.has(a.id);
        const fb = fixed.has(b.id);
        if (fa && fb) continue;
        // Separate along the axis that needs the smaller push.
        const alongX = ox < oy;
        const amount = alongX ? ox : oy;
        let dir = alongX ? Math.sign(bx - ax) : Math.sign(by - ay);
        if (dir === 0) dir = (i + j) % 2 ? 1 : -1;
        const shareA = fa ? 0 : fb ? 1 : 0.5;
        const shareB = fb ? 0 : fa ? 1 : 0.5;
        if (alongX) {
          pa.x -= dir * amount * shareA;
          pb.x += dir * amount * shareB;
        } else {
          pa.y -= dir * amount * shareA;
          pb.y += dir * amount * shareB;
        }
      }
    if (!moved) break;
  }
  for (const k of Object.keys(out)) out[k] = { x: Math.round(out[k].x), y: Math.round(out[k].y) };
  return out;
}

/** Layout + keep pinned nodes in place + remove overlaps. */
export function arrange(kind: MapLayout, nodes: LNode[], edges: LEdge[], opts: { center?: string | null; pinned?: Positions } = {}): Positions {
  const base = layout(kind, nodes, edges, opts.center);
  const pinned = opts.pinned ?? {};
  // Shift the fresh layout so it sits next to the pinned nodes rather than on top of them.
  const pinnedIds = new Set(Object.keys(pinned));
  for (const id of pinnedIds) if (base[id]) base[id] = { ...pinned[id] };
  return resolveOverlaps(nodes, base, pinnedIds);
}
