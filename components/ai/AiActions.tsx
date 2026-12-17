'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Bot, Check, Loader2, Sparkles, X } from 'lucide-react';
import { Button, Field, Input, Modal, Textarea } from '../ui';
import { Markdown } from './Markdown';
import { useAction, useAiStatus, useCollections, useRefresh } from '@/lib/hooks';
import * as aiClient from '@/lib/ai/client';
import * as api from '@/lib/api';
import * as docs from '@/lib/docs';
import * as journal from '@/lib/journal';
import { sb } from '@/lib/supabase/client';
import { openAskAi, toast } from '@/lib/store';
import { cn, errorMessage } from '@/lib/utils';
import type { Capture, CaptureAiSuggestions, Meeting } from '@/lib/types';

const notReady = 'AI is not set up yet — add OPENAI_API_KEY in Vercel (see Settings → AI).';

function useAiReady() {
  const { data } = useAiStatus();
  return data?.configured ?? false;
}

/** Opens the contextual AI panel about this item. */
export function AskAiButton({ id, title, type, size = 'sm', label = 'Ask AI' }: { id: string; title: string; type: string; size?: 'sm' | 'md'; label?: string }) {
  return (
    <Button size={size} onClick={() => openAskAi([{ id, title, type }])}>
      <Bot className="h-4 w-4" /> {label}
    </Button>
  );
}

/** Ask the AI to propose connections; they appear as suggestions to approve. */
export function SuggestLinksButton({ itemId }: { itemId: string }) {
  const refresh = useRefresh();
  const ready = useAiReady();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      className="inline-flex items-center gap-1 text-sm text-accent hover:underline disabled:opacity-50"
      onClick={async () => {
        if (!ready) return toast(notReady, 'error');
        setBusy(true);
        try {
          const r = await aiClient.aiTask<{ created: number }>({ task: 'suggest_links', itemId });
          await refresh();
          toast(r.created ? `${r.created} suggested connection${r.created === 1 ? '' : 's'} — approve or remove them` : 'No clear connections found');
        } catch (e) {
          if ((e as aiClient.AiClientError).code !== 'cancelled') toast(errorMessage(e), 'error');
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} Suggest connections
    </button>
  );
}

// ---------------------------------------------------------------------
// Capture
// ---------------------------------------------------------------------
export function CaptureAiReview({ capture, onClose, onOrganized }: { capture: Capture; onClose: () => void; onOrganized: (href: string) => void }) {
  const act = useAction();
  const { data: collections = [] } = useCollections();
  const [s, setS] = useState<CaptureAiSuggestions | null>(capture.ai_suggestions ?? null);
  const [related, setRelated] = useState<{ id: string; title: string; item_type: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [links, setLinks] = useState<string[]>([]);
  const [collectionId, setCollectionId] = useState('');

  async function generate() {
    setBusy(true);
    try {
      const r = await aiClient.aiTask<{ suggestions: CaptureAiSuggestions; related: { id: string; title: string; item_type: string }[] }>({ task: 'capture', captureId: capture.id });
      setS(r.suggestions);
      setRelated(r.related);
      setTags(r.suggestions.suggested_tags);
      setLinks(r.suggestions.related_item_ids);
      setCollectionId(r.suggestions.suggested_collection_ids[0] ?? '');
    } catch (e) {
      if ((e as aiClient.AiClientError).code !== 'cancelled') toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function apply(organize: boolean) {
    if (!s) return;
    const ok = await act(async () => {
      if (s.title.trim() && s.title !== capture.title) await api.updateItem(capture.id, { title: s.title.trim() });
      for (const t of tags) await api.addTagToItem(capture.id, t);
      for (const id of links) await journal.addLink(capture.id, id, 'related_to');
      const accepted = { ...s, accepted: true };
      const r = await sb().from('captured_items').update({ ai_suggestions: accepted, destination_collection_id: collectionId || null }).eq('id', capture.id);
      if (r.error) throw new Error(r.error.message);
      if (organize && collectionId) {
        const fresh = await docs.getCapture(capture.id);
        if (fresh) {
          const res = await docs.organizeCapture(fresh, collectionId);
          onOrganized(res.type === 'article' ? `/articles/${res.id}` : res.type === 'file' ? `/files/${res.id}` : res.type === 'meeting' ? `/meetings/${res.id}` : res.type === 'work_entry' ? `/journal/${res.id}` : `/pages/${res.id}`);
        }
      }
    }, organize ? 'Organised' : 'Suggestions applied');
    if (ok && !organize) onClose();
  }

  const list = (label: string, key: keyof CaptureAiSuggestions) => {
    const v = (s?.[key] as string[]) ?? [];
    return (
      <Field label={label}>
        <Textarea rows={Math.min(6, Math.max(2, v.length + 1))} value={v.join('\n')} onChange={(e) => s && setS({ ...s, [key]: e.target.value.split('\n').filter((x) => x.trim()) })} />
      </Field>
    );
  };

  return (
    <Modal
      title="Process with AI"
      onClose={onClose}
      wide
      footer={
        s ? (
          <>
            <Button variant="ghost" onClick={onClose}>
              Discard
            </Button>
            <Button onClick={() => apply(false)}>Apply suggestions</Button>
            <Button variant="primary" disabled={!collectionId} onClick={() => apply(true)}>
              Apply & organise
            </Button>
          </>
        ) : (
          <Button variant="primary" onClick={generate} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Generate suggestions
          </Button>
        )
      }
    >
      {!s ? (
        <div className="space-y-2 text-sm text-muted">
          <p>The AI reads only this capture and suggests a title, summary, key points, tags, a collection and related items. You review and edit everything before anything is saved.</p>
          <p>The original capture is never changed — suggestions are stored separately.</p>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="rounded-lg bg-surface-2 p-2 text-xs text-muted">AI suggestions ({s.model}). Edit freely — nothing is applied until you choose.</p>
          <Field label="Suggested title">
            <Input value={s.title} onChange={(e) => setS({ ...s, title: e.target.value })} />
          </Field>
          <Field label="Summary">
            <Textarea rows={4} value={s.summary} onChange={(e) => setS({ ...s, summary: e.target.value })} />
          </Field>
          <div className="grid gap-3 md:grid-cols-2">
            {list('Key information (one per line)', 'key_information')}
            {list('Scientific findings', 'scientific_findings')}
            {list('Learning points', 'learning_points')}
            {list('Decisions and actions', 'decisions_and_actions')}
          </div>
          <Field label="Tags">
            <div className="flex flex-wrap gap-1.5">
              {s.suggested_tags.map((t) => {
                const on = tags.includes(t);
                return (
                  <button key={t} type="button" onClick={() => setTags(on ? tags.filter((x) => x !== t) : [...tags, t])} className={cn('rounded-full border px-2.5 py-1 text-xs', on ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted line-through')}>
                    #{t}
                  </button>
                );
              })}
            </div>
          </Field>
          <Field label="Collection">
            <select value={collectionId} onChange={(e) => setCollectionId(e.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm">
              <option value="">Decide later</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.name}
                  {s.suggested_collection_ids.includes(c.id) ? ' — suggested' : ''}
                </option>
              ))}
            </select>
          </Field>
          {related.length > 0 && (
            <Field label="Related existing knowledge (link?)">
              <div className="space-y-1">
                {related.map((r) => (
                  <label key={r.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={links.includes(r.id)} onChange={() => setLinks(links.includes(r.id) ? links.filter((x) => x !== r.id) : [...links, r.id])} />
                    {r.title}
                  </label>
                ))}
              </div>
            </Field>
          )}
          <Button size="sm" variant="ghost" onClick={generate} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Regenerate
          </Button>
        </div>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Meeting
// ---------------------------------------------------------------------
type MeetingNotes = {
  objective: string;
  discussion: string;
  key_takeaways: string[];
  decisions: string[];
  open_questions: string[];
  action_items: { description: string; owner: string; due_date: string }[];
  participants_mentioned: string[];
};

export function MeetingAiNotes({ meeting }: { meeting: Meeting }) {
  const act = useAction();
  const ready = useAiReady();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<MeetingNotes | null>(null);
  const [pick, setPick] = useState<Record<string, boolean>>({});
  const [actions, setActions] = useState<number[]>([]);

  async function generate() {
    if (!ready) return toast(notReady, 'error');
    setOpen(true);
    setBusy(true);
    try {
      const r = await aiClient.aiTask<{ notes: MeetingNotes }>({ task: 'meeting', meetingId: meeting.id });
      setNotes(r.notes);
      const empty = (v: string) => !v.trim();
      setPick({
        objective: empty(meeting.objective) && Boolean(r.notes.objective),
        discussion: empty(meeting.discussion) && Boolean(r.notes.discussion),
        key_takeaways: empty(meeting.key_takeaways) && r.notes.key_takeaways.length > 0,
        decisions: empty(meeting.decisions) && r.notes.decisions.length > 0,
        open_questions: empty(meeting.open_questions) && r.notes.open_questions.length > 0,
        participants: meeting.participants.length === 0 && r.notes.participants_mentioned.length > 0,
      });
      setActions(r.notes.action_items.map((_, i) => i));
    } catch (e) {
      if ((e as aiClient.AiClientError).code !== 'cancelled') toast(errorMessage(e), 'error');
      setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    if (!notes) return;
    const patch: journal.MeetingFields = {};
    if (pick.objective) patch.objective = notes.objective;
    if (pick.discussion) patch.discussion = notes.discussion;
    if (pick.key_takeaways) patch.key_takeaways = notes.key_takeaways.join('\n');
    if (pick.decisions) patch.decisions = notes.decisions.join('\n');
    if (pick.open_questions) patch.open_questions = notes.open_questions.join('\n');
    if (pick.participants) patch.participants = notes.participants_mentioned;
    const ok = await act(async () => {
      if (Object.keys(patch).length) await journal.updateMeeting(meeting.id, patch);
      for (const i of actions) {
        const a = notes.action_items[i];
        await journal.addAction({ description: a.description, responsible: a.owner, due_date: /^\d{4}-\d{2}-\d{2}$/.test(a.due_date) ? a.due_date : null, source_item_id: meeting.id });
      }
    }, 'Applied — reload the sections to see them');
    if (ok) {
      setOpen(false);
      window.location.reload();
    }
  }

  const section = (key: string, label: string, value: string | string[]) => {
    const text = Array.isArray(value) ? value.map((v) => `• ${v}`).join('\n') : value;
    if (!text.trim()) return null;
    const existing = String((meeting as unknown as Record<string, unknown>)[key] ?? '').trim();
    return (
      <label className="block rounded-lg border border-line p-3">
        <span className="flex items-center gap-2 text-sm font-medium text-ink">
          <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={Boolean(pick[key])} onChange={() => setPick({ ...pick, [key]: !pick[key] })} />
          {label}
          {existing && <span className="text-xs font-normal text-danger">replaces what you wrote</span>}
        </span>
        <pre className="mt-2 whitespace-pre-wrap font-sans text-sm text-muted">{text}</pre>
      </label>
    );
  };

  return (
    <>
      <Button size="sm" onClick={generate} disabled={busy || !meeting.transcript.trim()} title={meeting.transcript.trim() ? '' : 'Paste a transcript first'}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Generate notes from transcript
      </Button>
      {open && (
        <Modal
          title="AI meeting notes — review"
          onClose={() => setOpen(false)}
          wide
          footer={
            <>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Discard
              </Button>
              <Button variant="primary" onClick={apply} disabled={!notes}>
                <Check className="h-4 w-4" /> Apply selected
              </Button>
            </>
          }
        >
          {!notes ? (
            <p className="flex items-center gap-2 text-sm text-muted">
              <Loader2 className="h-4 w-4 animate-spin" /> Reading the transcript…
            </p>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-muted">Generated only from the transcript. Decisions, owners and deadlines appear only if they were stated. Tick what to keep.</p>
              {section('objective', 'Meeting objective', notes.objective)}
              {section('discussion', 'Detailed discussion', notes.discussion)}
              {section('key_takeaways', 'Key takeaways', notes.key_takeaways)}
              {section('decisions', 'Decisions', notes.decisions)}
              {section('open_questions', 'Open questions', notes.open_questions)}
              {section('participants', 'Participants', notes.participants_mentioned)}
              {notes.action_items.length > 0 && (
                <div className="rounded-lg border border-line p-3">
                  <p className="text-sm font-medium text-ink">Action items</p>
                  {notes.action_items.map((a, i) => (
                    <label key={i} className="mt-1.5 flex items-start gap-2 text-sm">
                      <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--accent)]" checked={actions.includes(i)} onChange={() => setActions(actions.includes(i) ? actions.filter((x) => x !== i) : [...actions, i])} />
                      <span>
                        {a.description}
                        <span className="text-xs text-muted">
                          {a.owner ? ` — ${a.owner}` : ' — no owner stated'}
                          {a.due_date ? `, due ${a.due_date}` : ''}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}
        </Modal>
      )}
    </>
  );
}

// ---------------------------------------------------------------------
// Work period summary
// ---------------------------------------------------------------------
export function PeriodAiSummary({ from, to, title }: { from: string; to: string; title: string }) {
  const router = useRouter();
  const ready = useAiReady();
  const { data: collections = [] } = useCollections();
  const [open, setOpen] = useState(false);
  const [md, setMd] = useState<string | null>(null);
  const [collectionId, setCollectionId] = useState('');
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        onClick={async () => {
          if (!ready) return toast(notReady, 'error');
          setOpen(true);
          setMd(null);
          try {
            const r = await aiClient.aiTask<{ markdown: string }>({ task: 'period', from, to });
            setMd(r.markdown);
          } catch (e) {
            toast(errorMessage(e), 'error');
            setOpen(false);
          }
        }}
      >
        <Bot className="h-4 w-4" /> AI summary
      </Button>
      {open && (
        <Modal
          title={title}
          onClose={() => setOpen(false)}
          wide
          footer={
            <>
              <select value={collectionId} onChange={(e) => setCollectionId(e.target.value)} className="h-10 rounded-lg border border-line bg-surface px-2 text-sm" aria-label="Collection">
                <option value="">Save in…</option>
                {collections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.icon} {c.name}
                  </option>
                ))}
              </select>
              <Button
                variant="primary"
                disabled={!md || !collectionId}
                onClick={async () => {
                  try {
                    const id = await api.createPage({
                      title: `${title} (AI)`,
                      collectionId,
                      content: {
                        type: 'doc',
                        content: [
                          { type: 'paragraph', content: [{ type: 'text', marks: [{ type: 'italic' }], text: 'AI-generated from the Work Journal — check against the entries.' }] },
                          ...aiClient.markdownToDoc(md!),
                        ],
                      },
                      plain: md!,
                    });
                    router.push(`/pages/${id}`);
                  } catch (e) {
                    toast(errorMessage(e), 'error');
                  }
                }}
              >
                Save as page
              </Button>
            </>
          }
        >
          {md ? (
            <Markdown text={md} />
          ) : (
            <p className="flex items-center gap-2 text-sm text-muted">
              <Loader2 className="h-4 w-4 animate-spin" /> Summarising your entries and meetings…
            </p>
          )}
        </Modal>
      )}
    </>
  );
}

// ---------------------------------------------------------------------
// Article summary
// ---------------------------------------------------------------------
export function ArticleAiSummary({ articleId, saved, onSaved }: { articleId: string; saved: string; onSaved: (v: string) => void }) {
  const ready = useAiReady();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const generate = async () => {
    if (!ready) return toast(notReady, 'error');
    setBusy(true);
    try {
      const r = await aiClient.aiTask<{ markdown: string; usedFullText: boolean }>({ task: 'article_summary', articleId });
      setDraft(r.markdown);
    } catch (e) {
      if ((e as aiClient.AiClientError).code !== 'cancelled') toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2">
      {draft ? (
        <div className="rounded-xl border-2 border-dashed border-accent/40 p-3">
          <p className="mb-2 text-xs text-muted">Draft — not saved yet. Review it, then save or discard.</p>
          <Markdown text={draft} />
          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              variant="primary"
              onClick={async () => {
                try {
                  await docs.updateArticle(articleId, { ai_summary: draft });
                  onSaved(draft);
                  setDraft(null);
                  toast('AI summary saved');
                } catch (e) {
                  toast(errorMessage(e), 'error');
                }
              }}
            >
              <Check className="h-4 w-4" /> Save summary
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
              <X className="h-4 w-4" /> Discard
            </Button>
          </div>
        </div>
      ) : saved ? (
        <div className="rounded-xl border border-line bg-surface p-3">
          <p className="mb-1 text-[11px] uppercase tracking-wide text-muted">AI-generated — kept separate from the abstract</p>
          <Markdown text={saved} />
        </div>
      ) : (
        <p className="text-sm text-muted">No AI summary yet.</p>
      )}
      {!draft && (
        <Button size="sm" onClick={generate} disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} {saved ? 'Regenerate' : 'Generate summary'}
        </Button>
      )}
    </div>
  );
}
