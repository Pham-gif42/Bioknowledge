'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Check, Library, X } from 'lucide-react';
import { Button, Field, Input, Modal, Segmented, Textarea } from '../ui';
import { useActivityTypes, useCollections, useRefresh, useTemplates } from '@/lib/hooks';
import * as journal from '@/lib/journal';
import { closeDialog, pickItem, toast } from '@/lib/store';
import { cn, errorMessage } from '@/lib/utils';
import type { CustomField } from '@/lib/types';

const selectCls = 'h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm';

/** Create a work entry or a meeting, optionally from a template. */
export function NewWorkDialog({ what, collectionId: initialCollection, date }: { what: 'work_entry' | 'meeting'; collectionId?: string; date?: string }) {
  const router = useRouter();
  const refresh = useRefresh();
  const { data: types = [] } = useActivityTypes();
  const { data: collections = [] } = useCollections();
  const { data: templates = [] } = useTemplates(what);
  const [title, setTitle] = useState('');
  const [day, setDay] = useState(date ?? journal.isoDay());
  const [time, setTime] = useState('');
  const [typeId, setTypeId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [collectionId, setCollectionId] = useState(initialCollection ?? '');
  const [busy, setBusy] = useState(false);
  const isMeeting = what === 'meeting';

  // Meetings default to the "Meeting" activity type in lists; entries default to the first type.
  useEffect(() => {
    if (!typeId && types.length && !isMeeting) setTypeId(types[0].id);
  }, [types, typeId, isMeeting]);

  async function create() {
    setBusy(true);
    try {
      const tpl = templates.find((t) => t.id === templateId)?.data ?? {};
      let id: string;
      if (isMeeting) {
        id = await journal.createMeeting(
          title,
          {
            meeting_date: day,
            start_time: time,
            objective: String(tpl.objective ?? ''),
            discussion: String(tpl.discussion ?? ''),
            participants: Array.isArray(tpl.participants) ? (tpl.participants as string[]) : [],
          },
          collectionId || null,
        );
      } else {
        id = await journal.createEntry(
          title,
          {
            entry_date: day,
            activity_type_id: (tpl.activity_type_id as string | undefined) || typeId || null,
            objective: String(tpl.objective ?? ''),
            notes: String(tpl.notes ?? ''),
            custom_fields: Array.isArray(tpl.custom_fields) ? (tpl.custom_fields as CustomField[]) : [],
            status: day > journal.isoDay() ? 'planned' : 'ongoing',
          },
          collectionId || null,
        );
      }
      await refresh();
      closeDialog();
      router.push(isMeeting ? `/meetings/${id}` : `/journal/${id}`);
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={isMeeting ? 'New meeting' : 'New work activity'}
      onClose={closeDialog}
      footer={
        <>
          <Button variant="ghost" onClick={closeDialog}>
            Cancel
          </Button>
          <Button variant="primary" onClick={create} disabled={busy}>
            {busy ? 'Creating…' : 'Create'}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          create();
        }}
      >
        <Field label={isMeeting ? 'Meeting title' : 'Activity title'}>
          <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder={isMeeting ? 'e.g. Weekly vector sync' : 'e.g. Calibrated the liquid handler'} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date">
            <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} required />
          </Field>
          {isMeeting ? (
            <Field label="Time (optional)">
              <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </Field>
          ) : (
            <Field label="Activity type">
              <select value={typeId} onChange={(e) => setTypeId(e.target.value)} className={selectCls}>
                <option value="">No type</option>
                {types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.icon} {t.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
        {templates.length > 0 && (
          <Field label="Start from a template" hint="Optional.">
            <select value={templateId} onChange={(e) => setTemplateId(e.target.value)} className={selectCls}>
              <option value="">Blank</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Associated collection" hint="Optional. It appears in that collection’s Activities tab.">
          <select value={collectionId} onChange={(e) => setCollectionId(e.target.value)} className={selectCls}>
            <option value="">None</option>
            {collections
              .filter((c) => !c.archived_at)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.name}
                </option>
              ))}
          </select>
        </Field>
      </form>
    </Modal>
  );
}

/**
 * Save a finding / decision / takeaway as permanent knowledge — as a new
 * page in one or more collections, or appended to an existing page. The
 * page links back to where the insight came from.
 */
export function SaveInsightDialog({
  text: initialText,
  sourceId,
  citation,
  href,
  suggestedTitle,
}: {
  text: string;
  sourceId: string;
  citation: string;
  href: string;
  suggestedTitle: string;
}) {
  const router = useRouter();
  const refresh = useRefresh();
  const { data: collections = [] } = useCollections();
  const [mode, setMode] = useState<'new' | 'append'>('new');
  const [text, setText] = useState(initialText);
  const [title, setTitle] = useState(suggestedTitle);
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      let target: Parameters<typeof journal.saveInsight>[0]['target'];
      if (mode === 'append') {
        const page = await pickItem({ title: 'Append to which page?', types: ['page'] });
        if (!page) return;
        target = { kind: 'append', pageId: page.id };
      } else {
        target = { kind: 'new', title: title.trim() || suggestedTitle, collectionIds: chosen };
      }
      const id = await journal.saveInsight({ text, sourceId, citation, href, target });
      await refresh();
      closeDialog();
      toast('Saved to your knowledge');
      router.push(`/pages/${id}`);
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Save as knowledge"
      onClose={closeDialog}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={closeDialog}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} disabled={busy || !text.trim() || (mode === 'new' && chosen.length === 0)}>
            {mode === 'new' ? 'Create page' : 'Choose page…'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Segmented
          label="Where to save"
          value={mode}
          onChange={setMode}
          options={[
            { id: 'new', label: 'New knowledge page' },
            { id: 'append', label: 'Add to existing page' },
          ]}
        />
        <Field label="Insight" hint="Edit freely — the original entry is not changed.">
          <Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        {mode === 'new' && (
          <>
            <Field label="Page title">
              <Input value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <div>
              <p className="mb-1.5 text-sm font-medium text-ink">Collections</p>
              <p className="mb-2 text-xs text-muted">Pick one or more — the page is saved once and appears in each.</p>
              <div className="flex flex-wrap gap-1.5">
                {collections
                  .filter((c) => !c.archived_at)
                  .map((c) => {
                    const on = chosen.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setChosen(on ? chosen.filter((x) => x !== c.id) : [...chosen, c.id])}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm',
                          on ? 'border-accent bg-accent-soft text-accent' : 'border-line text-ink hover:bg-surface-2',
                        )}
                      >
                        {on ? <Check className="h-3.5 w-3.5" /> : <span>{c.icon}</span>} {c.name}
                      </button>
                    );
                  })}
              </div>
            </div>
          </>
        )}
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <Library className="h-3.5 w-3.5" /> The page will cite “{citation}” and link back to it.
        </p>
      </div>
    </Modal>
  );
}

/** Chip input for participants. */
export function PeopleInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const names = draft
      .split(/[,;\n]/)
      .map((n) => n.trim())
      .filter(Boolean);
    if (names.length) onChange([...value, ...names.filter((n) => !value.includes(n))]);
    setDraft('');
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-1.5">
      {value.map((p) => (
        <span key={p} className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-0.5 text-sm text-ink">
          {p}
          <button type="button" aria-label={`Remove ${p}`} onClick={() => onChange(value.filter((x) => x !== p))}>
            <X className="h-3 w-3 text-muted" />
          </button>
        </span>
      ))}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            add();
          }
        }}
        onBlur={add}
        placeholder={value.length ? 'Add another…' : 'Type a name and press Enter'}
        className="h-7 min-w-32 flex-1 bg-transparent text-sm focus:outline-none"
        aria-label="Add participant"
      />
    </div>
  );
}
