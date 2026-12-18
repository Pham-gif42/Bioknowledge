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
  kind: 'collection' | 'page' | 'content' | 'article' | 'file' | 'capture' | 'work' | 'meeting' | 'map' | 'ai' | 'highlight' | 'keyword';
  id: string;
  title: string;
  snippet: string | null;
  icon: string | null;
  collection_id: string | null;
  updated_at: string;
}

// ---------------------------------------------------------------------
// Phase 2 — capture & documents
// ---------------------------------------------------------------------
export type ItemType = 'page' | 'article' | 'file' | 'capture' | 'work_entry' | 'meeting' | 'ai_conversation' | 'map' | 'highlight';
export type ReadingStatus = 'to_read' | 'reading' | 'reviewed' | 'important' | 'archived';
export type CaptureStatus = 'unprocessed' | 'under_review' | 'organized' | 'archived';
export type CaptureSource =
  | 'note' | 'ai_chatgpt' | 'ai_claude' | 'website' | 'article' | 'file' | 'image'
  | 'meeting' | 'work_update' | 'video' | 'html' | 'other';
export type TextStatus = 'pending' | 'done' | 'needs_ocr' | 'failed' | 'not_applicable';

interface ItemBase {
  id: string;
  title: string;
  sensitivity: Sensitivity;
  archived_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Article extends ItemBase {
  is_favorite: boolean;
  authors: string[];
  journal: string;
  publisher: string;
  published_date: string;
  doi: string;
  url: string;
  abstract: string;
  source_type: 'doi' | 'url' | 'pdf' | 'manual' | 'capture';
  reading_status: ReadingStatus;
  pdf_file_id: string | null;
  personal_notes: string;
  key_findings: string;
  limitations: string;
  open_questions: string;
  ai_summary?: string;
}

export interface FileRow extends ItemBase {
  is_favorite: boolean;
  storage_path: string;
  file_name: string;
  extension: string;
  mime_type: string;
  size_bytes: number;
  page_count: number | null;
  text_status: TextStatus;
  text_length: number;
  notes: string;
}

export interface Capture extends ItemBase {
  source_type: CaptureSource;
  source_url: string;
  original_text: string;
  personal_notes: string;
  status: CaptureStatus;
  file_id: string | null;
  destination_collection_id: string | null;
  result_item_id: string | null;
  ai_suggestions?: CaptureAiSuggestions | null;
}

export interface CaptureAiSuggestions {
  title: string;
  summary: string;
  key_information: string[];
  scientific_findings: string[];
  learning_points: string[];
  decisions_and_actions: string[];
  suggested_tags: string[];
  suggested_collection_ids: string[];
  related_item_ids: string[];
  generated_at: string;
  model: string;
  accepted?: boolean;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Annotation {
  id: string;
  file_id: string | null;
  article_id?: string | null;
  text_field?: string;
  text_start?: number | null;
  text_end?: number | null;
  page_number: number;
  quote: string;
  note: string;
  color: string;
  rects: Rect[];
  created_at: string;
}

export interface ArticleMeta {
  title: string;
  authors: string[];
  journal: string;
  publisher: string;
  published_date: string;
  doi: string;
  url: string;
  abstract: string;
}

/** Any knowledge item, for trash lists and pickers. */
export interface ItemSummary {
  id: string;
  item_type: ItemType;
  title: string;
  deleted_at: string | null;
  archived_at: string | null;
  updated_at: string;
}

// ---------------------------------------------------------------------
// Phase 3 — Work Journal & meetings
// ---------------------------------------------------------------------
export type WorkStatus = 'planned' | 'ongoing' | 'completed' | 'on_hold';
export type ActionStatus = 'open' | 'in_progress' | 'done' | 'cancelled';
export type Priority = 'low' | 'normal' | 'high';

export interface ActivityType {
  id: string;
  name: string;
  icon: string;
  color: string;
  sort_order: number;
}

export interface CustomField {
  label: string;
  value: string;
}

export interface WorkEntry extends ItemBase {
  is_favorite: boolean;
  entry_date: string;
  activity_type_id: string | null;
  status: WorkStatus;
  objective: string;
  notes: string;
  progress: string;
  observations: string;
  findings: string;
  decisions: string;
  challenges: string;
  open_questions: string;
  next_steps: string;
  custom_fields: CustomField[];
  type_name: string | null;
  type_icon: string | null;
  type_color: string | null;
}

export interface Meeting extends ItemBase {
  is_favorite: boolean;
  meeting_date: string;
  start_time: string;
  participants: string[];
  objective: string;
  transcript: string;
  discussion: string;
  key_takeaways: string;
  decisions: string;
  open_questions: string;
}

export interface ActionItem {
  id: string;
  description: string;
  due_date: string | null;
  status: ActionStatus;
  priority: Priority;
  responsible: string;
  source_item_id: string | null;
  completed_at: string | null;
  created_at: string;
  source?: { id: string; item_type: ItemType; title: string } | null;
}

export interface WorkTemplate {
  id: string;
  name: string;
  kind: 'work_entry' | 'meeting';
  data: Record<string, unknown>;
}

export interface LinkedItem {
  linkId: string;
  relation: string;
  status: 'approved' | 'suggested';
  direction: 'out' | 'in';
  item: { id: string; item_type: ItemType; title: string; deleted_at: string | null };
}

// ---------------------------------------------------------------------
// Phase 4 — Knowledge Map
// ---------------------------------------------------------------------
export type MapLayout = 'network' | 'mindmap' | 'tree' | 'cluster' | 'workflow';
export type NodeSize = 'sm' | 'md' | 'lg';

export interface RelationshipType {
  id: string;
  key: string;
  label: string;
  color: string;
  sort_order: number;
}

export interface MapFilters {
  types?: string[];
  relations?: string[];
  collections?: string[];
  tags?: string[];
  from?: string;
  to?: string;
  focus?: string | null;
  depth?: number;
  keywords?: string[];
}

/** What a map shows (independent of its graph layout). */
export type MapContentMode = 'topic' | 'document' | 'knowledge' | 'combined';

export interface MapDynamicSource {
  collections?: string[];
  keywords?: string[];
  types?: string[];
}

export interface MapSettings {
  filters?: MapFilters;
  showLabels?: boolean;
  showSuggested?: boolean;
  contentMode?: MapContentMode;
  /** manual: only items you add. dynamic: follows collections / keywords / types. */
  mode?: 'manual' | 'dynamic';
  dynamic?: MapDynamicSource;
  lastSyncAt?: string;
  /** Show a keyword when at least this many items on the map carry it. */
  keywordMin?: number;
}

export interface KnowledgeMap extends ItemBase {
  is_favorite: boolean;
  description: string;
  icon: string;
  color: string;
  layout: MapLayout;
  settings: MapSettings;
  node_count: number;
}

export type MapNodeKind = 'item' | 'keyword' | 'custom';

export interface MapNode {
  id: string;
  map_id: string;
  kind: MapNodeKind;
  item_id: string | null;
  keyword_id: string | null;
  label: string;
  note: string;
  x: number;
  y: number;
  color: string | null;
  size: NodeSize;
  pinned: boolean;
  hidden: boolean;
  origin: 'manual' | 'derived' | 'dynamic';
}

/** A connection drawn only on one map (e.g. to a keyword or custom node). */
export interface MapEdge {
  id: string;
  map_id: string;
  source_node: string;
  target_node: string;
  label: string;
}

export interface Relationship {
  id: string;
  source_id: string;
  target_id: string;
  relation_type: string;
  label: string | null;
  origin: 'manual' | 'ai' | 'keyword';
  status: 'approved' | 'suggested';
  reason?: string;
}

// ---------------------------------------------------------------------
// Keywords and Knowledge Highlights
// ---------------------------------------------------------------------
export interface Keyword {
  id: string;
  name: string;
  norm: string;
  color: string;
  description: string;
  item_count: number;
  synonyms: string[];
  created_at: string;
  updated_at: string;
}

export interface ItemKeyword {
  id: string;
  item_id: string;
  keyword_id: string;
  name: string;
  color: string;
  source: 'manual' | 'suggested';
  important: boolean;
  show_on_map: boolean;
  /** Where the keyword comes from in the item (sentence, PDF page, file). */
  context?: string;
  page_number?: number | null;
  anchor?: { file_id?: string } & Record<string, unknown>;
}

export interface KeywordSuggestion {
  term: string;
  norm: string;
  score: number;
  reasons: string[];
  keywordId?: string;
}

export type HighlightKind = 'text' | 'figure' | 'table' | 'image';

export interface Highlight {
  id: string;
  title: string;
  is_favorite: boolean;
  map_hidden: boolean;
  archived_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  source_id: string | null;
  source_title: string | null;
  source_type: ItemType | null;
  kind: HighlightKind;
  content: string;
  note: string;
  importance: number;
  page_number: number | null;
  location: string;
  anchor: Record<string, unknown>;
  annotation_id: string | null;
  color: string;
}

export interface ConnectionSuggestion {
  a: string;
  b: string;
  keywords: { id: string; name: string; important: boolean }[];
  score: number;
  reason: string;
}

export interface MapItem {
  id: string;
  item_type: ItemType;
  title: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}
