'use client';

/**
 * Phase 3 data layer: work entries, meetings, follow-up actions, activity
 * types, templates, and links between any two knowledge items.
 */
import { sb } from './supabase/client';
import { createPage, placeItem } from './api';
import { appendQuoteToPage, placeInKindTab } from './docs';
import { reindexSoon } from './knowledge';
import type {
  ActionItem,
  ActionStatus,
  ActivityType,
  CustomField,
  ItemType,
  LinkedItem,
  Meeting,
  Priority,
  WorkEntry,
  WorkStatus,
  WorkTemplate,
} from './types';

type Result<T> = { data: T | null; error: { message: string } | null };
function must<T>(r: Result<T>): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

// ---------------------------------------------------------------------
// Dates (local calendar days as YYYY-MM-DD)
// ---------------------------------------------------------------------
export function isoDay(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
export function parseDay(s: string) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export function addDays(s: string, n: number) {
  const d = parseDay(s);
  d.setDate(d.getDate() + n);
  return isoDay(d);
}
/** Monday of the week containing the day. */
export function weekStart(s: string) {
  const d = parseDay(s);
  const shift = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - shift);
  return isoDay(d);
}
export function monthStart(s: string) {
  return `${s.slice(0, 7)}-01`;
}
export function monthEnd(s: string) {
  const d = parseDay(monthStart(s));
  d.setMonth(d.getMonth() + 1);
  d.setDate(0);
  return isoDay(d);
}
export function dayLabel(s: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) {
  return parseDay(s).toLocaleDateString(undefined, opts);
}

// ---------------------------------------------------------------------
// Activity types
// ---------------------------------------------------------------------
export async function listActivityTypes(): Promise<ActivityType[]> {
  must(await sb().rpc('ensure_activity_types'));
  return must(await sb().from('activity_types').select('*').order('sort_order'));
}
export async function addActivityType(name: string, icon: string, color: string, order: number) {
  must(await sb().from('activity_types').insert({ name, icon, color, sort_order: order }));
}
export async function updateActivityType(id: string, patch: Partial<Pick<ActivityType, 'name' | 'icon' | 'color' | 'sort_order'>>) {
  must(await sb().from('activity_types').update(patch).eq('id', id));
}
/** Entries keep existing; they simply lose the type. */
export async function deleteActivityType(id: string) {
  must(await sb().from('activity_types').delete().eq('id', id));
}

// ---------------------------------------------------------------------
// Work entries
// ---------------------------------------------------------------------
export async function listEntries(range?: { from: string; to: string }): Promise<WorkEntry[]> {
  let q = sb().from('v_work_entries').select('*').is('deleted_at', null).is('archived_at', null);
  if (range) q = q.gte('entry_date', range.from).lte('entry_date', range.to);
  return must(await q.order('entry_date', { ascending: false }).order('created_at', { ascending: false }).limit(1000));
}

export async function getEntry(id: string): Promise<WorkEntry | null> {
  return must(await sb().from('v_work_entries').select('*').eq('id', id).maybeSingle());
}

export type EntryFields = Partial<
  Pick<
    WorkEntry,
    | 'entry_date'
    | 'activity_type_id'
    | 'status'
    | 'objective'
    | 'notes'
    | 'progress'
    | 'observations'
    | 'findings'
    | 'decisions'
    | 'challenges'
    | 'open_questions'
    | 'next_steps'
    | 'custom_fields'
  >
>;

export async function createEntry(title: string, fields: EntryFields, collectionId?: string | null) {
  const id = crypto.randomUUID();
  must(await sb().from('knowledge_items').insert({ id, item_type: 'work_entry', title: title.trim() || 'Untitled activity' }));
  const r = await sb().from('work_entries').insert({ id, ...fields });
  if (r.error) {
    await sb().from('knowledge_items').delete().eq('id', id);
    throw new Error(r.error.message);
  }
  if (collectionId) await placeInKindTab(id, collectionId, 'activities');
  return id;
}

export async function updateEntry(id: string, patch: EntryFields) {
  must(await sb().from('work_entries').update(patch).eq('id', id));
  reindexSoon(id, 'work_entry');
}

// ---------------------------------------------------------------------
// Meetings
// ---------------------------------------------------------------------
export async function listMeetings(range?: { from: string; to: string }): Promise<Meeting[]> {
  let q = sb().from('v_meetings').select('*').is('deleted_at', null).is('archived_at', null);
  if (range) q = q.gte('meeting_date', range.from).lte('meeting_date', range.to);
  return must(await q.order('meeting_date', { ascending: false }).order('created_at', { ascending: false }).limit(1000));
}

export async function getMeeting(id: string): Promise<Meeting | null> {
  return must(await sb().from('v_meetings').select('*').eq('id', id).maybeSingle());
}

export type MeetingFields = Partial<
  Pick<Meeting, 'meeting_date' | 'start_time' | 'participants' | 'objective' | 'transcript' | 'discussion' | 'key_takeaways' | 'decisions' | 'open_questions'>
>;

export async function createMeeting(title: string, fields: MeetingFields, collectionId?: string | null) {
  const id = crypto.randomUUID();
  must(await sb().from('knowledge_items').insert({ id, item_type: 'meeting', title: title.trim() || 'Untitled meeting' }));
  const r = await sb().from('meeting_records').insert({ id, ...fields });
  if (r.error) {
    await sb().from('knowledge_items').delete().eq('id', id);
    throw new Error(r.error.message);
  }
  if (collectionId) await placeInKindTab(id, collectionId, 'activities');
  return id;
}

export async function updateMeeting(id: string, patch: MeetingFields) {
  must(await sb().from('meeting_records').update(patch).eq('id', id));
  reindexSoon(id, 'meeting');
}

// ---------------------------------------------------------------------
// Follow-up actions
// ---------------------------------------------------------------------
const ACTION_SELECT = '*, source:knowledge_items(id, item_type, title)';

export async function listActions(opts: { sourceId?: string; openOnly?: boolean } = {}): Promise<ActionItem[]> {
  let q = sb().from('action_items').select(ACTION_SELECT);
  if (opts.sourceId) q = q.eq('source_item_id', opts.sourceId);
  if (opts.openOnly) q = q.in('status', ['open', 'in_progress']);
  const rows = must<ActionItem[]>(await q.order('due_date', { ascending: true, nullsFirst: false }).order('created_at'));
  const rank: Record<ActionStatus, number> = { in_progress: 0, open: 1, done: 2, cancelled: 3 };
  return rows.sort((a, b) => rank[a.status] - rank[b.status]);
}

export async function addAction(a: { description: string; due_date?: string | null; priority?: Priority; responsible?: string; source_item_id?: string | null }) {
  must(await sb().from('action_items').insert({ ...a, due_date: a.due_date || null }));
}

export async function updateAction(
  id: string,
  patch: Partial<{ description: string; due_date: string | null; status: ActionStatus; priority: Priority; responsible: string }>,
) {
  must(await sb().from('action_items').update(patch).eq('id', id));
}

export async function deleteAction(id: string) {
  must(await sb().from('action_items').delete().eq('id', id));
}

// ---------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------
export async function listTemplates(kind?: WorkTemplate['kind']): Promise<WorkTemplate[]> {
  let q = sb().from('work_templates').select('*');
  if (kind) q = q.eq('kind', kind);
  return must(await q.order('name'));
}

export async function saveTemplate(name: string, kind: WorkTemplate['kind'], data: Record<string, unknown>) {
  must(await sb().from('work_templates').insert({ name, kind, data }));
}

export async function deleteTemplate(id: string) {
  must(await sb().from('work_templates').delete().eq('id', id));
}

/** What a template keeps from an entry: its structure, not one day's content. */
export function templateFromEntry(e: WorkEntry): Record<string, unknown> {
  return {
    activity_type_id: e.activity_type_id,
    objective: e.objective,
    custom_fields: (e.custom_fields ?? []).map((f: CustomField) => ({ label: f.label, value: '' })),
    notes: e.notes,
  };
}

// ---------------------------------------------------------------------
// Links between items (the shared relationships table)
// ---------------------------------------------------------------------
type Embedded = { id: string; item_type: ItemType; title: string; deleted_at: string | null } | null;

export async function listLinks(itemId: string): Promise<LinkedItem[]> {
  const [out, inn] = await Promise.all([
    sb()
      .from('relationships')
      .select('id, relation_type, status, other:knowledge_items!relationships_target_id_fkey(id, item_type, title, deleted_at)')
      .eq('source_id', itemId),
    sb()
      .from('relationships')
      .select('id, relation_type, status, other:knowledge_items!relationships_source_id_fkey(id, item_type, title, deleted_at)')
      .eq('target_id', itemId),
  ]);
  const rows: LinkedItem[] = [];
  type Row = { id: string; relation_type: string; status: 'approved' | 'suggested'; other: Embedded };
  for (const r of must<Row[]>(out))
    if (r.other && !r.other.deleted_at) rows.push({ linkId: r.id, relation: r.relation_type, status: r.status, direction: 'out', item: r.other });
  for (const r of must<Row[]>(inn))
    if (r.other && !r.other.deleted_at) rows.push({ linkId: r.id, relation: r.relation_type, status: r.status, direction: 'in', item: r.other });
  return rows;
}

export async function addLink(sourceId: string, targetId: string, relation = 'related_to') {
  if (sourceId === targetId) return;
  const r = await sb().from('relationships').insert({ source_id: sourceId, target_id: targetId, relation_type: relation });
  if (r.error && !/duplicate key/i.test(r.error.message)) throw new Error(r.error.message);
}

export async function removeLink(linkId: string) {
  must(await sb().from('relationships').delete().eq('id', linkId));
}

// ---------------------------------------------------------------------
// Save an insight into permanent knowledge, keeping the reference
// ---------------------------------------------------------------------
export async function saveInsight(v: {
  text: string;
  sourceId: string;
  citation: string;
  href: string;
  target: { kind: 'new'; title: string; collectionIds: string[] } | { kind: 'append'; pageId: string };
}) {
  let pageId: string;
  if (v.target.kind === 'append') {
    await appendQuoteToPage(v.target.pageId, v.text, v.citation, v.href);
    pageId = v.target.pageId;
  } else {
    const [first, ...rest] = v.target.collectionIds;
    pageId = await createPage({
      title: v.target.title,
      collectionId: first ?? null,
      content: {
        type: 'doc',
        content: [
          { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: v.text }] }] },
          {
            type: 'paragraph',
            content: [{ type: 'text', marks: [{ type: 'italic' }, { type: 'link', attrs: { href: v.href } }], text: `— ${v.citation}` }],
          },
        ],
      },
      plain: `${v.text}\n— ${v.citation}`,
    });
    // The same page, saved once, can appear in several collections.
    for (const c of rest) await placeItem(pageId, c);
  }
  await addLink(pageId, v.sourceId, 'derived_from');
  return pageId;
}

// ---------------------------------------------------------------------
// Period summary (compiled from what you wrote — no AI)
// ---------------------------------------------------------------------
export async function buildSummaryPage(from: string, to: string, title: string, collectionId: string | null) {
  const [entries, meetings, actions] = await Promise.all([listEntries({ from, to }), listMeetings({ from, to }), listActions({ openOnly: true })]);
  const base = typeof window !== 'undefined' ? window.location.origin : '';
  const nodes: unknown[] = [];
  const plainLines: string[] = [];
  const text = (t: string) => ({ type: 'text', text: t });
  const link = (t: string, href: string) => ({ type: 'text', text: t, marks: [{ type: 'link', attrs: { href } }] as unknown[] });
  const heading = (t: string) => {
    plainLines.push(t);
    nodes.push({ type: 'heading', attrs: { level: 2 }, content: [text(t)] });
  };
  const bullets = (items: { type: string; text: string }[][]) => {
    if (!items.length) return;
    for (const c of items) plainLines.push(c.map((n) => n.text).join(''));
    nodes.push({ type: 'bulletList', content: items.map((c) => ({ type: 'listItem', content: [{ type: 'paragraph', content: c }] })) });
  };

  nodes.push({
    type: 'paragraph',
    content: [{ type: 'text', marks: [{ type: 'italic' }], text: `Compiled from the Work Journal, ${dayLabel(from)} – ${dayLabel(to)}. Every line links to its source.` }],
  });

  const ref = (title: string, href: string) => link(title, `${base}${href}`);
  const section = (label: string, rows: { title: string; href: string; value: string }[]) => {
    const filled = rows.filter((r) => r.value.trim());
    if (!filled.length) return;
    heading(label);
    bullets(filled.map((r) => [ref(r.title, r.href), text(`: ${r.value.trim()}`)]));
  };

  const completed = entries.filter((e) => e.status === 'completed');
  if (completed.length) {
    heading('Completed');
    bullets(completed.map((e) => [ref(e.title, `/journal/${e.id}`), text(` (${dayLabel(e.entry_date)})`)]));
  }
  const ongoing = entries.filter((e) => e.status === 'ongoing');
  if (ongoing.length) {
    heading('Still ongoing');
    bullets(ongoing.map((e) => [ref(e.title, `/journal/${e.id}`), text(e.progress.trim() ? `: ${e.progress.trim()}` : '')]));
  }
  const E = (k: keyof WorkEntry) => entries.map((e) => ({ title: e.title, href: `/journal/${e.id}`, value: String(e[k] ?? '') }));
  const M = (k: keyof Meeting) => meetings.map((m) => ({ title: m.title, href: `/meetings/${m.id}`, value: String(m[k] ?? '') }));
  section('Findings', E('findings'));
  section('Key takeaways from meetings', M('key_takeaways'));
  section('Decisions', [...E('decisions'), ...M('decisions')]);
  section('Challenges', E('challenges'));
  section('Open questions', [...E('open_questions'), ...M('open_questions')]);
  section('Next steps', E('next_steps'));
  if (actions.length) {
    heading('Outstanding follow-up actions');
    bullets(actions.map((a) => [text(`${a.description}${a.due_date ? ` — due ${dayLabel(a.due_date)}` : ''}${a.responsible ? ` (${a.responsible})` : ''}`)]));
  }
  if (nodes.length === 1) nodes.push({ type: 'paragraph', content: [text('Nothing was recorded in this period.')] });

  const plain = plainLines.join('\n');
  return createPage({ title, collectionId, content: { type: 'doc', content: nodes }, plain });
}

export type { WorkStatus };
