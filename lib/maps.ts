'use client';

/** Phase 4 data layer: relationship types, relationships, maps and map nodes. */
import { sb } from './supabase/client';
import type { ItemType, KnowledgeMap, MapItem, MapLayout, MapNode, MapSettings, NodeSize, Relationship, RelationshipType } from './types';

type Result<T> = { data: T | null; error: { message: string } | null };
function must<T>(r: Result<T>): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

// ---------------------------------------------------------------------
// Relationship types
// ---------------------------------------------------------------------
export async function listRelationshipTypes(): Promise<RelationshipType[]> {
  must(await sb().rpc('ensure_relationship_types'));
  return must(await sb().from('relationship_types').select('*').order('sort_order'));
}

export function slugKey(label: string) {
  return (
    label
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 60) || `type_${Date.now()}`
  );
}

export async function addRelationshipType(label: string, color: string, order: number) {
  const r = await sb().from('relationship_types').insert({ key: slugKey(label), label: label.trim(), color, sort_order: order });
  if (r.error) throw new Error(/duplicate key/i.test(r.error.message) ? 'A type with that name already exists.' : r.error.message);
}

export async function updateRelationshipType(id: string, patch: Partial<Pick<RelationshipType, 'label' | 'color' | 'sort_order'>>) {
  must(await sb().from('relationship_types').update(patch).eq('id', id));
}

export async function deleteRelationshipType(key: string) {
  must(await sb().rpc('delete_relationship_type', { p_key: key }));
}

// ---------------------------------------------------------------------
// Relationships
// ---------------------------------------------------------------------
/** All relationships where both ends are in the given set. */
export async function relationshipsAmong(ids: string[]): Promise<Relationship[]> {
  if (!ids.length) return [];
  const rows: Relationship[] = [];
  for (let i = 0; i < ids.length; i += 150) {
    const chunk = ids.slice(i, i + 150);
    rows.push(...must<Relationship[]>(await sb().from('relationships').select('*').in('source_id', chunk)));
  }
  const set = new Set(ids);
  return rows.filter((r) => set.has(r.target_id));
}

/** Items directly linked to one item (either direction). */
export async function neighbourIds(itemId: string): Promise<string[]> {
  const [a, b] = await Promise.all([
    sb().from('relationships').select('target_id').eq('source_id', itemId),
    sb().from('relationships').select('source_id').eq('target_id', itemId),
  ]);
  return [
    ...must<{ target_id: string }[]>(a).map((r) => r.target_id),
    ...must<{ source_id: string }[]>(b).map((r) => r.source_id),
  ];
}

export async function createRelationship(source: string, target: string, type: string, label: string | null) {
  if (source === target) throw new Error('An item cannot be linked to itself.');
  const r = await sb().from('relationships').insert({ source_id: source, target_id: target, relation_type: type, label: label || null });
  if (r.error) throw new Error(/duplicate key/i.test(r.error.message) ? 'These two items already have that relationship.' : r.error.message);
}

export async function updateRelationship(id: string, patch: Partial<Pick<Relationship, 'relation_type' | 'label' | 'status'>>) {
  const r = await sb().from('relationships').update(patch).eq('id', id);
  if (r.error) throw new Error(/duplicate key/i.test(r.error.message) ? 'These two items already have that relationship.' : r.error.message);
}

export async function deleteRelationship(id: string) {
  must(await sb().from('relationships').delete().eq('id', id));
}

// ---------------------------------------------------------------------
// Maps
// ---------------------------------------------------------------------
export async function listMaps(): Promise<KnowledgeMap[]> {
  return must(await sb().from('v_maps').select('*').is('deleted_at', null).is('archived_at', null).order('updated_at', { ascending: false }));
}

export async function getMap(id: string): Promise<KnowledgeMap | null> {
  return must(await sb().from('v_maps').select('*').eq('id', id).maybeSingle());
}

export async function createMap(v: { title: string; description: string; icon: string; color: string; layout: MapLayout }) {
  const id = crypto.randomUUID();
  must(await sb().from('knowledge_items').insert({ id, item_type: 'map', title: v.title.trim() || 'Untitled map' }));
  const r = await sb().from('knowledge_maps').insert({ id, description: v.description, icon: v.icon || '🕸️', color: v.color, layout: v.layout });
  if (r.error) {
    await sb().from('knowledge_items').delete().eq('id', id);
    throw new Error(r.error.message);
  }
  return id;
}

export async function updateMap(id: string, patch: Partial<{ description: string; icon: string; color: string; layout: MapLayout; settings: MapSettings }>) {
  must(await sb().from('knowledge_maps').update(patch).eq('id', id));
}

export async function listNodes(mapId: string): Promise<MapNode[]> {
  return must(await sb().from('map_nodes').select('*').eq('map_id', mapId));
}

/** Add items to a map (already-present items are skipped). */
export async function addNodes(mapId: string, items: { id: string; x: number; y: number }[]) {
  if (!items.length) return;
  const r = await sb()
    .from('map_nodes')
    .upsert(
      items.map((i) => ({ map_id: mapId, item_id: i.id, x: i.x, y: i.y })),
      { onConflict: 'map_id,item_id', ignoreDuplicates: true },
    );
  if (r.error) throw new Error(r.error.message);
}

export async function saveNodePositions(nodes: { id: string; x: number; y: number }[]) {
  await Promise.all(
    nodes.map(async (n) => {
      must(await sb().from('map_nodes').update({ x: Math.round(n.x), y: Math.round(n.y) }).eq('id', n.id));
    }),
  );
}

export async function updateNode(id: string, patch: Partial<{ color: string | null; size: NodeSize }>) {
  must(await sb().from('map_nodes').update(patch).eq('id', id));
}

/** Removes the item from this map only — the original is never touched. */
export async function removeNode(id: string) {
  must(await sb().from('map_nodes').delete().eq('id', id));
}

export async function itemsByIds(ids: string[]): Promise<MapItem[]> {
  if (!ids.length) return [];
  const rows: MapItem[] = [];
  for (let i = 0; i < ids.length; i += 150) {
    rows.push(
      ...must<MapItem[]>(
        await sb().from('knowledge_items').select('id, item_type, title, created_at, updated_at, deleted_at').in('id', ids.slice(i, i + 150)),
      ),
    );
  }
  return rows;
}

// ---------------------------------------------------------------------
// Source selection
// ---------------------------------------------------------------------
/** All items in a collection (optionally one tab), any type. */
export async function collectionItemIds(collectionId: string, tabId?: string | null): Promise<string[]> {
  let q = sb().from('collection_memberships').select('item_id').eq('collection_id', collectionId);
  if (tabId) q = q.eq('tab_id', tabId);
  return must<{ item_id: string }[]>(await q).map((r) => r.item_id);
}

export async function tagItemIds(tagId: string): Promise<string[]> {
  return must<{ item_id: string }[]>(await sb().from('item_tags').select('item_id').eq('tag_id', tagId)).map((r) => r.item_id);
}

export async function searchAnyItems(q: string, types: ItemType[]): Promise<MapItem[]> {
  let query = sb().from('knowledge_items').select('id, item_type, title, created_at, updated_at, deleted_at').is('deleted_at', null).in('item_type', types);
  if (q.trim()) query = query.ilike('title', `%${q.trim().replace(/[%_\\]/g, '\\$&')}%`);
  return must(await query.order('updated_at', { ascending: false }).limit(60));
}

/** A short preview of any item for the map's side panel. */
export async function itemPreview(id: string, type: ItemType): Promise<string> {
  const pick = async (view: string, cols: string) => {
    const r = must<Record<string, unknown> | null>(await sb().from(view).select(cols).eq('id', id).maybeSingle());
    return r ?? {};
  };
  switch (type) {
    case 'page': {
      const p = await pick('v_pages', 'description');
      const b = must<{ plain_text: string }[]>(await sb().from('content_blocks').select('plain_text').eq('page_id', id).limit(1));
      return [p.description, b[0]?.plain_text].filter(Boolean).join('\n\n').slice(0, 600);
    }
    case 'article': {
      const a = await pick('v_articles', 'authors, journal, published_date, abstract');
      return [((a.authors as string[]) ?? []).slice(0, 4).join(', '), [a.journal, a.published_date].filter(Boolean).join(' · '), a.abstract].filter(Boolean).join('\n\n').slice(0, 600);
    }
    case 'work_entry': {
      const w = await pick('v_work_entries', 'entry_date, objective, findings, next_steps');
      return [w.entry_date, w.objective, w.findings && `Findings: ${w.findings}`, w.next_steps && `Next: ${w.next_steps}`].filter(Boolean).join('\n').slice(0, 600);
    }
    case 'meeting': {
      const m = await pick('v_meetings', 'meeting_date, participants, key_takeaways');
      return [m.meeting_date, ((m.participants as string[]) ?? []).join(', '), m.key_takeaways].filter(Boolean).join('\n').slice(0, 600);
    }
    case 'file': {
      const f = await pick('v_files', 'file_name, page_count, text_status');
      return [f.file_name, f.page_count ? `${f.page_count} pages` : ''].filter(Boolean).join(' · ');
    }
    case 'capture': {
      const c = await pick('v_captures', 'original_text');
      return String(c.original_text ?? '').slice(0, 600);
    }
    case 'map': {
      const m = await pick('v_maps', 'description, node_count');
      return [m.description, `${m.node_count} items`].filter(Boolean).join('\n');
    }
    default:
      return '';
  }
}
