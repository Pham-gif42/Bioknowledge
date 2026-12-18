'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Archive, BookmarkPlus, Bot, ChevronDown, CopyPlus, Link2, RotateCcw, Star, Trash2 } from 'lucide-react';
import { Button, EmptyState, IconButton, Input, Loading, Menu, PhaseBadge } from '../ui';
import { AutoSaveText, ItemCollections } from '../shared';
import { TagRow } from '../pages/TagRow';
import { ActionList } from './ActionList';
import { LinkedItems } from './LinkedItems';
import { HighlightsPanel, KeywordsPanel } from '../knowledge/KnowledgeSettings';
import { AskAiButton, MeetingAiNotes } from '../ai/AiActions';
import { PeopleInput } from './JournalDialogs';
import { Card, Section, TitleField } from './WorkEntryView';
import { useAction, useActions, useMeeting } from '@/lib/hooks';
import * as api from '@/lib/api';
import * as journal from '@/lib/journal';
import { confirmAction, openMoveDialog, openSaveInsight, promptText, setSaveState, toast } from '@/lib/store';
import { MEETING_FIELDS } from '@/lib/constants';
import { cn, errorMessage, formatDate } from '@/lib/utils';
import type { Meeting } from '@/lib/types';

export function MeetingView({ id }: { id: string }) {
  const { data: meeting, isPending } = useMeeting(id);
  const opened = useRef(false);
  useEffect(() => {
    if (meeting && !opened.current) {
      opened.current = true;
      api.markOpened(id).catch(() => {});
    }
  }, [meeting, id]);
  if (isPending) return <Loading />;
  if (!meeting)
    return (
      <div className="mx-auto max-w-xl p-6">
        <EmptyState title="Meeting not found">It may have been permanently deleted.</EmptyState>
      </div>
    );
  return <MeetingBody m={meeting} />;
}

function MeetingBody({ m }: { m: Meeting }) {
  const router = useRouter();
  const act = useAction();
  const qc = useQueryClient();
  const { data: actions = [] } = useActions({ sourceId: m.id });
  const [showTranscript, setShowTranscript] = useState(!m.discussion && !m.key_takeaways);
  const [people, setPeople] = useState(m.participants);
  const href = typeof window !== 'undefined' ? `${window.location.origin}/meetings/${m.id}` : `/meetings/${m.id}`;
  const citation = `${m.title} (meeting, ${journal.dayLabel(m.meeting_date, { day: 'numeric', month: 'short', year: 'numeric' })})`;

  const save = async (patch: journal.MeetingFields) => {
    await journal.updateMeeting(m.id, patch);
    qc.setQueryData<Meeting | null>(['meeting', m.id], (old) => (old ? ({ ...old, ...patch } as Meeting) : old));
  };
  const savePeople = async (list: string[]) => {
    setPeople(list);
    setSaveState('saving');
    try {
      await save({ participants: list });
      setSaveState('saved');
    } catch (e) {
      setSaveState('error');
      toast(errorMessage(e), 'error');
    }
  };
  const takeaways = m.key_takeaways
    .split('\n')
    .map((l) => l.replace(/^\s*[-•*]\s*/, '').trim())
    .filter(Boolean);

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-6">
      <div className="mb-3 flex items-center gap-2 text-sm text-muted">
        <Link href="/journal" className="hover:text-ink">
          Work Journal
        </Link>
        <span>›</span>
        <span>Meeting</span>
      </div>
      {m.deleted_at && (
        <div className="mb-4 flex items-center gap-3 rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm">
          <span className="flex-1">This meeting is in the trash.</span>
          <Button size="sm" onClick={() => act(() => api.restoreItem(m.id), 'Restored')}>
            <RotateCcw className="h-4 w-4" /> Restore
          </Button>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-[1fr_300px]">
        <div className="min-w-0 space-y-6">
          <header className="space-y-3">
            <div className="flex items-start gap-2">
              <span className="pt-1 text-2xl">🗓️</span>
              <TitleField id={m.id} value={m.title} />
              <IconButton label={m.is_favorite ? 'Remove from favorites' : 'Add to favorites'} onClick={() => act(() => api.updateItem(m.id, { is_favorite: !m.is_favorite }))}>
                <Star className={cn('h-4 w-4', m.is_favorite && 'fill-current text-amber-500')} />
              </IconButton>
              <Menu
                label="Meeting options"
                items={[
                  { label: 'Link to collection…', icon: <Link2 className="h-4 w-4" />, onClick: () => openMoveDialog({ pageId: m.id, title: m.title, itemType: 'meeting' }) },
                  {
                    label: 'Save as template',
                    icon: <CopyPlus className="h-4 w-4" />,
                    onClick: async () => {
                      const name = await promptText({ title: 'Save as meeting template', label: 'Template name', initial: m.title, confirm: 'Save template' });
                      if (name)
                        act(() => journal.saveTemplate(name, 'meeting', { objective: m.objective, participants: m.participants, discussion: '' }), 'Template saved');
                    },
                  },
                  m.archived_at
                    ? { label: 'Unarchive', icon: <RotateCcw className="h-4 w-4" />, onClick: () => act(() => api.archiveItem(m.id, false), 'Unarchived') }
                    : { label: 'Archive', icon: <Archive className="h-4 w-4" />, onClick: () => act(() => api.archiveItem(m.id, true), 'Archived') },
                  'sep',
                  {
                    label: 'Move to trash',
                    icon: <Trash2 className="h-4 w-4" />,
                    danger: true,
                    onClick: async () => {
                      if (await confirmAction({ title: 'Move this meeting to the trash?', message: 'You can restore it from Archive & Trash.', confirm: 'Move to trash', danger: true }))
                        if (await act(() => api.trashItem(m.id), 'Moved to trash')) router.push('/journal');
                    },
                  },
                ]}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input type="date" value={m.meeting_date} onChange={(e) => e.target.value && act(() => save({ meeting_date: e.target.value }))} className="h-9 w-auto" aria-label="Date" />
              <Input type="time" defaultValue={m.start_time} onBlur={(e) => e.target.value !== m.start_time && act(() => save({ start_time: e.target.value }))} className="h-9 w-auto" aria-label="Time" />
            </div>
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Participants</p>
              <PeopleInput value={people} onChange={savePeople} />
            </div>
            <TagRow itemId={m.id} />
          </header>

          <section className="rounded-xl border border-line bg-surface">
            <button type="button" onClick={() => setShowTranscript((s) => !s)} className="flex w-full items-center gap-2 px-4 py-3 text-left">
              <span className="flex-1 text-xs font-semibold uppercase tracking-wide text-muted">
                Original transcript {m.transcript ? `(${m.transcript.length.toLocaleString()} characters)` : ''}
              </span>
              <ChevronDown className={cn('h-4 w-4 text-muted transition-transform', showTranscript && 'rotate-180')} />
            </button>
            {showTranscript && (
              <div className="space-y-2 px-4 pb-4">
                <p className="text-xs text-muted">Paste only transcripts you are authorised to keep. The original is stored as pasted and never rewritten.</p>
                <AutoSaveText label="Transcript" value={m.transcript} onSave={(v) => save({ transcript: v })} placeholder="Paste the transcript here…" className="min-h-40 font-mono text-xs" />
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-line px-3 py-2 text-sm text-muted">
                  <span className="flex-1">AI can draft structured notes from the transcript — only from what is actually said. You review before anything is saved.</span>
                  <MeetingAiNotes meeting={m} />
                </div>
              </div>
            )}
          </section>

          {MEETING_FIELDS.map((f) => (
            <Section
              key={f.key}
              title={f.label}
              action={
                'insight' in f && f.insight && f.key !== 'key_takeaways' && String(m[f.key] ?? '').trim() ? (
                  <button
                    type="button"
                    onClick={() => openSaveInsight({ text: String(m[f.key]), sourceId: m.id, citation, href, suggestedTitle: `${f.label}: ${m.title}` })}
                    className="inline-flex items-center gap-1 text-xs text-accent hover:underline"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" /> Save to knowledge
                  </button>
                ) : null
              }
            >
              <AutoSaveText label={f.label} value={String(m[f.key] ?? '')} placeholder={f.hint} onSave={(v) => save({ [f.key]: v } as journal.MeetingFields)} />
              {f.key === 'key_takeaways' && takeaways.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {takeaways.map((t, i) => (
                    <li key={i} className="flex items-start gap-2 rounded-lg bg-surface-2 px-3 py-2 text-sm">
                      <span className="flex-1 text-ink">{t}</span>
                      <button
                        type="button"
                        onClick={() => openSaveInsight({ text: t, sourceId: m.id, citation, href, suggestedTitle: t.slice(0, 70) })}
                        className="inline-flex shrink-0 items-center gap-1 text-xs text-accent hover:underline"
                      >
                        <BookmarkPlus className="h-3.5 w-3.5" /> Save
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          ))}

          <Section title="Action items">
            <p className="mb-2 text-xs text-muted">Record only owners and deadlines that were actually agreed.</p>
            <ActionList actions={actions} sourceId={m.id} />
          </Section>
        </div>

        <aside className="space-y-5">
          <Card title="Collections">
            <ItemCollections itemId={m.id} title={m.title} itemType="meeting" />
          </Card>
          <Card title="Keywords">
            <KeywordsPanel itemId={m.id} itemType="meeting" title={m.title} />
          </Card>
          <Card title="Knowledge Highlights">
            <HighlightsPanel itemId={m.id} itemType="meeting" title={m.title} />
          </Card>
          <Card title="Attachments & related knowledge">
            <LinkedItems itemId={m.id} />
          </Card>
          <AskAiButton id={m.id} title={m.title} type="meeting" label="Ask AI about this meeting" />
          <Card title="Details">
            <p className="text-sm text-muted">Created {formatDate(m.created_at, true)}</p>
            <p className="text-sm text-muted">Modified {formatDate(m.updated_at, true)}</p>
          </Card>
        </aside>
      </div>
    </div>
  );
}
