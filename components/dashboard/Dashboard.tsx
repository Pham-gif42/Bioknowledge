'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bot,
  FilePlus2,
  FileText,
  LayoutGrid,
  List,
  MessageSquareText,
  NotebookPen,
  Plus,
  Settings2,
  Share2,
  Upload,
  Users,
} from 'lucide-react';
import { Button, EmptyState, Loading, Modal, PhaseBadge, Segmented } from '../ui';
import { PageLink } from '../pages/PageViews';
import {
  useAction,
  useCollectionStats,
  useCollections,
  useFavoritePages,
  useRecentPages,
  useSettings,
  useUpdatedPages,
  useRecentCaptures,
  useRecentFiles,
  useToRead,
  useRefresh,
  useActions,
  useEntries,
  useMeetings,
  useMaps,
  useConversations,
} from '@/lib/hooks';
import { ActionList } from '../journal/ActionList';
import * as journal from '@/lib/journal';
import { ReadingBadge, authorLine } from '../shared';
import { fileIcon, uploadMany } from '../library/LibraryView';
import { CAPTURE_SOURCES } from '@/lib/constants';
import * as api from '@/lib/api';
import { openAddArticle, openCapture, openCollectionEditor, openNewMap, openNewWork, openQuickNote, toast } from '@/lib/store';
import { WIDGETS } from '@/lib/constants';
import { cn, safeUrl, timeAgo } from '@/lib/utils';
import type { DashboardPrefs, PageRow } from '@/lib/types';

const DEFAULT_HIDDEN = WIDGETS.filter((w) => w.phase).map((w) => w.id);

export function Dashboard() {
  const { data: settings } = useSettings();
  const prefs: DashboardPrefs = settings?.dashboard ?? {};
  const order = [...(prefs.order ?? []), ...WIDGETS.map((w) => w.id).filter((id) => !(prefs.order ?? []).includes(id))];
  const hidden = prefs.hidden ?? DEFAULT_HIDDEN;
  const [customizing, setCustomizing] = useState(false);

  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const name = settings?.display_name?.trim();

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-6 sm:px-6 lg:px-8">
      <header>
        <h1 className="font-serif text-3xl text-ink">
          {hello}
          {name ? `, ${name}` : ''}
        </h1>
        <p className="mt-1 text-sm text-muted">Your research, work and learning in one place.</p>
      </header>

      <QuickActions />
      <CollectionsSection view={settings?.collections_view ?? 'cards'} />

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-serif text-xl text-ink">At a glance</h2>
          <Button size="sm" variant="ghost" onClick={() => setCustomizing(true)}>
            <Settings2 className="h-4 w-4" /> Customize
          </Button>
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {order
            .filter((id) => !hidden.includes(id))
            .map((id) => (
              <Widget key={id} id={id} />
            ))}
        </div>
      </section>

      {customizing && <CustomizeWidgets order={order} hidden={hidden} onClose={() => setCustomizing(false)} />}
    </div>
  );
}

function QuickActions() {
  const router = useRouter();
  const refresh = useRefresh();
  const pdfInput = useRef<HTMLInputElement>(null);
  const actions: { label: string; icon: ReactNode; onClick?: () => void; phase?: number }[] = [
    { label: 'New note', icon: <FilePlus2 className="h-5 w-5" />, onClick: () => openQuickNote() },
    { label: 'Upload a PDF', icon: <Upload className="h-5 w-5" />, onClick: () => pdfInput.current?.click() },
    { label: 'Capture an article', icon: <FileText className="h-5 w-5" />, onClick: () => openAddArticle() },
    { label: 'Capture AI conversation', icon: <MessageSquareText className="h-5 w-5" />, onClick: () => openCapture({ source: 'ai_chatgpt' }) },
    { label: 'Record a meeting', icon: <Users className="h-5 w-5" />, onClick: () => openNewWork({ what: 'meeting' }) },
    { label: 'Add work activity', icon: <NotebookPen className="h-5 w-5" />, onClick: () => openNewWork({ what: 'work_entry' }) },
    { label: 'Create knowledge map', icon: <Share2 className="h-5 w-5" />, onClick: () => openNewMap() },
    { label: 'Ask AI', icon: <Bot className="h-5 w-5" />, onClick: () => router.push('/ai') },
  ];
  return (
    <section aria-label="Quick actions" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {actions.map((a) => (
        <button
          key={a.label}
          type="button"
          disabled={!a.onClick}
          onClick={a.onClick}
          title={a.phase ? `${a.label} — arrives in Phase ${a.phase}` : a.label}
          className={cn(
            'flex items-center gap-2.5 rounded-xl border border-line bg-surface px-3 py-3 text-left text-sm transition',
            a.onClick ? 'text-ink hover:border-accent/50 hover:shadow-sm' : 'cursor-not-allowed text-muted',
          )}
        >
          <span className={cn('shrink-0', a.onClick ? 'text-accent' : 'text-muted')}>{a.icon}</span>
          <span className="min-w-0 flex-1 leading-tight">{a.label}</span>
          {a.phase && <PhaseBadge phase={a.phase} />}
        </button>
      ))}
      <input
        ref={pdfInput}
        type="file"
        accept=".pdf"
        className="hidden"
        onChange={async (e) => {
          const list = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (!list.length) return;
          toast('Uploading…');
          const ids = await uploadMany(list);
          await refresh();
          if (ids[0]) router.push(`/files/${ids[0]}`);
        }}
      />
    </section>
  );
}

function CollectionsSection({ view }: { view: 'cards' | 'list' }) {
  const act = useAction();
  const { data: collections, isPending } = useCollections();
  const { data: stats = {} } = useCollectionStats();
  const live = (collections ?? []).filter((c) => !c.archived_at);

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-serif text-xl text-ink">My Collections</h2>
        <div className="flex items-center gap-2">
          <Segmented
            label="Collection layout"
            value={view}
            onChange={(v) => act(() => api.saveSettings({ collections_view: v }))}
            options={[
              { id: 'cards', label: 'Cards', icon: <LayoutGrid className="h-4 w-4" /> },
              { id: 'list', label: 'List', icon: <List className="h-4 w-4" /> },
            ]}
          />
          <Button size="sm" variant="primary" onClick={() => openCollectionEditor()}>
            <Plus className="h-4 w-4" /> New
          </Button>
        </div>
      </div>

      {isPending ? (
        <Loading />
      ) : live.length === 0 ? (
        <EmptyState title="No collections yet" action={<Button variant="primary" onClick={() => openCollectionEditor()}>Create a collection</Button>}>
          Collections are flexible workspaces — one per research area, project or theme.
        </EmptyState>
      ) : view === 'cards' ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {live.map((c) => {
            const s = stats[c.id];
            const cover = safeUrl(c.cover_url);
            return (
              <Link
                key={c.id}
                href={`/collections/${c.id}`}
                className="group overflow-hidden rounded-2xl border border-line bg-surface shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="relative h-20" style={{ background: `linear-gradient(135deg, ${c.color}, ${c.color}cc)` }}>
                  {cover && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={cover} alt="" className="h-full w-full object-cover opacity-90" referrerPolicy="no-referrer" />
                  )}
                  <span className="absolute -bottom-5 left-4 flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface text-2xl shadow-sm">
                    {c.icon}
                  </span>
                </div>
                <div className="px-4 pb-4 pt-7">
                  <h3 className="truncate font-medium text-ink">{c.name}</h3>
                  <p className="mt-0.5 line-clamp-2 min-h-[2.5rem] text-sm text-muted">{c.description || 'No description yet.'}</p>
                  <p className="mt-2 text-xs text-muted">
                    {s?.pages ?? 0} {s?.pages === 1 ? 'page' : 'pages'} · {(s?.articles ?? 0) + (s?.files ?? 0)} articles & files
                    {s?.updated ? ` · updated ${timeAgo(s.updated)}` : ''}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="divide-y divide-line rounded-xl border border-line bg-surface">
          {live.map((c) => {
            const s = stats[c.id];
            return (
              <Link key={c.id} href={`/collections/${c.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
                <span className="h-8 w-1 rounded-full" style={{ background: c.color }} />
                <span className="text-xl">{c.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-ink">{c.name}</span>
                  {c.description && <span className="block truncate text-sm text-muted">{c.description}</span>}
                </span>
                <span className="shrink-0 text-xs text-muted">
                  {s?.pages ?? 0} pages · {(s?.articles ?? 0) + (s?.files ?? 0)} articles & files{s?.updated ? ` · ${timeAgo(s.updated)}` : ''}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}

function Widget({ id }: { id: string }) {
  const def = WIDGETS.find((w) => w.id === id);
  if (!def) return null;
  if (def.phase) {
    return (
      <WidgetCard title={def.label} badge={<PhaseBadge phase={def.phase} />}>
        <p className="px-2 py-3 text-sm text-muted">This widget fills in once Phase {def.phase} is built.</p>
      </WidgetCard>
    );
  }
  if (id === 'recent_pages') return <PagesWidget title={def.label} hook={useRecentPages} empty="Pages you open will appear here." />;
  if (id === 'recently_updated') return <PagesWidget title={def.label} hook={useUpdatedPages} empty="Nothing written yet." />;
  if (id === 'favorites') return <PagesWidget title={def.label} hook={useFavoritePages} empty="Star a page to pin it here." />;
  if (id === 'recent_captures') return <CapturesWidget title={def.label} />;
  if (id === 'recent_uploads') return <UploadsWidget title={def.label} />;
  if (id === 'to_read') return <ToReadWidget title={def.label} />;
  if (id === 'recent_meetings') return <MeetingsWidget title={def.label} />;
  if (id === 'daily_work') return <DailyWorkWidget title={def.label} />;
  if (id === 'followups') return <FollowupsWidget title={def.label} />;
  if (id === 'maps') return <MapsWidget title={def.label} />;
  if (id === 'ai_conversations') return <AiWidget title={def.label} />;
  return null;
}

function MeetingsWidget({ title }: { title: string }) {
  const { data = [], isPending } = useMeetings();
  return (
    <WidgetCard title={title}>
      {isPending ? (
        <Loading />
      ) : !data.length ? (
        <p className="px-2 py-3 text-sm text-muted">No meetings recorded yet.</p>
      ) : (
        data.slice(0, 6).map((m) => (
          <Link key={m.id} href={`/meetings/${m.id}`} className="flex items-center gap-2.5 rounded-lg px-2 py-2 text-sm hover:bg-surface-2">
            <span>🗓️</span>
            <span className="min-w-0 flex-1 truncate text-ink">{m.title}</span>
            <span className="shrink-0 text-xs text-muted">{journal.dayLabel(m.meeting_date, { day: 'numeric', month: 'short' })}</span>
          </Link>
        ))
      )}
    </WidgetCard>
  );
}

function DailyWorkWidget({ title }: { title: string }) {
  const today = journal.isoDay();
  const { data = [], isPending } = useEntries();
  const recent = data.filter((e) => e.entry_date >= journal.addDays(today, -6)).slice(0, 6);
  return (
    <WidgetCard title={title}>
      {isPending ? (
        <Loading />
      ) : !recent.length ? (
        <p className="px-2 py-3 text-sm text-muted">
          Nothing logged this week.{' '}
          <button type="button" className="text-accent underline" onClick={() => openNewWork({ what: 'work_entry' })}>
            Log an activity
          </button>
        </p>
      ) : (
        recent.map((e) => (
          <Link key={e.id} href={`/journal/${e.id}`} className="flex items-center gap-2.5 rounded-lg px-2 py-2 text-sm hover:bg-surface-2">
            <span>{e.type_icon ?? '🧰'}</span>
            <span className="min-w-0 flex-1 truncate text-ink">{e.title}</span>
            <span className="shrink-0 text-xs text-muted">{e.entry_date === today ? 'today' : journal.dayLabel(e.entry_date, { weekday: 'short' })}</span>
          </Link>
        ))
      )}
    </WidgetCard>
  );
}

function FollowupsWidget({ title }: { title: string }) {
  const { data = [], isPending } = useActions({ openOnly: true });
  return (
    <WidgetCard title={title}>
      {isPending ? (
        <Loading />
      ) : !data.length ? (
        <p className="px-2 py-3 text-sm text-muted">No open follow-ups.</p>
      ) : (
        <div className="px-1 pb-1">
          <ActionList actions={data.slice(0, 6)} showSource allowAdd={false} />
          {data.length > 6 && (
            <Link href="/journal?view=actions" className="mt-2 block px-1 text-xs text-accent hover:underline">
              See all {data.length}
            </Link>
          )}
        </div>
      )}
    </WidgetCard>
  );
}

function CapturesWidget({ title }: { title: string }) {
  const { data = [], isPending } = useRecentCaptures();
  return (
    <WidgetCard title={title}>
      {isPending ? (
        <Loading />
      ) : !data.length ? (
        <p className="px-2 py-3 text-sm text-muted">Nothing captured yet.</p>
      ) : (
        data.map((c) => (
          <Link key={c.id} href={`/inbox?item=${c.id}`} className="flex items-center gap-2.5 rounded-lg px-2 py-2 text-sm hover:bg-surface-2">
            <span>{CAPTURE_SOURCES.find((x) => x.id === c.source_type)?.icon}</span>
            <span className="min-w-0 flex-1 truncate text-ink">{c.title}</span>
            <span className="shrink-0 text-xs text-muted">{c.status === 'organized' ? 'organised' : timeAgo(c.created_at)}</span>
          </Link>
        ))
      )}
    </WidgetCard>
  );
}

function UploadsWidget({ title }: { title: string }) {
  const { data = [], isPending } = useRecentFiles();
  return (
    <WidgetCard title={title}>
      {isPending ? (
        <Loading />
      ) : !data.length ? (
        <p className="px-2 py-3 text-sm text-muted">No documents uploaded yet.</p>
      ) : (
        data.map((f) => (
          <Link key={f.id} href={`/files/${f.id}`} className="flex items-center gap-2.5 rounded-lg px-2 py-2 text-sm hover:bg-surface-2">
            <span>{fileIcon(f.extension)}</span>
            <span className="min-w-0 flex-1 truncate text-ink">{f.title}</span>
            <span className="shrink-0 text-xs text-muted">{timeAgo(f.created_at)}</span>
          </Link>
        ))
      )}
    </WidgetCard>
  );
}

function ToReadWidget({ title }: { title: string }) {
  const { data = [], isPending } = useToRead();
  return (
    <WidgetCard title={title}>
      {isPending ? (
        <Loading />
      ) : !data.length ? (
        <p className="px-2 py-3 text-sm text-muted">Your reading list is empty.</p>
      ) : (
        data.map((a) => (
          <Link key={a.id} href={`/articles/${a.id}`} className="block rounded-lg px-2 py-2 hover:bg-surface-2">
            <span className="flex items-start gap-2">
              <span className="min-w-0 flex-1 truncate text-sm text-ink">{a.title}</span>
              <ReadingBadge status={a.reading_status} />
            </span>
            <span className="block truncate text-xs text-muted">{authorLine(a.authors, 2)}</span>
          </Link>
        ))
      )}
    </WidgetCard>
  );
}

function PagesWidget({
  title,
  hook,
  empty,
}: {
  title: string;
  hook: () => { data?: PageRow[]; isPending: boolean };
  empty: string;
}) {
  const { data, isPending } = hook();
  return (
    <WidgetCard title={title}>
      {isPending ? (
        <Loading />
      ) : !data?.length ? (
        <p className="px-2 py-3 text-sm text-muted">{empty}</p>
      ) : (
        data.map((p) => <PageLink key={p.id} page={p} />)
      )}
    </WidgetCard>
  );
}

function WidgetCard({ title, badge, children }: { title: string; badge?: ReactNode; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-3 shadow-sm">
      <div className="mb-1 flex items-center justify-between px-2 pt-1">
        <h3 className="text-sm font-semibold text-ink">{title}</h3>
        {badge}
      </div>
      {children}
    </div>
  );
}

function CustomizeWidgets({ order, hidden, onClose }: { order: string[]; hidden: string[]; onClose: () => void }) {
  const act = useAction();
  const [o, setO] = useState(order);
  const [h, setH] = useState(hidden);
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= o.length) return;
    const next = [...o];
    [next[i], next[j]] = [next[j], next[i]];
    setO(next);
  };
  return (
    <Modal
      title="Customize dashboard"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={async () => {
              if (await act(() => api.saveSettings({ dashboard: { order: o, hidden: h } }), 'Dashboard saved')) onClose();
            }}
          >
            Save
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-muted">Show, hide and reorder widgets. Widgets marked with a phase show a placeholder until that phase is built.</p>
      <ul className="space-y-1">
        {o.map((id, i) => {
          const w = WIDGETS.find((x) => x.id === id);
          if (!w) return null;
          const shown = !h.includes(id);
          return (
            <li key={id} className="flex items-center gap-2 rounded-lg border border-line px-2 py-1.5">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--accent)]"
                checked={shown}
                onChange={() => setH(shown ? [...h, id] : h.filter((x) => x !== id))}
                aria-label={`Show ${w.label}`}
              />
              <span className="flex-1 text-sm">{w.label}</span>
              {w.phase && <PhaseBadge phase={w.phase} />}
              <button type="button" className="rounded p-1 text-muted hover:bg-surface-2" onClick={() => move(i, -1)} aria-label="Move up">
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button type="button" className="rounded p-1 text-muted hover:bg-surface-2" onClick={() => move(i, 1)} aria-label="Move down">
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

function MapsWidget({ title }: { title: string }) {
  const { data = [], isPending } = useMaps();
  return (
    <WidgetCard title={title}>
      {isPending ? (
        <Loading />
      ) : !data.length ? (
        <p className="px-2 py-3 text-sm text-muted">
          No maps yet.{' '}
          <button type="button" className="text-accent underline" onClick={() => openNewMap()}>
            Create one
          </button>
        </p>
      ) : (
        data.slice(0, 6).map((m) => (
          <Link key={m.id} href={`/maps/${m.id}`} className="flex items-center gap-2.5 rounded-lg px-2 py-2 text-sm hover:bg-surface-2">
            <span>{m.icon}</span>
            <span className="min-w-0 flex-1 truncate text-ink">{m.title}</span>
            <span className="shrink-0 text-xs text-muted">{m.node_count} items · {timeAgo(m.updated_at)}</span>
          </Link>
        ))
      )}
    </WidgetCard>
  );
}

function AiWidget({ title }: { title: string }) {
  const { data = [], isPending } = useConversations();
  return (
    <WidgetCard title={title}>
      {isPending ? (
        <Loading />
      ) : !data.length ? (
        <p className="px-2 py-3 text-sm text-muted">
          No conversations yet.{' '}
          <Link href="/ai" className="text-accent underline">
            Ask AI
          </Link>
        </p>
      ) : (
        data.slice(0, 6).map((c) => (
          <Link key={c.id} href={`/ai?c=${c.id}`} className="flex items-center gap-2.5 rounded-lg px-2 py-2 text-sm hover:bg-surface-2">
            <span>💬</span>
            <span className="min-w-0 flex-1 truncate text-ink">{c.title}</span>
            <span className="shrink-0 text-xs text-muted">{timeAgo(c.updated_at)}</span>
          </Link>
        ))
      )}
    </WidgetCard>
  );
}
