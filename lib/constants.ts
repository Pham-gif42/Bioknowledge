import type { TabKind, ViewMode } from './types';

export const VIEW_MODES: { id: ViewMode; label: string }[] = [
  { id: 'list', label: 'List' },
  { id: 'cards', label: 'Cards' },
  { id: 'table', label: 'Table' },
  { id: 'folders', label: 'Folders' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'gallery', label: 'Gallery' },
];

/** What each built-in tab kind does, and the phase that makes it live. */
export const TAB_KINDS: Record<TabKind, { label: string; phase?: number; blurb: string }> = {
  overview: { label: 'Overview', blurb: 'Collection description and recent information.' },
  pages: { label: 'Notes & Pages', blurb: 'Written knowledge and documentation.' },
  custom: { label: 'Custom', blurb: 'Your own mix of folders and pages.' },
  articles: {
    label: 'Articles',
    blurb: 'Scientific publications and online articles linked to this collection — captured by URL, DOI or PDF.',
  },
  files: { label: 'Files', blurb: 'PDFs, spreadsheets and other documents, stored once and linked here.' },
  activities: { label: 'Activities', blurb: 'Work Journal entries and meetings related to this collection.' },
  connections: {
    label: 'Connections',
    blurb: 'Relationships between this collection’s information, backlinks and knowledge-map previews.',
  },
};

export const COLOR_SWATCHES = [
  '#115E59', '#0F766E', '#2563EB', '#0369A1', '#B45309', '#7C6A9E', '#BE123C', '#4D7C0F', '#475569',
];

export const ICON_SUGGESTIONS = [
  '📁', '🧬', '🤖', '🗓️', '💡', '🔬', '🧪', '📚', '🧠', '⚙️', '📊', '🌱', '🦠', '💊', '🧫', '📝',
];

export const PAGE_ICONS = ['📄', '📝', '🧬', '🔬', '🧪', '📊', '💡', '📌', '🧠', '📚', '✅', '⭐'];

export const SENSITIVITY: { id: 'public' | 'personal' | 'confidential' | 'restricted'; label: string; hint: string }[] = [
  { id: 'public', label: 'Public', hint: 'Published or shareable information' },
  { id: 'personal', label: 'Personal', hint: 'Your own notes (default)' },
  { id: 'confidential', label: 'Confidential', hint: 'Handle with care' },
  { id: 'restricted', label: 'Restricted', hint: 'Never sent to external AI without explicit approval' },
];

export interface WidgetDef {
  id: string;
  label: string;
  phase?: number;
}

export const WIDGETS: WidgetDef[] = [
  { id: 'recent_pages', label: 'Recently opened pages' },
  { id: 'recently_updated', label: 'Recently updated pages' },
  { id: 'favorites', label: 'Favorite pages' },
  { id: 'recent_captures', label: 'Recently captured information' },
  { id: 'recent_uploads', label: 'Recently uploaded documents' },
  { id: 'to_read', label: 'Articles to read' },
  { id: 'recent_meetings', label: 'Recent meetings' },
  { id: 'daily_work', label: 'Daily work activities' },
  { id: 'followups', label: 'Outstanding follow-up actions' },
  { id: 'maps', label: 'Recently updated knowledge maps' },
  { id: 'ai_conversations', label: 'Recent AI conversations' },
];

export const MODULES: Record<'inbox' | 'articles' | 'journal' | 'map' | 'ai', { label: string; phase?: number }> = {
  inbox: { label: 'Capture Inbox' },
  articles: { label: 'Articles & Files' },
  journal: { label: 'Work Journal' },
  map: { label: 'Knowledge Map' },
  ai: { label: 'Ask AI' },
};

// ---------------------------------------------------------------------
// Phase 2
// ---------------------------------------------------------------------
export const READING_STATUSES: { id: 'to_read' | 'reading' | 'reviewed' | 'important' | 'archived'; label: string; tone: string }[] = [
  { id: 'to_read', label: 'To read', tone: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200' },
  { id: 'reading', label: 'Reading', tone: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200' },
  { id: 'reviewed', label: 'Reviewed', tone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' },
  { id: 'important', label: 'Important', tone: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200' },
  { id: 'archived', label: 'Archived', tone: 'bg-surface-2 text-muted' },
];

export const CAPTURE_STATUSES: { id: 'unprocessed' | 'under_review' | 'organized' | 'archived'; label: string }[] = [
  { id: 'unprocessed', label: 'Unprocessed' },
  { id: 'under_review', label: 'Under review' },
  { id: 'organized', label: 'Organized' },
  { id: 'archived', label: 'Archived' },
];

export const CAPTURE_SOURCES: { id: import('./types').CaptureSource; label: string; icon: string; hint?: string }[] = [
  { id: 'note', label: 'Personal note', icon: '📝' },
  { id: 'ai_chatgpt', label: 'ChatGPT conversation', icon: '💬', hint: 'Paste the conversation, or import an exported .txt / .md / .html / .json file.' },
  { id: 'ai_claude', label: 'Claude conversation', icon: '💬', hint: 'Paste the conversation, or import an exported file.' },
  { id: 'article', label: 'Scientific article / DOI', icon: '📰', hint: 'Paste a DOI or article link. Details are looked up when you organise it.' },
  { id: 'website', label: 'Website content', icon: '🌐' },
  { id: 'file', label: 'Document (PDF, Word, Excel, PowerPoint, CSV…)', icon: '📎' },
  { id: 'image', label: 'Image / screenshot', icon: '🖼️' },
  { id: 'meeting', label: 'Meeting transcript', icon: '🗓️', hint: 'Only paste transcripts you are authorised to keep.' },
  { id: 'work_update', label: 'Daily work update', icon: '🧰' },
  { id: 'video', label: 'Video link', icon: '🎬' },
  { id: 'html', label: 'HTML content', icon: '🧩', hint: 'Stored as text and only ever previewed in a sandbox.' },
  { id: 'other', label: 'Other', icon: '📦' },
];

export const ITEM_ICON: Record<string, string> = {
  page: '📄', article: '📰', file: '📎', capture: '📥', work_entry: '🧰', meeting: '🗓️', ai_conversation: '💬', map: '🕸️', highlight: '✨',
};


// ---------------------------------------------------------------------
// Phase 3
// ---------------------------------------------------------------------
export const WORK_STATUSES: { id: 'planned' | 'ongoing' | 'completed' | 'on_hold'; label: string; tone: string }[] = [
  { id: 'planned', label: 'Planned', tone: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200' },
  { id: 'ongoing', label: 'Ongoing', tone: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200' },
  { id: 'completed', label: 'Completed', tone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' },
  { id: 'on_hold', label: 'On hold', tone: 'bg-surface-2 text-muted' },
];

export const ACTION_STATUSES: { id: 'open' | 'in_progress' | 'done' | 'cancelled'; label: string }[] = [
  { id: 'open', label: 'Open' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'done', label: 'Done' },
  { id: 'cancelled', label: 'Cancelled' },
];

export const PRIORITIES: { id: 'low' | 'normal' | 'high'; label: string }[] = [
  { id: 'low', label: 'Low' },
  { id: 'normal', label: 'Normal' },
  { id: 'high', label: 'High' },
];

/** The optional text sections of a work entry, in display order. */
export const WORK_FIELDS = [
  { key: 'objective', label: 'Objective', hint: 'What were you trying to achieve?' },
  { key: 'notes', label: 'Detailed notes', hint: 'What you did, how, with what.' },
  { key: 'progress', label: 'Progress', hint: 'Where things stand now.' },
  { key: 'observations', label: 'Observations', hint: 'What you noticed.' },
  { key: 'findings', label: 'Findings', hint: 'Results worth keeping.', insight: true },
  { key: 'decisions', label: 'Decisions', hint: 'What was decided, and why.', insight: true },
  { key: 'challenges', label: 'Challenges', hint: 'Problems, blockers, risks.' },
  { key: 'open_questions', label: 'Open questions', hint: 'What you still need to find out.', insight: true },
  { key: 'next_steps', label: 'Next steps', hint: 'What comes next.' },
] as const;

export const MEETING_FIELDS = [
  { key: 'objective', label: 'Meeting objective', hint: 'Why the meeting took place.' },
  { key: 'discussion', label: 'Detailed discussion', hint: 'What was discussed.' },
  { key: 'key_takeaways', label: 'Key takeaways', hint: 'One per line — each can be saved to any collection.', insight: true },
  { key: 'decisions', label: 'Decisions', hint: 'Only decisions that were actually made.', insight: true },
  { key: 'open_questions', label: 'Open questions', hint: 'Still unresolved.', insight: true },
] as const;

// ---------------------------------------------------------------------
// Phase 4
// ---------------------------------------------------------------------
export const MAP_LAYOUTS: { id: 'network' | 'mindmap' | 'tree' | 'cluster' | 'workflow'; label: string; hint: string }[] = [
  { id: 'network', label: 'Network graph', hint: 'Connected items pull together.' },
  { id: 'mindmap', label: 'Mind map', hint: 'Rings around a central item.' },
  { id: 'tree', label: 'Hierarchical tree', hint: 'Top-down, following link direction.' },
  { id: 'cluster', label: 'Cluster view', hint: 'Grouped by type of information.' },
  { id: 'workflow', label: 'Workflow diagram', hint: 'Left-to-right, following link direction.' },
];

export const ITEM_TYPE_LABEL: Record<string, string> = {
  page: 'Knowledge pages', article: 'Articles', file: 'Files', capture: 'Captures',
  work_entry: 'Work entries', meeting: 'Meetings', ai_conversation: 'AI conversations', map: 'Maps',
  highlight: 'Knowledge Highlights',
};

export const MAP_NODE_COLORS = ['#115E59', '#2563EB', '#B45309', '#7C6A9E', '#BE123C', '#4D7C0F', '#475569', '#0891B2'];

// ---------------------------------------------------------------------
// Keywords, highlights and map content modes
// ---------------------------------------------------------------------
export const MAP_CONTENT_MODES: { id: 'topic' | 'document' | 'knowledge' | 'combined'; label: string; hint: string }[] = [
  { id: 'combined', label: 'Combined', hint: 'Keywords, documents and highlights together' },
  { id: 'topic', label: 'Topic view', hint: 'Keywords and central concepts' },
  { id: 'document', label: 'Document view', hint: 'Original documents and their links' },
  { id: 'knowledge', label: 'Knowledge view', hint: 'Your Knowledge Highlights' },
];

export const HIGHLIGHT_KINDS: { id: 'text' | 'figure' | 'table' | 'image'; label: string; icon: string }[] = [
  { id: 'text', label: 'Text', icon: '✨' },
  { id: 'figure', label: 'Figure', icon: '📊' },
  { id: 'table', label: 'Table', icon: '▦' },
  { id: 'image', label: 'Image', icon: '🖼️' },
];

export const IMPORTANCE: { id: 1 | 2 | 3; label: string }[] = [
  { id: 1, label: 'Low' },
  { id: 2, label: 'Medium' },
  { id: 3, label: 'High' },
];

export const KEYWORD_COLORS = ['#7C6A9E', '#115E59', '#2563EB', '#B45309', '#BE123C', '#4D7C0F', '#0891B2', '#475569'];
