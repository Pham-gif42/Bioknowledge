'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Star, X } from 'lucide-react';
import { Button, Field, Input, Modal, Segmented, Textarea } from '../ui';
import { useKeywords, useRefresh } from '@/lib/hooks';
import * as kn from '@/lib/knowledge';
import { extractKeywords } from '@/lib/keywords/extract';
import { closeDialog, toast, type HighlightPreset } from '@/lib/store';
import { HIGHLIGHT_KINDS, IMPORTANCE } from '@/lib/constants';
import { cn, errorMessage } from '@/lib/utils';
import type { HighlightKind } from '@/lib/types';

/**
 * Save a Knowledge Highlight: a selected passage, figure, table or image
 * reference, with its own title, notes, keywords and importance. The
 * original selected words are stored unchanged, apart from your notes.
 */
export function HighlightDialog({ preset }: { preset: HighlightPreset }) {
  const router = useRouter();
  const refresh = useRefresh();
  const { data: dict = [] } = useKeywords();
  const [kind, setKind] = useState<HighlightKind>(preset.kind ?? 'text');
  const [content, setContent] = useState(preset.content?.trim() ?? '');
  const [title, setTitle] = useState(() => defaultTitle(preset.content ?? '', preset.kind ?? 'text', preset.page ?? null));
  const [note, setNote] = useState('');
  const [importance, setImportance] = useState(2);
  const [page, setPage] = useState(preset.page ? String(preset.page) : '');
  const [location, setLocation] = useState(preset.location ?? '');
  const [keywords, setKeywords] = useState<string[]>([]);
  const [kwInput, setKwInput] = useState('');
  const [onMaps, setOnMaps] = useState(true);
  const [busy, setBusy] = useState(false);
  const fromSelection = Boolean(preset.content?.trim());

  // Suggest keywords from the selected words (dictionary first, free and local).
  const suggestions = useMemo(() => {
    const text = [title, content, note].join('\n');
    if (text.trim().length < 3) return [];
    const forms = dict.map((k) => ({ keywordId: k.id, name: k.name, forms: [k.name, ...k.synonyms] }));
    return extractKeywords({ title, body: [content, note].join('\n') }, { dictionary: forms, limit: 8 })
      .filter((c) => c.keywordId || c.count >= 2 || c.reasons.some((r) => r.includes('scientific')))
      .map((c) => c.term)
      .filter((t) => !keywords.some((k) => k.toLowerCase() === t.toLowerCase()));
  }, [title, content, note, dict, keywords]);

  useEffect(() => {
    if (kind !== 'text' && !title) setTitle(defaultTitle('', kind, page ? Number(page) : null));
  }, [kind, page, title]);

  const addKw = (k: string) => {
    const v = k.trim();
    if (v && !keywords.some((x) => x.toLowerCase() === v.toLowerCase())) setKeywords([...keywords, v]);
    setKwInput('');
  };

  async function save(open: boolean) {
    if (kind === 'text' && !content.trim()) return toast('Add the selected text first.', 'error');
    setBusy(true);
    try {
      const id = await kn.createHighlight({
        title,
        source_id: preset.sourceId,
        kind,
        content: content.trim(),
        note: note.trim(),
        importance,
        page_number: page ? Math.max(1, Number(page) || 1) : null,
        location: location.trim(),
        anchor: preset.anchor,
        annotation_id: preset.annotationId ?? null,
        color: preset.color,
        keywords: kwInput.trim() ? [...keywords, kwInput.trim()] : keywords,
        map_hidden: !onMaps,
      });
      await refresh();
      closeDialog();
      toast('Knowledge Highlight saved');
      if (open) router.push(`/highlights/${id}`);
    } catch (e) {
      const msg = errorMessage(e);
      toast(/knowledge_highlights|item_type_check|relation .* does not exist/i.test(msg) ? 'Run migration 0008 in Supabase first (see README).' : msg, 'error');
      setBusy(false);
    }
  }

  return (
    <Modal
      title="New Knowledge Highlight"
      onClose={closeDialog}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={closeDialog}>
            Cancel
          </Button>
          <Button onClick={() => save(true)} disabled={busy}>
            Save & open
          </Button>
          <Button variant="primary" onClick={() => save(false)} disabled={busy}>
            {busy ? 'Saving…' : 'Save highlight'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {preset.sourceTitle && (
          <p className="rounded-lg bg-surface-2 px-3 py-2 text-sm text-muted">
            From <b className="text-ink">{preset.sourceTitle}</b>
            {preset.page ? ` · page ${preset.page}` : ''}
          </p>
        )}
        <Segmented
          label="Type"
          value={kind}
          onChange={setKind}
          options={HIGHLIGHT_KINDS.map((k) => ({ id: k.id, label: `${k.icon} ${k.label}` }))}
        />
        <Field label="Title">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="A short name for this piece of knowledge" />
        </Field>
        <Field
          label={kind === 'text' ? 'Original selected content' : 'Caption or description'}
          hint={fromSelection ? 'Kept exactly as selected. Put your own words in the notes.' : kind === 'text' ? 'Paste the passage exactly as it appears in the source.' : 'Optional: the figure or table caption.'}
        >
          <Textarea rows={kind === 'text' ? 5 : 3} value={content} onChange={(e) => setContent(e.target.value)} readOnly={fromSelection} className={cn(fromSelection && 'bg-surface-2')} />
        </Field>
        <Field label="Personal notes" hint="Optional.">
          <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why it matters, how you might use it…" />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Page" hint="Where it is in the source, if known.">
            <Input type="number" min={1} inputMode="numeric" value={page} onChange={(e) => setPage(e.target.value)} />
          </Field>
          <Field label="Location" hint="e.g. Results, Figure 3B, Table 2.">
            <Input value={location} onChange={(e) => setLocation(e.target.value)} />
          </Field>
        </div>

        <div>
          <p className="mb-1.5 text-sm font-medium text-ink">Importance</p>
          <div className="flex gap-1.5">
            {IMPORTANCE.map((i) => (
              <button key={i.id} type="button" onClick={() => setImportance(i.id)} className={cn('inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs', importance === i.id ? 'border-accent bg-accent-soft text-accent' : 'border-line text-ink hover:bg-surface-2')}>
                {Array.from({ length: i.id }).map((_, n) => (
                  <Star key={n} className="h-3 w-3 fill-current" />
                ))}
                {i.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-1.5 text-sm font-medium text-ink">Keywords</p>
          <div className="flex flex-wrap items-center gap-1.5">
            {keywords.map((k) => (
              <span key={k} className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-xs text-accent">
                {k}
                <button type="button" aria-label={`Remove ${k}`} onClick={() => setKeywords(keywords.filter((x) => x !== k))}>
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            <Input
              list="bk-keyword-list"
              value={kwInput}
              onChange={(e) => setKwInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault();
                  addKw(kwInput);
                }
              }}
              placeholder="Add keyword…"
              className="h-8 w-40 text-sm"
            />
            <datalist id="bk-keyword-list">
              {dict.map((k) => (
                <option key={k.id} value={k.name} />
              ))}
            </datalist>
          </div>
          {suggestions.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-muted">Suggested:</span>
              {suggestions.map((s) => (
                <button key={s} type="button" onClick={() => addKw(s)} className="rounded-full border border-dashed border-line px-2.5 py-1 text-ink hover:bg-surface-2">
                  + {s}
                </button>
              ))}
            </div>
          )}
        </div>

        <label className="flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={onMaps} onChange={(e) => setOnMaps(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
          Show on knowledge maps
        </label>
      </div>
    </Modal>
  );
}

function defaultTitle(content: string, kind: HighlightKind, page: number | null) {
  if (kind !== 'text') return `${HIGHLIGHT_KINDS.find((k) => k.id === kind)?.label ?? 'Figure'}${page ? ` (p. ${page})` : ''}`;
  const t = content.trim().replace(/\s+/g, ' ');
  if (!t) return '';
  const first = t.split(/(?<=[.!?])\s/)[0];
  return (first.length > 90 ? first.slice(0, 87) + '…' : first).replace(/[.;:,]$/, '');
}
