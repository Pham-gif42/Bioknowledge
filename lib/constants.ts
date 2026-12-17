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
    phase: 2,
    blurb: 'Scientific publications and online articles linked to this collection — captured by URL, DOI or PDF.',
  },
  files: { label: 'Files', phase: 2, blurb: 'PDFs, spreadsheets and other documents, stored once and linked here.' },
  activities: { label: 'Activities', phase: 3, blurb: 'Work Journal entries and meetings related to this collection.' },
  connections: {
    label: 'Connections',
    phase: 4,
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
  { id: 'recent_captures', label: 'Recently captured information', phase: 2 },
  { id: 'recent_uploads', label: 'Recently uploaded documents', phase: 2 },
  { id: 'to_read', label: 'Articles to read', phase: 2 },
  { id: 'recent_meetings', label: 'Recent meetings', phase: 3 },
  { id: 'daily_work', label: 'Daily work activities', phase: 3 },
  { id: 'followups', label: 'Outstanding follow-up actions', phase: 3 },
  { id: 'maps', label: 'Recently updated knowledge maps', phase: 4 },
  { id: 'ai_conversations', label: 'Recent AI conversations', phase: 5 },
];

export const MODULES = {
  inbox: { label: 'Capture Inbox', phase: 2 },
  articles: { label: 'Articles & Files', phase: 2 },
  journal: { label: 'Work Journal', phase: 3 },
  map: { label: 'Knowledge Map', phase: 4 },
  ai: { label: 'Ask AI', phase: 5 },
} as const;
