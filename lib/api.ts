'use client';

/**
 * All reads and writes to Supabase live here, so components never talk to
 * the database directly. Every call runs under row-level security.
 */
import { sb } from './supabase/client';
import { reindexSoon } from './knowledge';
import type {
  Collection,
  CollectionTab,
  ItemSummary,
  ContentBlock,
  DashboardPrefs,
  Folder,
  Membership,
  PageRow,
  PageTab,
  Placement,
  SearchHit,
  Sensitivity,
  Tag,
  TabKind,
  UserSettings,
  ViewMode,
} from './types';

type Result<T> = { data: T | null; error: { message: string } | null };

function must<T>(r: Result<T>): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

const now = () => new Date().toISOString();

// ---------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------
export async function currentUser() {
  const { data } = await sb().auth.getUser();
  return data.user;
}

export async function bootstrap() {
  must(await sb().rpc('bootstrap_workspace'));
  return true;
}

// ---------------------------------------------------------------------
// Collections
// ---------------------------------------------------------------------
export async function listCollections(): Promise<Collection[]> {
  return must(await sb().from('collections').select('*').is('deleted_at', null).order('sort_order'));
}

export async function getCollection(id: string): Promise<Collection | null> {
  return must(await sb().from('collections').select('*').eq('id', id).maybeSingle());
}

export async function createCollection(v: { name: string; icon: string; color: string; description: string }) {
  return must<string>(
    await sb().rpc('create_collection', {
      p_name: v.name,
      p_icon: v.icon,
      p_color: v.color,
      p_description: v.description,
    }),
  );
}

export async function updateCollection(id: string, patch: Partial<Collection>) {
  must(await sb().from('collections').update(patch).eq('id', id));
}

export async function duplicateCollection(id: string) {
  return must<string>(await sb().rpc('duplicate_collection', { p_id: id }));
}

export const archiveCollection = (id: string, archived: boolean) =>
  updateCollection(id, { archived_at: archived ? now() : null });
export const trashCollection = (id: string) => updateCollection(id, { deleted_at: now() });
export const restoreCollection = (id: string) => updateCollection(id, { deleted_at: null });

export async function purgeCollection(id: string) {
  must(await sb().rpc('purge_collection', { p_id: id }));
}

export interface CollectionStat {
  pages: number;
  articles: number;
  files: number;
  updated: string | null;
}

/** Item counts and last activity per collection. */
export async function collectionStats(): Promise<Record<string, CollectionStat>> {
  const rows = must<
    { collection_id: string; knowledge_items: { item_type: string; updated_at: string; deleted_at: string | null; archived_at: string | null } | null }[]
  >(await sb().from('collection_memberships').select('collection_id, knowledge_items(item_type, updated_at, deleted_at, archived_at)'));
  const out: Record<string, CollectionStat> = {};
  for (const r of rows) {
    const k = r.knowledge_items;
    if (!k || k.deleted_at || k.archived_at) continue;
    const s = (out[r.collection_id] ??= { pages: 0, articles: 0, files: 0, updated: null });
    if (k.item_type === 'page') s.pages += 1;
    else if (k.item_type === 'article') s.articles += 1;
    else if (k.item_type === 'file') s.files += 1;
    if (!s.updated || k.updated_at > s.updated) s.updated = k.updated_at;
  }
  return out;
}

// ---------------------------------------------------------------------
// Ordering helper: rewrite sort_order after moving one row up or down
// ---------------------------------------------------------------------
type Orderable = 'collections' | 'collection_tabs' | 'page_tabs' | 'folders' | 'collection_memberships' | 'activity_types';

export async function moveInList(table: Orderable, ids: string[], index: number, dir: -1 | 1) {
  const target = index + dir;
  if (target < 0 || target >= ids.length) return;
  const next = [...ids];
  [next[index], next[target]] = [next[target], next[index]];
  await Promise.all(
    next.map(async (id, i) => {
      must(await sb().from(table).update({ sort_order: i }).eq('id', id));
    }),
  );
}

// ---------------------------------------------------------------------
// Collection tabs
// ---------------------------------------------------------------------
export async function listTabs(collectionId: string): Promise<CollectionTab[]> {
  return must(await sb().from('collection_tabs').select('*').eq('collection_id', collectionId).order('sort_order'));
}

export async function addTab(collectionId: string, name: string, kind: TabKind = 'custom', afterOrder?: number) {
  const tabs = await listTabs(collectionId);
  const order = afterOrder ?? (tabs.length ? Math.max(...tabs.map((t) => t.sort_order)) + 1 : 0);
  const row = must<CollectionTab>(
    await sb()
      .from('collection_tabs')
      .insert({ collection_id: collectionId, name, kind, sort_order: order })
      .select('*')
      .single(),
  );
  return row;
}

export async function updateTab(id: string, patch: Partial<Pick<CollectionTab, 'name' | 'is_hidden' | 'view_mode' | 'icon'>>) {
  must(await sb().from('collection_tabs').update(patch).eq('id', id));
}

export async function duplicateTab(tab: CollectionTab) {
  return addTab(tab.collection_id, `${tab.name} (copy)`, tab.kind === 'overview' ? 'custom' : tab.kind, tab.sort_order + 0.5);
}

export async function deleteTab(id: string) {
  must(await sb().rpc('delete_collection_tab', { p_tab: id }));
}

// ---------------------------------------------------------------------
// Folders
// ---------------------------------------------------------------------
export async function listFolders(collectionId: string): Promise<Folder[]> {
  return must(await sb().from('folders').select('*').eq('collection_id', collectionId).order('sort_order'));
}

export async function createFolder(collectionId: string, tabId: string | null, parentId: string | null, name: string) {
  return must<Folder>(
    await sb()
      .from('folders')
      .insert({ collection_id: collectionId, tab_id: tabId, parent_id: parentId, name, sort_order: Date.now() / 1e9 })
      .select('*')
      .single(),
  );
}

export async function renameFolder(id: string, name: string) {
  must(await sb().from('folders').update({ name }).eq('id', id));
}

/** Deleting a folder never deletes pages: they (and sub-folders) move up to the tab root. */
export async function deleteFolder(id: string) {
  must(await sb().from('folders').delete().eq('id', id));
}

// ---------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------
export async function listPlacements(collectionId: string): Promise<Placement[]> {
  return must(
    await sb()
      .from('v_placements')
      .select('*')
      .eq('collection_id', collectionId)
      .is('deleted_at', null)
      .is('archived_at', null)
      .order('placement_order'),
  );
}

export async function getPage(id: string): Promise<PageRow | null> {
  return must(await sb().from('v_pages').select('*').eq('id', id).maybeSingle());
}

export async function listChildPages(parentId: string): Promise<PageRow[]> {
  return must(
    await sb()
      .from('v_pages')
      .select('*')
      .eq('parent_page_id', parentId)
      .is('deleted_at', null)
      .is('archived_at', null)
      .order('sort_order'),
  );
}

export async function listPages(opts: { order: 'last_opened_at' | 'updated_at'; favorites?: boolean; limit?: number }) {
  let q = sb().from('v_pages').select('*').is('deleted_at', null).is('archived_at', null);
  if (opts.favorites) q = q.eq('is_favorite', true);
  if (opts.order === 'last_opened_at') q = q.not('last_opened_at', 'is', null);
  return must<PageRow[]>(await q.order(opts.order, { ascending: false }).limit(opts.limit ?? 8));
}

export async function createPage(v: {
  title?: string;
  collectionId?: string | null;
  tabId?: string | null;
  folderId?: string | null;
  parentPageId?: string | null;
  content?: unknown;
  plain?: string;
}) {
  return must<string>(
    await sb().rpc('create_page', {
      p_title: v.title ?? 'Untitled',
      p_collection: v.parentPageId ? null : (v.collectionId ?? null),
      p_tab: v.tabId ?? null,
      p_folder: v.folderId ?? null,
      p_parent: v.parentPageId ?? null,
      p_content: v.content ?? null,
      p_plain: v.plain ?? '',
    }),
  );
}

/** Fields stored on the shared knowledge item. */
export async function updateItem(
  id: string,
  patch: Partial<{
    title: string;
    is_favorite: boolean;
    sensitivity: Sensitivity;
    archived_at: string | null;
    deleted_at: string | null;
    last_opened_at: string;
  }>,
) {
  must(await sb().from('knowledge_items').update(patch).eq('id', id));
}

/** Fields stored on the page itself. */
export async function updatePage(id: string, patch: Partial<Pick<PageRow, 'description' | 'icon' | 'cover_url' | 'parent_page_id'>>) {
  must(await sb().from('pages').update(patch).eq('id', id));
}

export const markOpened = (id: string) => updateItem(id, { last_opened_at: now() });
export const archivePage = (id: string, archived: boolean) => updateItem(id, { archived_at: archived ? now() : null });

export async function trashPage(id: string) {
  must(await sb().rpc('trash_page', { p_id: id }));
}
export async function restorePage(id: string) {
  must(await sb().rpc('restore_page', { p_id: id }));
}
export async function purgePage(id: string) {
  must(await sb().rpc('purge_page', { p_id: id }));
}

// ---------------------------------------------------------------------
// Page tabs and content
// ---------------------------------------------------------------------
export async function listPageTabs(pageId: string): Promise<PageTab[]> {
  return must(await sb().from('page_tabs').select('*').eq('page_id', pageId).order('sort_order'));
}

export async function addPageTab(pageId: string, name: string, order: number) {
  return must<PageTab>(
    await sb().from('page_tabs').insert({ page_id: pageId, name, sort_order: order }).select('*').single(),
  );
}

export async function renamePageTab(id: string, name: string) {
  must(await sb().from('page_tabs').update({ name }).eq('id', id));
}

export async function deletePageTab(id: string) {
  must(await sb().from('page_tabs').delete().eq('id', id));
}

export async function getBlock(pageTabId: string): Promise<ContentBlock | null> {
  const rows = must<ContentBlock[]>(
    await sb().from('content_blocks').select('*').eq('page_tab_id', pageTabId).order('sort_order').limit(1),
  );
  return rows[0] ?? null;
}

/** Insert or update the rich-text block for a page tab. Returns the block id. */
export async function saveBlock(v: { id: string | null; pageId: string; tabId: string; content: unknown; plain: string }) {
  reindexSoon(v.pageId, 'page', 8000);
  if (v.id) {
    must(await sb().from('content_blocks').update({ content: v.content, plain_text: v.plain }).eq('id', v.id));
    return v.id;
  }
  const row = must<{ id: string }>(
    await sb()
      .from('content_blocks')
      .insert({ page_id: v.pageId, page_tab_id: v.tabId, content: v.content, plain_text: v.plain })
      .select('id')
      .single(),
  );
  return row.id;
}

// ---------------------------------------------------------------------
// Memberships (where an item appears)
// ---------------------------------------------------------------------
export async function listMemberships(itemId: string): Promise<Membership[]> {
  return must(
    await sb()
      .from('collection_memberships')
      .select('id, item_id, collection_id, tab_id, folder_id, collections(id, name, icon, color, deleted_at)')
      .eq('item_id', itemId),
  );
}

export async function placeItem(itemId: string, collectionId: string, tabId?: string | null, folderId?: string | null) {
  return must<string>(
    await sb().rpc('place_item', { p_item: itemId, p_collection: collectionId, p_tab: tabId ?? null, p_folder: folderId ?? null }),
  );
}

export async function movePlacement(placementId: string, collectionId: string, tabId?: string | null, folderId?: string | null) {
  must(
    await sb().rpc('move_placement', {
      p_placement: placementId,
      p_collection: collectionId,
      p_tab: tabId ?? null,
      p_folder: folderId ?? null,
    }),
  );
}

export async function removeMembership(id: string) {
  must(await sb().from('collection_memberships').delete().eq('id', id));
}

// ---------------------------------------------------------------------
// Tags
// ---------------------------------------------------------------------
export async function listTags(): Promise<Tag[]> {
  return must(await sb().from('tags').select('id, name, color').order('name'));
}

export async function listItemTags(itemId: string): Promise<Tag[]> {
  const rows = must<{ tags: Tag | null }[]>(
    await sb().from('item_tags').select('tags(id, name, color)').eq('item_id', itemId),
  );
  return rows.map((r) => r.tags).filter((t): t is Tag => Boolean(t));
}

export async function addTagToItem(itemId: string, name: string) {
  const clean = name.trim().slice(0, 80);
  if (!clean) return;
  const all = await listTags();
  let tag = all.find((t) => t.name.toLowerCase() === clean.toLowerCase());
  if (!tag) tag = must<Tag>(await sb().from('tags').insert({ name: clean }).select('id, name, color').single());
  const r = await sb().from('item_tags').insert({ item_id: itemId, tag_id: tag.id });
  if (r.error && !/duplicate key/i.test(r.error.message)) throw new Error(r.error.message);
}

export async function removeTagFromItem(itemId: string, tagId: string) {
  must(await sb().from('item_tags').delete().eq('item_id', itemId).eq('tag_id', tagId));
}

// ---------------------------------------------------------------------
// Trash and archive
// ---------------------------------------------------------------------
const ITEM_FIELDS = 'id, item_type, title, deleted_at, archived_at, updated_at';

export async function listTrash() {
  const [collections, pages, items] = await Promise.all([
    sb().from('collections').select('*').not('deleted_at', 'is', null).order('deleted_at', { ascending: false }),
    sb().from('v_pages').select('*').not('deleted_at', 'is', null).order('deleted_at', { ascending: false }),
    sb().from('knowledge_items').select(ITEM_FIELDS).neq('item_type', 'page').not('deleted_at', 'is', null).order('deleted_at', { ascending: false }),
  ]);
  return { collections: must<Collection[]>(collections), pages: must<PageRow[]>(pages), items: must<ItemSummary[]>(items) };
}

export async function listArchive() {
  const [collections, pages, items] = await Promise.all([
    sb().from('collections').select('*').is('deleted_at', null).not('archived_at', 'is', null).order('archived_at', { ascending: false }),
    sb().from('v_pages').select('*').is('deleted_at', null).not('archived_at', 'is', null).order('archived_at', { ascending: false }),
    sb().from('knowledge_items').select(ITEM_FIELDS).neq('item_type', 'page').is('deleted_at', null).not('archived_at', 'is', null),
  ]);
  return { collections: must<Collection[]>(collections), pages: must<PageRow[]>(pages), items: must<ItemSummary[]>(items) };
}

/** Trash / restore / permanently delete any non-page item (articles, files, captures). */
export const trashItem = (id: string) => updateItem(id, { deleted_at: now() });
export const restoreItem = (id: string) => updateItem(id, { deleted_at: null });
export const archiveItem = (id: string, archived: boolean) => updateItem(id, { archived_at: archived ? now() : null });

export async function purgeItem(item: Pick<ItemSummary, 'id' | 'item_type'>) {
  if (item.item_type === 'file') {
    const row = must<{ storage_path: string } | null>(await sb().from('files').select('storage_path').eq('id', item.id).maybeSingle());
    if (row?.storage_path) {
      const r = await sb().storage.from('files').remove([row.storage_path]);
      if (r.error) throw new Error(`Could not delete the stored file: ${r.error.message}`);
    }
  }
  must(await sb().from('knowledge_items').delete().eq('id', item.id));
}

// ---------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------
export async function search(q: string): Promise<SearchHit[]> {
  if (!q.trim()) return [];
  return must(await sb().rpc('search_all', { p_q: q, p_limit: 60 }));
}

// ---------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------
export async function getSettings(): Promise<UserSettings | null> {
  return must(await sb().from('user_settings').select('*').maybeSingle());
}

export async function saveSettings(patch: Partial<Omit<UserSettings, 'user_id' | 'dashboard'>> & { dashboard?: DashboardPrefs }) {
  const user = await currentUser();
  if (!user) throw new Error('Not signed in');
  must(await sb().from('user_settings').upsert({ user_id: user.id, ...patch }));
}

export const setDefaultView = (collectionId: string, view: ViewMode) => updateCollection(collectionId, { default_view: view });

// ---------------------------------------------------------------------
// Backup
// ---------------------------------------------------------------------
const EXPORT_TABLES = [
  'collections',
  'collection_tabs',
  'folders',
  'knowledge_items',
  'pages',
  'page_tabs',
  'content_blocks',
  'collection_memberships',
  'tags',
  'item_tags',
  'relationships',
  'user_settings',
  'articles',
  'files',
  'annotations',
  'captured_items',
] as const;

export async function exportEverything() {
  const out: Record<string, unknown[]> = {};
  for (const t of EXPORT_TABLES) {
    const rows: unknown[] = [];
    // Page through in chunks of 1000 (Supabase's default row cap).
    for (let from = 0; ; from += 1000) {
      const chunk = must<unknown[]>(await sb().from(t).select('*').range(from, from + 999));
      rows.push(...chunk);
      if (chunk.length < 1000) break;
    }
    out[t] = rows;
  }
  return { app: 'BioKnowledge', format: 1, exported_at: now(), tables: out };
}
