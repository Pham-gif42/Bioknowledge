'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Archive, BookmarkPlus, Bot, CopyPlus, Link2, Plus, RotateCcw, Star, Trash2, X } from 'lucide-react';
import { AutoTextarea, Button, EmptyState, IconButton, Input, Loading, Menu, PhaseBadge } from '../ui';
import { AutoSaveText, ItemCollections } from '../shared';
import { TagRow } from '../pages/TagRow';
import { ActionList } from './ActionList';
import { LinkedItems } from './LinkedItems';
import { HighlightsPanel, KeywordsPanel } from '../knowledge/KnowledgeSettings';
import { AskAiButton } from '../ai/AiActions';
import { useAction, useActions, useActivityTypes, useEntry } from '@/lib/hooks';
import * as api from '@/lib/api';
import * as journal from '@/lib/journal';
import { confirmAction, openMoveDialog, openSaveInsight, promptText, setSaveState, toast } from '@/lib/store';
import { WORK_FIELDS, WORK_STATUSES } from '@/lib/constants';
import { cn, errorMessage, formatDate } from '@/lib/utils';
import type { CustomField, WorkEntry, WorkStatus } from '@/lib/types';

export function WorkEntryView({ id }: { id: string }) {
  const { data: entry, isPending } = useEntry(id);
  const opened = useRef(false);
  useEffect(() => {
    if (entry && !opened.current) {
      opened.current = true;
      api.markOpened(id).catch(() => {});
    }
  }, [entry, id]);
  if (isPending) return <Loading />;
  if (!entry)
    return (
      <div className="mx-auto max-w-xl p-6">
        <EmptyState title="Work entry not found">It may have been permanently deleted.</EmptyState>
      </div>
    );
  return <EntryBody e={entry} />;
}

function EntryBody({ e }: { e: WorkEntry }) {
  const router = useRouter();
  const act = useAction();
  const qc = useQueryClient();
  const { data: types = [] } = useActivityTypes();
  const { data: actions = [] } = useActions({ sourceId: e.id });
  const href = typeof window !== 'undefined' ? `${window.location.origin}/journal/${e.id}` : `/journal/${e.id}`;
  const citation = `${e.title} (work journal, ${journal.dayLabel(e.entry_date, { day: 'numeric', month: 'short', year: 'numeric' })})`;

  const save = async (patch: journal.EntryFields) => {
    await journal.updateEntry(e.id, patch);
    qc.setQueryData<WorkEntry | null>(['entry', e.id], (old) => (old ? ({ ...old, ...patch } as WorkEntry) : old));
  };

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-6">
      <div className="mb-3 flex items-center gap-2 text-sm text-muted">
        <Link href="/journal" className="hover:text-ink">
          Work Journal
        </Link>
        <span>›</span>
        <span>{journal.dayLabel(e.entry_date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
      </div>
      {e.deleted_at && (
        <div className="mb-4 flex items-center gap-3 rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm">
          <span className="flex-1">This entry is in the trash.</span>
          <Button size="sm" onClick={() => act(() => api.restoreItem(e.id), 'Restored')}>
            <RotateCcw className="h-4 w-4" /> Restore
          </Button>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-[1fr_300px]">
        <div className="min-w-0 space-y-6">
          <header className="space-y-3">
            <div className="flex items-start gap-2">
              <TitleField id={e.id} value={e.title} />
              <IconButton label={e.is_favorite ? 'Remove from favorites' : 'Add to favorites'} onClick={() => act(() => api.updateItem(e.id, { is_favorite: !e.is_favorite }))}>
                <Star className={cn('h-4 w-4', e.is_favorite && 'fill-current text-amber-500')} />
              </IconButton>
              <Menu
                label="Entry options"
                items={[
                  { label: 'Link to collection…', icon: <Link2 className="h-4 w-4" />, onClick: () => openMoveDialog({ pageId: e.id, title: e.title, itemType: 'work_entry' }) },
                  {
                    label: 'Save as template',
                    icon: <CopyPlus className="h-4 w-4" />,
                    onClick: async () => {
                      const name = await promptText({ title: 'Save as template', label: 'Template name', initial: e.type_name ?? e.title, confirm: 'Save template' });
                      if (name) act(() => journal.saveTemplate(name, 'work_entry', journal.templateFromEntry(e)), 'Template saved');
                    },
                  },
                  e.archived_at
                    ? { label: 'Unarchive', icon: <RotateCcw className="h-4 w-4" />, onClick: () => act(() => api.archiveItem(e.id, false), 'Unarchived') }
                    : { label: 'Archive', icon: <Archive className="h-4 w-4" />, onClick: () => act(() => api.archiveItem(e.id, true), 'Archived') },
                  'sep',
                  {
                    label: 'Move to trash',
                    icon: <Trash2 className="h-4 w-4" />,
                    danger: true,
                    onClick: async () => {
                      if (await confirmAction({ title: 'Move this entry to the trash?', message: 'You can restore it from Archive & Trash.', confirm: 'Move to trash', danger: true }))
                        if (await act(() => api.trashItem(e.id), 'Moved to trash')) router.push('/journal');
                    },
                  },
                ]}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input type="date" value={e.entry_date} onChange={(ev) => ev.target.value && act(() => save({ entry_date: ev.target.value }))} className="h-9 w-auto" aria-label="Date" />
              <select
                value={e.activity_type_id ?? ''}
                onChange={(ev) => act(() => save({ activity_type_id: ev.target.value || null }))}
                className="h-9 rounded-lg border border-line bg-surface px-2 text-sm"
                aria-label="Activity type"
              >
                <option value="">No type</option>
                {types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.icon} {t.name}
                  </option>
                ))}
              </select>
              <select
                value={e.status}
                onChange={(ev) => act(() => save({ status: ev.target.value as WorkStatus }))}
                className="h-9 rounded-lg border border-line bg-surface px-2 text-sm"
                aria-label="Status"
              >
                {WORK_STATUSES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <TagRow itemId={e.id} />
          </header>

          {WORK_FIELDS.map((f) => (
            <Section
              key={f.key}
              title={f.label}
              action={
                'insight' in f && f.insight && String(e[f.key] ?? '').trim() ? (
                  <button
                    type="button"
                    onClick={() =>
                      openSaveInsight({
                        text: String(e[f.key]),
                        sourceId: e.id,
                        citation,
                        href,
                        suggestedTitle: `${f.label}: ${e.title}`,
                      })
                    }
                    className="inline-flex items-center gap-1 text-xs text-accent hover:underline"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" /> Save to knowledge
                  </button>
                ) : null
              }
            >
              <AutoSaveText label={f.label} value={String(e[f.key] ?? '')} placeholder={f.hint} onSave={(v) => save({ [f.key]: v } as journal.EntryFields)} />
            </Section>
          ))}

          <CustomFields fields={e.custom_fields ?? []} onSave={(custom_fields) => save({ custom_fields })} />

          <Section title="Follow-up actions">
            <ActionList actions={actions} sourceId={e.id} />
          </Section>
        </div>

        <aside className="space-y-5">
          <Card title="Collections">
            <ItemCollections itemId={e.id} title={e.title} itemType="work_entry" />
          </Card>
          <Card title="Keywords">
            <KeywordsPanel itemId={e.id} itemType="work_entry" title={e.title} />
          </Card>
          <Card title="Knowledge Highlights">
            <HighlightsPanel itemId={e.id} itemType="work_entry" title={e.title} />
          </Card>
          <Card title="Related articles, pages & attachments">
            <LinkedItems itemId={e.id} />
          </Card>
          <Card title="Details">
            <p className="text-sm text-muted">Created {formatDate(e.created_at, true)}</p>
            <p className="text-sm text-muted">Modified {formatDate(e.updated_at, true)}</p>
          </Card>
          <AskAiButton id={e.id} title={e.title} type="work_entry" label="Ask AI about this activity" />
        </aside>
      </div>
    </div>
  );
}

/** Title that saves as you type (shared by entries and meetings). */
export function TitleField({ id, value }: { id: string; value: string }) {
  const [title, setTitle] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const qc = useQueryClient();
  const commit = async (v: string) => {
    setSaveState('saving');
    try {
      await api.updateItem(id, { title: v.trim() || 'Untitled' });
      setSaveState('saved');
      qc.invalidateQueries({ refetchType: 'none' });
    } catch (err) {
      setSaveState('error');
      toast(errorMessage(err), 'error');
    }
  };
  return (
    <AutoTextarea
      value={title}
      aria-label="Title"
      onChange={(ev) => {
        const v = ev.target.value.replace(/\n/g, ' ');
        setTitle(v);
        setSaveState('unsaved');
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => commit(v), 700);
      }}
      className="flex-1 bg-transparent font-serif text-2xl leading-snug text-ink focus:outline-none sm:text-3xl"
    />
  );
}

function CustomFields({ fields, onSave }: { fields: CustomField[]; onSave: (f: CustomField[]) => Promise<void> }) {
  const [list, setList] = useState<CustomField[]>(fields);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const persist = (next: CustomField[], delay = 700) => {
    setList(next);
    setSaveState('unsaved');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setSaveState('saving');
      try {
        await onSave(next);
        setSaveState('saved');
      } catch (err) {
        setSaveState('error');
        toast(errorMessage(err), 'error');
      }
    }, delay);
  };
  return (
    <Section
      title="Custom fields"
      action={
        <button
          type="button"
          className="inline-flex items-center gap-1 text-xs text-accent hover:underline"
          onClick={async () => {
            const label = await promptText({ title: 'Add a custom field', label: 'Field name', placeholder: 'e.g. Instrument, Batch number', confirm: 'Add' });
            if (label) persist([...list, { label, value: '' }], 0);
          }}
        >
          <Plus className="h-3.5 w-3.5" /> Add field
        </button>
      }
    >
      {list.length === 0 ? (
        <p className="text-sm text-muted">Add your own fields (instrument, sample ID, batch…). Saving this entry as a template keeps them.</p>
      ) : (
        <div className="space-y-2">
          {list.map((f, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-36 shrink-0 truncate text-sm font-medium text-ink">{f.label}</span>
              <Input value={f.value} onChange={(ev) => persist(list.map((x, j) => (j === i ? { ...x, value: ev.target.value } : x)))} className="h-9" aria-label={f.label} />
              <button type="button" className="rounded p-1 text-muted hover:bg-surface-2" aria-label={`Remove ${f.label}`} onClick={() => persist(list.filter((_, j) => j !== i), 0)}>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="mb-1.5 flex items-center gap-2">
        <h2 className="flex-1 text-xs font-semibold uppercase tracking-wide text-muted">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{title}</h3>
      {children}
    </div>
  );
}
