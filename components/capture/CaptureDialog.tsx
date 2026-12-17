'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Bot, Inbox, Library, X } from 'lucide-react';
import { Button, Field, Input, Modal, PhaseBadge, Textarea } from '../ui';
import { FileDrop } from '../shared';
import { itemHref } from '../journal/LinkedItems';
import { useCollections, useRefresh } from '@/lib/hooks';
import * as docs from '@/lib/docs';
import { closeDialog, toast } from '@/lib/store';
import { CAPTURE_SOURCES } from '@/lib/constants';
import { errorMessage } from '@/lib/utils';
import type { CaptureSource } from '@/lib/types';

/**
 * Universal capture: save anything now, organise later. Nothing here
 * needs AI — "Process with AI" arrives in Phase 5.
 */
export function CaptureDialog({ source: initialSource, collectionId: initialCollection }: { source?: CaptureSource; collectionId?: string }) {
  const router = useRouter();
  const refresh = useRefresh();
  const { data: collections = [] } = useCollections();
  const live = collections.filter((c) => !c.archived_at);

  const [source, setSource] = useState<CaptureSource>(initialSource ?? 'note');
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [notes, setNotes] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [collectionId, setCollectionId] = useState(initialCollection ?? '');
  const [busy, setBusy] = useState<'inbox' | 'collection' | null>(null);

  const info = CAPTURE_SOURCES.find((s) => s.id === source)!;
  const wantsUrl = ['website', 'article', 'video', 'ai_chatgpt', 'ai_claude', 'other'].includes(source);
  const wantsFile = ['file', 'image', 'ai_chatgpt', 'ai_claude', 'meeting', 'html', 'other'].includes(source);
  const hasContent = Boolean(text.trim() || url.trim() || files.length || title.trim());

  useEffect(() => {
    if (!collectionId && initialCollection) setCollectionId(initialCollection);
  }, [collectionId, initialCollection]);

  const addTag = () => {
    const t = tagInput.trim();
    if (t && !tags.some((x) => x.toLowerCase() === t.toLowerCase())) setTags([...tags, t]);
    setTagInput('');
  };

  async function save(direct: boolean, withAi = false) {
    if (!hasContent) return;
    if (direct && !collectionId) {
      toast('Choose a collection first, or save to the Inbox.', 'error');
      return;
    }
    setBusy(direct ? 'collection' : 'inbox');
    try {
      const allTags = tagInput.trim() ? [...tags, tagInput.trim()] : tags;
      const id = await docs.createCapture({
        source_type: source,
        title,
        source_url: url,
        original_text: text,
        personal_notes: notes,
        file: files[0] ?? null,
        tags: allTags,
        collectionId: collectionId || null,
      });
      if (direct) {
        const c = await docs.getCapture(id);
        if (!c) throw new Error('Capture saved, but could not be organised. Find it in the Inbox.');
        const r = await docs.organizeCapture(c, collectionId);
        await refresh();
        closeDialog();
        toast('Saved to the collection');
        router.push(itemHref(r.type, r.id));
      } else {
        await refresh();
        closeDialog();
        if (withAi) router.push(`/inbox?item=${id}&ai=1`);
        else toast('Saved to the Capture Inbox');
      }
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal
      title="Capture"
      onClose={closeDialog}
      wide
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          <Button variant="ghost" onClick={() => save(false, true)} disabled={!hasContent || busy !== null} title="Saves to the Inbox, then opens AI suggestions to review">
            <Bot className="h-4 w-4" /> Process with AI
          </Button>
          <span className="flex-1" />
          <Button onClick={() => save(false)} disabled={!hasContent || busy !== null}>
            <Inbox className="h-4 w-4" /> {busy === 'inbox' ? 'Saving…' : 'Save to Inbox'}
          </Button>
          <Button variant="primary" onClick={() => save(true)} disabled={!hasContent || !collectionId || busy !== null}>
            <Library className="h-4 w-4" /> {busy === 'collection' ? 'Saving…' : 'Save to collection'}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="What are you capturing?">
          <select
            value={source}
            onChange={(e) => setSource(e.target.value as CaptureSource)}
            className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm"
          >
            {CAPTURE_SOURCES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.icon} {s.label}
              </option>
            ))}
          </select>
        </Field>
        {info.hint && <p className="-mt-2 text-xs text-muted">{info.hint}</p>}

        <Field label="Title" hint="Optional — taken from the text or file name if left empty.">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>

        {wantsUrl && (
          <Field label={source === 'article' ? 'DOI or article link' : 'Link / original source'}>
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={source === 'article' ? '10.1038/… or https://…' : 'https://…'} />
          </Field>
        )}

        {source !== 'file' && source !== 'image' && (
          <Field label={source.startsWith('ai_') ? 'Conversation' : source === 'meeting' ? 'Transcript' : 'Text'}>
            <Textarea rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste or type here…" />
          </Field>
        )}

        {(wantsFile || source === 'note') && (
          <FileDrop
            files={files}
            onChange={setFiles}
            accept={source === 'image' ? '.png,.jpg,.jpeg,.gif,.webp,.heic' : undefined}
            label={source.startsWith('ai_') ? 'Or import an exported conversation file' : 'Attach a file (optional)'}
          />
        )}

        <Field label="Personal notes" hint="Optional. Kept separately from the original.">
          <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>

        <Field label="Tags">
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-1.5">
            {tags.map((t) => (
              <span key={t} className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-xs text-accent">
                {t}
                <button type="button" aria-label={`Remove ${t}`} onClick={() => setTags(tags.filter((x) => x !== t))}>
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            <input
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault();
                  addTag();
                }
              }}
              onBlur={addTag}
              placeholder={tags.length ? '' : 'Type a tag and press Enter'}
              className="h-7 min-w-24 flex-1 bg-transparent text-sm focus:outline-none"
            />
          </div>
        </Field>

        <Field label="Destination collection" hint="Optional for the Inbox; needed for “Save to collection”.">
          <select
            value={collectionId}
            onChange={(e) => setCollectionId(e.target.value)}
            className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm"
          >
            <option value="">— Decide later —</option>
            {live.map((c) => (
              <option key={c.id} value={c.id}>
                {c.icon} {c.name}
              </option>
            ))}
          </select>
        </Field>
        <p className="text-xs text-muted">
          External AI conversations are captured by pasting or importing an exported file — BioKnowledge never reads your ChatGPT or
          Claude accounts.
        </p>
      </div>
    </Modal>
  );
}
