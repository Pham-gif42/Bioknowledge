'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Bot, CalendarDays, ChevronLeft, ChevronRight, FileText, Plus, Search, Users } from 'lucide-react';
import { Button, EmptyState, Input, Loading, Modal, PhaseBadge } from '../ui';
import { ActionList } from './ActionList';
import { useActions, useActivityTypes, useCollections, useEntries, useMeetings, useRefresh } from '@/lib/hooks';
import * as journal from '@/lib/journal';
import { openNewWork, toast } from '@/lib/store';
import { WORK_STATUSES } from '@/lib/constants';
import { cn, errorMessage } from '@/lib/utils';
import type { Meeting, WorkEntry } from '@/lib/types';

type View = 'today' | 'week' | 'month' | 'calendar' | 'timeline' | 'all' | 'ongoing' | 'completed' | 'actions';

const VIEWS: { id: View; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This week' },
  { id: 'month', label: 'Month' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'all', label: 'All' },
  { id: 'ongoing', label: 'Ongoing' },
  { id: 'completed', label: 'Completed' },
  { id: 'actions', label: 'Follow-ups' },
];

interface Row {
  kind: 'entry' | 'meeting';
  id: string;
  title: string;
  date: string;
  status: WorkEntry['status'] | null;
  icon: string;
  typeName: string;
  color: string;
  snippet: string;
}

const toRows = (entries: WorkEntry[], meetings: Meeting[]): Row[] =>
  [
    ...entries.map<Row>((e) => ({
      kind: 'entry',
      id: e.id,
      title: e.title,
      date: e.entry_date,
      status: e.status,
      icon: e.type_icon ?? '🧰',
      typeName: e.type_name ?? 'Activity',
      color: e.type_color ?? '#A7BBA8',
      snippet: e.progress || e.objective || e.findings || e.notes,
    })),
    ...meetings.map<Row>((m) => ({
      kind: 'meeting',
      id: m.id,
      title: m.title,
      date: m.meeting_date,
      status: null,
      icon: '🗓️',
      typeName: 'Meeting',
      color: '#B45309',
      snippet: m.key_takeaways || m.objective || m.participants.join(', '),
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

export function JournalView({ initialView }: { initialView?: string }) {
  const [view, setView] = useState<View>((VIEWS.find((v) => v.id === initialView)?.id ?? 'today') as View);
  const { data: entries, isPending: pe } = useEntries();
  const { data: meetings, isPending: pm } = useMeetings();
  const rows = useMemo(() => toRows(entries ?? [], meetings ?? []), [entries, meetings]);
  const today = journal.isoDay();

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl text-ink">Work Journal</h1>
          <p className="mt-1 text-sm text-muted">Daily work, meetings and follow-ups — connected to your knowledge.</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => openNewWork({ what: 'meeting' })}>
            <Users className="h-4 w-4" /> Meeting
          </Button>
          <Button variant="primary" onClick={() => openNewWork({ what: 'work_entry' })}>
            <Plus className="h-4 w-4" /> Activity
          </Button>
        </div>
      </div>

      <div className="mt-5 flex gap-1 overflow-x-auto border-b border-line" role="tablist">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            role="tab"
            aria-selected={view === v.id}
            onClick={() => setView(v.id)}
            className={cn(
              '-mb-px shrink-0 border-b-2 px-3 py-2 text-sm',
              view === v.id ? 'border-accent font-medium text-ink' : 'border-transparent text-muted hover:text-ink',
            )}
          >
            {v.label}
          </button>
        ))}
      </div>

      <div className="mt-5">
        {view === 'actions' ? (
          <ActionsView />
        ) : pe || pm ? (
          <Loading />
        ) : view === 'today' ? (
          <TodayView rows={rows.filter((r) => r.date === today)} />
        ) : view === 'week' ? (
          <WeekView rows={rows} />
        ) : view === 'month' ? (
          <MonthView rows={rows} />
        ) : view === 'calendar' ? (
          <CalendarView rows={rows} />
        ) : view === 'timeline' ? (
          <TimelineView rows={rows} />
        ) : (
          <ListView rows={view === 'ongoing' ? rows.filter((r) => r.status === 'ongoing') : view === 'completed' ? rows.filter((r) => r.status === 'completed') : rows} />
        )}
      </div>
    </div>
  );
}

function RowLink({ r, showDate = true }: { r: Row; showDate?: boolean }) {
  const st = WORK_STATUSES.find((s) => s.id === r.status);
  return (
    <Link href={r.kind === 'meeting' ? `/meetings/${r.id}` : `/journal/${r.id}`} className="flex items-start gap-3 px-4 py-3 hover:bg-surface-2">
      <span className="mt-0.5 text-lg">{r.icon}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate font-medium text-ink">{r.title}</span>
          {st && <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium', st.tone)}>{st.label}</span>}
        </span>
        <span className="mt-0.5 block truncate text-sm text-muted">
          {r.typeName}
          {showDate ? ` · ${journal.dayLabel(r.date)}` : ''}
          {r.snippet ? ` · ${r.snippet.split('\n')[0]}` : ''}
        </span>
      </span>
    </Link>
  );
}

function RowList({ rows, showDate = true }: { rows: Row[]; showDate?: boolean }) {
  return (
    <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
      {rows.map((r) => (
        <li key={r.id}>
          <RowLink r={r} showDate={showDate} />
        </li>
      ))}
    </ul>
  );
}

function TodayView({ rows }: { rows: Row[] }) {
  const { data: actions = [] } = useActions({ openOnly: true });
  const today = journal.isoDay();
  const due = actions.filter((a) => a.due_date && a.due_date <= today);
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <section>
        <h2 className="mb-2 font-serif text-lg text-ink">{journal.dayLabel(today, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
        {rows.length ? (
          <RowList rows={rows} showDate={false} />
        ) : (
          <EmptyState title="Nothing logged today" action={<Button variant="primary" onClick={() => openNewWork({ what: 'work_entry', date: today })}>Log an activity</Button>}>
            A few lines are enough — what you did, what you found, what’s next.
          </EmptyState>
        )}
      </section>
      <section>
        <h2 className="mb-2 font-serif text-lg text-ink">Due or overdue</h2>
        {due.length ? <ActionList actions={due} showSource allowAdd={false} /> : <p className="text-sm text-muted">No follow-ups due. 🎉</p>}
      </section>
    </div>
  );
}

function PeriodHeader({ label, onPrev, onNext, onToday, summary }: { label: string; onPrev: () => void; onNext: () => void; onToday: () => void; summary: { from: string; to: string; title: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <Button size="sm" variant="ghost" onClick={onPrev} aria-label="Previous">
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <h2 className="min-w-40 text-center font-serif text-lg text-ink">{label}</h2>
      <Button size="sm" variant="ghost" onClick={onNext} aria-label="Next">
        <ChevronRight className="h-4 w-4" />
      </Button>
      <Button size="sm" variant="ghost" onClick={onToday}>
        Today
      </Button>
      <span className="flex-1" />
      <Button size="sm" variant="ghost" disabled title="Arrives in Phase 5">
        <Bot className="h-4 w-4" /> AI summary <PhaseBadge phase={5} />
      </Button>
      <Button size="sm" onClick={() => setOpen(true)}>
        <FileText className="h-4 w-4" /> Compile summary page
      </Button>
      {open && <SummaryDialog {...summary} onClose={() => setOpen(false)} />}
    </div>
  );
}

function SummaryDialog({ from, to, title, onClose }: { from: string; to: string; title: string; onClose: () => void }) {
  const router = useRouter();
  const refresh = useRefresh();
  const { data: collections = [] } = useCollections();
  const [collectionId, setCollectionId] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      title="Compile a summary page"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={busy || !collectionId}
            onClick={async () => {
              setBusy(true);
              try {
                const id = await journal.buildSummaryPage(from, to, title, collectionId);
                await refresh();
                router.push(`/pages/${id}`);
              } catch (e) {
                toast(errorMessage(e), 'error');
                setBusy(false);
              }
            }}
          >
            {busy ? 'Compiling…' : 'Create page'}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-sm">
        <p className="text-muted">
          Builds a knowledge page from what you wrote between {journal.dayLabel(from)} and {journal.dayLabel(to)}: completed and ongoing work, findings, meeting
          takeaways, decisions, challenges, open questions, next steps and outstanding follow-ups — each line linked to its source. No AI is used.
        </p>
        <select value={collectionId} onChange={(e) => setCollectionId(e.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface px-3" aria-label="Collection">
          <option value="">Save in which collection?</option>
          {collections
            .filter((c) => !c.archived_at)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.icon} {c.name}
              </option>
            ))}
        </select>
      </div>
    </Modal>
  );
}

function WeekView({ rows }: { rows: Row[] }) {
  const [start, setStart] = useState(journal.weekStart(journal.isoDay()));
  const days = Array.from({ length: 7 }, (_, i) => journal.addDays(start, i));
  const end = days[6];
  return (
    <div>
      <PeriodHeader
        label={`${journal.dayLabel(start, { day: 'numeric', month: 'short' })} – ${journal.dayLabel(end, { day: 'numeric', month: 'short', year: 'numeric' })}`}
        onPrev={() => setStart(journal.addDays(start, -7))}
        onNext={() => setStart(journal.addDays(start, 7))}
        onToday={() => setStart(journal.weekStart(journal.isoDay()))}
        summary={{ from: start, to: end, title: `Work summary — week of ${journal.dayLabel(start, { day: 'numeric', month: 'long', year: 'numeric' })}` }}
      />
      <div className="space-y-4">
        {days.map((d) => {
          const list = rows.filter((r) => r.date === d);
          return (
            <section key={d}>
              <div className="mb-1 flex items-center gap-2">
                <h3 className={cn('text-sm font-semibold', d === journal.isoDay() ? 'text-accent' : 'text-ink')}>{journal.dayLabel(d, { weekday: 'long', day: 'numeric', month: 'short' })}</h3>
                <button type="button" onClick={() => openNewWork({ what: 'work_entry', date: d })} className="rounded p-0.5 text-muted hover:bg-surface-2" aria-label={`Add activity on ${d}`}>
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              {list.length ? <RowList rows={list} showDate={false} /> : <p className="pl-1 text-sm text-muted">—</p>}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function MonthView({ rows }: { rows: Row[] }) {
  const [month, setMonth] = useState(journal.monthStart(journal.isoDay()));
  const from = month;
  const to = journal.monthEnd(month);
  const list = rows.filter((r) => r.date >= from && r.date <= to);
  const byType = Object.entries(
    list.reduce<Record<string, { n: number; icon: string; color: string }>>((acc, r) => {
      const k = r.typeName;
      acc[k] = { n: (acc[k]?.n ?? 0) + 1, icon: r.icon, color: r.color };
      return acc;
    }, {}),
  ).sort((a, b) => b[1].n - a[1].n);
  const shift = (n: number) => {
    const d = journal.parseDay(month);
    d.setMonth(d.getMonth() + n);
    setMonth(journal.isoDay(d));
  };
  const label = journal.dayLabel(month, { month: 'long', year: 'numeric' });
  return (
    <div>
      <PeriodHeader label={label} onPrev={() => shift(-1)} onNext={() => shift(1)} onToday={() => setMonth(journal.monthStart(journal.isoDay()))} summary={{ from, to, title: `Monthly progress — ${label}` }} />
      <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Entries & meetings" value={list.length} />
        <Stat label="Completed" value={list.filter((r) => r.status === 'completed').length} />
        <Stat label="Ongoing" value={list.filter((r) => r.status === 'ongoing').length} />
        <Stat label="Meetings" value={list.filter((r) => r.kind === 'meeting').length} />
      </div>
      {byType.length > 0 && (
        <div className="mb-5 flex flex-wrap gap-2">
          {byType.map(([name, v]) => (
            <span key={name} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-sm">
              <span className="h-2 w-2 rounded-full" style={{ background: v.color }} />
              {v.icon} {name} · {v.n}
            </span>
          ))}
        </div>
      )}
      {list.length ? <RowList rows={list} /> : <EmptyState title="Nothing recorded this month" />}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-3">
      <p className="text-2xl font-semibold text-ink">{value}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}

function CalendarView({ rows }: { rows: Row[] }) {
  const [month, setMonth] = useState(journal.monthStart(journal.isoDay()));
  const [selected, setSelected] = useState<string>(journal.isoDay());
  const first = journal.weekStart(month);
  const cells = Array.from({ length: 42 }, (_, i) => journal.addDays(first, i));
  const lastNeeded = cells.findIndex((d, i) => i % 7 === 0 && d > journal.monthEnd(month));
  const grid = lastNeeded > 0 ? cells.slice(0, lastNeeded) : cells;
  const shift = (n: number) => {
    const d = journal.parseDay(month);
    d.setMonth(d.getMonth() + n);
    setMonth(journal.isoDay(d));
  };
  const today = journal.isoDay();
  const dayRows = rows.filter((r) => r.date === selected);
  const weekdays = Array.from({ length: 7 }, (_, i) => journal.dayLabel(journal.addDays(first, i), { weekday: 'short' }));

  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <Button size="sm" variant="ghost" onClick={() => shift(-1)} aria-label="Previous month">
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <h2 className="min-w-40 text-center font-serif text-lg text-ink">{journal.dayLabel(month, { month: 'long', year: 'numeric' })}</h2>
        <Button size="sm" variant="ghost" onClick={() => shift(1)} aria-label="Next month">
          <ChevronRight className="h-4 w-4" />
        </Button>
        <Button size="sm" variant="ghost" onClick={() => { setMonth(journal.monthStart(today)); setSelected(today); }}>
          Today
        </Button>
      </div>
      <div className="grid grid-cols-7 overflow-hidden rounded-xl border border-line bg-line text-sm" style={{ gap: 1 }}>
        {weekdays.map((w) => (
          <div key={w} className="bg-surface-2 px-2 py-1.5 text-center text-xs font-medium text-muted">
            {w}
          </div>
        ))}
        {grid.map((d) => {
          const list = rows.filter((r) => r.date === d);
          const inMonth = d.slice(0, 7) === month.slice(0, 7);
          return (
            <button
              key={d}
              type="button"
              onClick={() => setSelected(d)}
              className={cn(
                'flex min-h-20 flex-col items-stretch gap-0.5 bg-surface p-1.5 text-left align-top sm:min-h-24',
                !inMonth && 'bg-surface/60 text-muted',
                selected === d && 'ring-2 ring-inset ring-accent',
              )}
            >
              <span className={cn('mb-0.5 inline-flex h-6 w-6 items-center justify-center rounded-full text-xs', d === today ? 'bg-accent font-semibold text-on-accent' : 'text-ink')}>
                {Number(d.slice(8))}
              </span>
              {list.slice(0, 3).map((r) => (
                <span key={r.id} className="truncate rounded px-1 text-[11px] leading-5 text-ink" style={{ background: `${r.color}26` }}>
                  {r.icon} {r.title}
                </span>
              ))}
              {list.length > 3 && <span className="text-[11px] text-muted">+{list.length - 3} more</span>}
            </button>
          );
        })}
      </div>
      <section className="mt-5">
        <div className="mb-2 flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-muted" />
          <h3 className="flex-1 font-serif text-lg text-ink">{journal.dayLabel(selected, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
          <Button size="sm" onClick={() => openNewWork({ what: 'meeting', date: selected })}>
            <Users className="h-4 w-4" /> Meeting
          </Button>
          <Button size="sm" variant="primary" onClick={() => openNewWork({ what: 'work_entry', date: selected })}>
            <Plus className="h-4 w-4" /> Activity
          </Button>
        </div>
        {dayRows.length ? <RowList rows={dayRows} showDate={false} /> : <p className="text-sm text-muted">Nothing on this day.</p>}
      </section>
    </div>
  );
}

function TimelineView({ rows }: { rows: Row[] }) {
  if (!rows.length) return <EmptyState title="Your timeline is empty" />;
  const groups: { key: string; items: Row[] }[] = [];
  for (const r of rows) {
    const key = journal.dayLabel(r.date, { month: 'long', year: 'numeric' });
    const g = groups[groups.length - 1];
    if (g && g.key === key) g.items.push(r);
    else groups.push({ key, items: [r] });
  }
  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <section key={g.key}>
          <h3 className="mb-2 font-serif text-base text-muted">{g.key}</h3>
          <ol className="relative ml-2 space-y-1 border-l border-line pl-4">
            {g.items.map((r) => (
              <li key={r.id} className="relative">
                <span className="absolute -left-[21px] top-5 h-2.5 w-2.5 rounded-full border-2 border-surface" style={{ background: r.color }} />
                <div className="rounded-xl border border-line bg-surface">
                  <RowLink r={r} />
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

function ListView({ rows }: { rows: Row[] }) {
  const { data: types = [] } = useActivityTypes();
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const shown = rows.filter(
    (r) => (!q.trim() || `${r.title} ${r.snippet}`.toLowerCase().includes(q.trim().toLowerCase())) && (!type || r.typeName === type),
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter" className="h-9 pl-9" />
        </div>
        <select value={type} onChange={(e) => setType(e.target.value)} className="h-9 rounded-lg border border-line bg-surface px-2 text-sm" aria-label="Activity type">
          <option value="">All types</option>
          <option value="Meeting">🗓️ Meetings</option>
          {types
            .filter((t) => t.name !== 'Meeting')
            .map((t) => (
              <option key={t.id} value={t.name}>
                {t.icon} {t.name}
              </option>
            ))}
        </select>
      </div>
      {shown.length ? <RowList rows={shown} /> : <EmptyState title="Nothing here yet" />}
    </div>
  );
}

function ActionsView() {
  const [openOnly, setOpenOnly] = useState(true);
  const { data: actions = [], isPending } = useActions({ openOnly });
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 text-sm">
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={openOnly} onChange={() => setOpenOnly((v) => !v)} />
          Only open
        </label>
        <span className="text-muted">Sorted by due date. Actions added here aren’t tied to an entry.</span>
      </div>
      {isPending ? <Loading /> : <ActionList actions={actions} showSource />}
    </div>
  );
}
