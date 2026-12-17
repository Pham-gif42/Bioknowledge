'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Library, Plus, Unlink, Users } from 'lucide-react';
import { Button, EmptyState, Loading, Menu } from '../ui';
import { useAction, useCollectionItems } from '@/lib/hooks';
import * as api from '@/lib/api';
import * as docs from '@/lib/docs';
import { sb } from '@/lib/supabase/client';
import * as journal from '@/lib/journal';
import { openNewWork, pickItem } from '@/lib/store';
import { WORK_STATUSES } from '@/lib/constants';
import { cn } from '@/lib/utils';
import type { Collection, Meeting, WorkEntry } from '@/lib/types';

/** Work entries and meetings linked to a collection. */
export function ActivitiesTab({ collection }: { collection: Collection }) {
  const act = useAction();
  const { data: entryLinks, isPending: p1 } = useCollectionItems(collection.id, 'work_entry');
  const { data: meetingLinks, isPending: p2 } = useCollectionItems(collection.id, 'meeting');
  const entryIds = useMemo(() => (entryLinks ?? []).map((l) => l.itemId), [entryLinks]);
  const meetingIds = useMemo(() => (meetingLinks ?? []).map((l) => l.itemId), [meetingLinks]);
  const membership = useMemo(
    () => Object.fromEntries([...(entryLinks ?? []), ...(meetingLinks ?? [])].map((l) => [l.itemId, l.membershipId])),
    [entryLinks, meetingLinks],
  );

  const { data: entries = [] } = useQuery({
    queryKey: ['collection-entries', entryIds],
    queryFn: async () => (entryIds.length ? ((await sb().from('v_work_entries').select('*').in('id', entryIds)).data as WorkEntry[]) ?? [] : []),
  });
  const { data: meetings = [] } = useQuery({
    queryKey: ['collection-meetings', meetingIds],
    queryFn: async () => (meetingIds.length ? ((await sb().from('v_meetings').select('*').in('id', meetingIds)).data as Meeting[]) ?? [] : []),
  });

  const rows = [
    ...entries.map((e) => ({ id: e.id, href: `/journal/${e.id}`, title: e.title, date: e.entry_date, icon: e.type_icon ?? '🧰', status: e.status, sub: e.type_name ?? 'Activity' })),
    ...meetings.map((m) => ({ id: m.id, href: `/meetings/${m.id}`, title: m.title, date: m.meeting_date, icon: '🗓️', status: null, sub: m.participants.join(', ') || 'Meeting' })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  async function linkExisting() {
    const item = await pickItem({ title: 'Link a work entry or meeting', types: ['work_entry', 'meeting'], exclude: [...entryIds, ...meetingIds] });
    if (item) act(() => docs.placeInKindTab(item.id, collection.id, 'activities'), 'Linked');
  }

  if (p1 || p2) return <Loading />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex-1 text-sm text-muted">Work Journal entries and meetings related to this collection.</p>
        <Button size="sm" onClick={linkExisting}>
          <Library className="h-4 w-4" /> Link existing
        </Button>
        <Button size="sm" onClick={() => openNewWork({ what: 'meeting', collectionId: collection.id })}>
          <Users className="h-4 w-4" /> Meeting
        </Button>
        <Button size="sm" variant="primary" onClick={() => openNewWork({ what: 'work_entry', collectionId: collection.id })}>
          <Plus className="h-4 w-4" /> Activity
        </Button>
      </div>
      {rows.length === 0 ? (
        <EmptyState title="No activities linked yet">Log work or meetings here — they also appear in your Work Journal.</EmptyState>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {rows.map((r) => {
            const st = WORK_STATUSES.find((s) => s.id === r.status);
            return (
              <li key={r.id} className="flex items-center gap-1 pr-1">
                <Link href={r.href} className="flex min-w-0 flex-1 items-start gap-3 px-4 py-3 hover:bg-surface-2">
                  <span className="text-lg">{r.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-medium text-ink">{r.title}</span>
                      {st && <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11px]', st.tone)}>{st.label}</span>}
                    </span>
                    <span className="block truncate text-sm text-muted">
                      {journal.dayLabel(r.date)} · {r.sub}
                    </span>
                  </span>
                </Link>
                <Menu
                  label="Options"
                  items={[{ label: 'Remove from this collection', icon: <Unlink className="h-4 w-4" />, onClick: () => act(() => api.removeMembership(membership[r.id]), 'Removed — still in the Work Journal') }]}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
