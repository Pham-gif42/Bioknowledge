'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button, Input } from '../ui';
import { useAction } from '@/lib/hooks';
import * as journal from '@/lib/journal';
import { ACTION_STATUSES, PRIORITIES } from '@/lib/constants';
import { cn } from '@/lib/utils';
import type { ActionItem, ActionStatus, Priority } from '@/lib/types';

const today = () => journal.isoDay();

/** Follow-up actions: add, tick off, edit due date / priority / owner. */
export function ActionList({
  actions,
  sourceId,
  showSource = false,
  allowAdd = true,
}: {
  actions: ActionItem[];
  sourceId?: string;
  showSource?: boolean;
  allowAdd?: boolean;
}) {
  const act = useAction();
  const [desc, setDesc] = useState('');
  const [due, setDue] = useState('');
  const [who, setWho] = useState('');
  const [priority, setPriority] = useState<Priority>('normal');

  async function add() {
    if (!desc.trim()) return;
    const ok = await act(() =>
      journal.addAction({ description: desc.trim(), due_date: due || null, responsible: who.trim(), priority, source_item_id: sourceId ?? null }),
    );
    if (ok) {
      setDesc('');
      setDue('');
      setWho('');
      setPriority('normal');
    }
  }

  return (
    <div className="space-y-2">
      {actions.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {actions.map((a) => {
            const overdue = a.due_date && a.due_date < today() && (a.status === 'open' || a.status === 'in_progress');
            const done = a.status === 'done' || a.status === 'cancelled';
            return (
              <li key={a.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[var(--accent)]"
                  checked={a.status === 'done'}
                  onChange={() => act(() => journal.updateAction(a.id, { status: a.status === 'done' ? 'open' : 'done' }))}
                  aria-label={a.status === 'done' ? 'Mark as open' : 'Mark as done'}
                />
                <span className={cn('min-w-0 flex-1 text-sm', done ? 'text-muted line-through' : 'text-ink')}>
                  {a.description}
                  {showSource && a.source && (
                    <Link href={a.source.item_type === 'meeting' ? `/meetings/${a.source.id}` : `/journal/${a.source.id}`} className="ml-2 text-xs text-accent hover:underline">
                      {a.source.title}
                    </Link>
                  )}
                </span>
                {a.priority === 'high' && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] text-rose-800 dark:bg-rose-950 dark:text-rose-200">High</span>}
                {a.responsible && <span className="text-xs text-muted">{a.responsible}</span>}
                <input
                  type="date"
                  value={a.due_date ?? ''}
                  onChange={(e) => act(() => journal.updateAction(a.id, { due_date: e.target.value || null }))}
                  className={cn('h-8 rounded-md border border-line bg-surface px-1.5 text-xs', overdue ? 'text-danger' : 'text-muted')}
                  aria-label="Due date"
                />
                <select
                  value={a.status}
                  onChange={(e) => act(() => journal.updateAction(a.id, { status: e.target.value as ActionStatus }))}
                  className="h-8 rounded-md border border-line bg-surface px-1.5 text-xs"
                  aria-label="Status"
                >
                  {ACTION_STATUSES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <button type="button" className="rounded p-1 text-muted hover:bg-surface-2" aria-label="Delete action" onClick={() => act(() => journal.deleteAction(a.id))}>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {allowAdd && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <Input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Add a follow-up action…" className="h-9 min-w-48 flex-1" />
          <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} className="h-9 w-auto" aria-label="Due date" />
          <Input value={who} onChange={(e) => setWho(e.target.value)} placeholder="Who (optional)" className="h-9 w-32" />
          <select value={priority} onChange={(e) => setPriority(e.target.value as Priority)} className="h-9 rounded-lg border border-line bg-surface px-2 text-sm" aria-label="Priority">
            {PRIORITIES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          <Button type="submit" size="sm" disabled={!desc.trim()}>
            <Plus className="h-4 w-4" /> Add
          </Button>
        </form>
      )}
    </div>
  );
}
