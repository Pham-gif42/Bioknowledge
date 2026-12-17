export type ViewMode = 'list' | 'cards' | 'table' | 'folders' | 'timeline' | 'gallery';
export type TabKind = 'overview' | 'pages' | 'articles' | 'files' | 'activities' | 'connections' | 'custom';
export type Sensitivity = 'public' | 'personal' | 'confidential' | 'restricted';

export interface Collection {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  cover_url: string | null;
  sort_order: number;
  default_view: ViewMode;
  archived_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CollectionTab {
  id: string;
  collection_id: string;
  name: string;
  kind: TabKind;
  icon: string | null;
  sort_order: number;
  is_hidden: boolean;
  view_mode: ViewMode | null;
}

export interface Folder {
  id: string;
  collection_id: string;
  tab_id: string | null;
  parent_id: string | null;
  name: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

/** A page as returned by the v_pages view (knowledge item + page fields). */
export interface PageRow {
  id: string;
  title: string;
  sensitivity: Sensitivity;
  is_favorite: boolean;
  last_opened_at: string | null;
  archived_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  description: string;
  icon: string;
  cover_url: string | null;
  parent_page_id: string | null;
  sort_order: number;
}

/** A page placed inside a collection (v_placements view). */
export interface Placement extends PageRow {
  placement_id: string;
  collection_id: string;
  tab_id: string | null;
  folder_id: string | null;
  placement_order: number;
  placed_at: string;
}

export interface PageTab {
  id: string;
  page_id: string;
  name: string;
  sort_order: number;
}

export interface ContentBlock {
  id: string;
  page_id: string;
  page_tab_id: string;
  block_type: string;
  content: unknown;
  plain_text: string;
  updated_at: string;
}

export interface Tag {
  id: string;
  name: string;
  color: string;
}

export interface Membership {
  id: string;
  item_id: string;
  collection_id: string;
  tab_id: string | null;
  folder_id: string | null;
  collections: Pick<Collection, 'id' | 'name' | 'icon' | 'color' | 'deleted_at'> | null;
}

export interface DashboardPrefs {
  order?: string[];
  hidden?: string[];
}

export interface UserSettings {
  user_id: string;
  display_name: string;
  theme: 'light' | 'dark' | 'system';
  collections_view: 'cards' | 'list';
  dashboard: DashboardPrefs;
  bootstrapped_at: string | null;
}

export interface SearchHit {
  kind: 'collection' | 'page' | 'content';
  id: string;
  title: string;
  snippet: string | null;
  icon: string | null;
  collection_id: string | null;
  updated_at: string;
}
