'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ArrowLeft, Search } from 'lucide-react';
import { Button, Field, Input, Modal, Segmented, Spinner, Textarea } from '../ui';
import { FileDrop } from '../shared';
import { useCollections, useRefresh } from '@/lib/hooks';
import * as docs from '@/lib/docs';
import { emptyMeta } from '@/lib/metadata';
import { closeDialog, toast } from '@/lib/store';
import { errorMessage } from '@/lib/utils';
import type { Article, ArticleMeta } from '@/lib/types';

type Mode = 'doi' | 'url' | 'pdf' | 'manual';

/**
 * Two steps: (1) look the article up by DOI, link or PDF; (2) review and
 * edit every field before saving. Manual entry skips straight to step 2.
 */
export function AddArticleDialog({ collectionId: initialCollection, start = 'doi' }: { collectionId?: string; start?: Mode }) {
  const router = useRouter();
  const refresh = useRefresh();
  const { data: collections = [] } = useCollections();
  const [mode, setMode] = useState<Mode>(start);
  const [value, setValue] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [meta, setMeta] = useState<ArticleMeta | null>(start === 'manual' ? emptyMeta() : null);
  const [note, setNote] = useState<string | null>(null);
  const [existing, setExisting] = useState<Article | null>(null);
  const [collectionId, setCollectionId] = useState(initialCollection ?? '');
  const [busy, setBusy] = useState(false);

  async function lookUp() {
    setBusy(true);
    setNote(null);
    try {
      const input: docs.ArticleInput =
        mode === 'pdf' ? { kind: 'pdf', file: files[0] } : mode === 'doi' ? { kind: 'doi', value } : { kind: 'url', value };
      const r = await docs.resolveArticle(input);
      setMeta(r.meta);
      setNote(r.note ?? null);
      setExisting(r.existing ?? null);
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!meta) return;
    setBusy(true);
    try {
      let id: string;
      if (existing) {
        id = existing.id;
        if (collectionId) await docs.placeInKindTab(id, collectionId, 'articles');
      } else {
        id = await docs.saveArticle(meta, {
          source: mode === 'manual' ? 'manual' : mode,
          pdf: mode === 'pdf' ? files[0] : null,
          collectionId: collectionId || null,
        });
      }
      await refresh();
      closeDialog();
      toast(existing ? 'Already in your library — opened it' : 'Article saved');
      router.push(`/articles/${id}`);
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  const set = <K extends keyof ArticleMeta>(k: K, v: ArticleMeta[K]) => setMeta((m) => (m ? { ...m, [k]: v } : m));
  const canLookUp = mode === 'pdf' ? files.length > 0 : value.trim().length > 3;

  return (
    <Modal
      title="Add an article"
      onClose={closeDialog}
      wide
      footer={
        meta ? (
          <>
            {mode !== 'manual' && (
              <Button variant="ghost" onClick={() => setMeta(null)} disabled={busy}>
                <ArrowLeft className="h-4 w-4" /> Back
              </Button>
            )}
            <Button variant="primary" onClick={save} disabled={busy || (!existing && !meta.title.trim())}>
              {busy ? 'Saving…' : existing ? 'Open existing article' : 'Save article'}
            </Button>
          </>
        ) : (
          <Button variant="primary" onClick={lookUp} disabled={!canLookUp || busy}>
            {busy ? <Spinner className="text-on-accent" /> : <Search className="h-4 w-4" />} Look up
          </Button>
        )
      }
    >
      {!meta ? (
        <div className="space-y-4">
          <Segmented
            label="Add by"
            value={mode}
            onChange={(m) => {
              setMode(m);
              if (m === 'manual') setMeta(emptyMeta());
            }}
            options={[
              { id: 'doi', label: 'DOI' },
              { id: 'url', label: 'Link' },
              { id: 'pdf', label: 'PDF' },
              { id: 'manual', label: 'Manual' },
            ]}
          />
          {mode === 'pdf' ? (
            <FileDrop files={files} onChange={setFiles} accept=".pdf" label="Drop the article PDF, or tap to choose" />
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (canLookUp) lookUp();
              }}
            >
              <Field
                label={mode === 'doi' ? 'DOI' : 'Article link'}
                hint={
                  mode === 'doi'
                    ? 'For example 10.1038/s41586-020-2649-2 — details come from Crossref / OpenAlex.'
                    : 'Publisher or preprint page. Only public page information is read; paywalls are never bypassed.'
                }
              >
                <Input autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder={mode === 'doi' ? '10.…' : 'https://…'} />
              </Field>
            </form>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {existing && (
            <p className="rounded-lg bg-accent-soft p-3 text-sm text-accent">
              This article is already in your library. Saving opens it{collectionId ? ' and links it to the chosen collection' : ''} — nothing is duplicated.
            </p>
          )}
          {note && <p className="rounded-lg bg-surface-2 p-3 text-sm text-muted">{note}</p>}
          <Field label="Title">
            <Textarea rows={2} value={meta.title} onChange={(e) => set('title', e.target.value)} disabled={Boolean(existing)} />
          </Field>
          <Field label="Authors" hint="One per line.">
            <Textarea
              rows={3}
              value={meta.authors.join('\n')}
              onChange={(e) => set('authors', e.target.value.split('\n').map((a) => a.trim()).filter(Boolean))}
              disabled={Boolean(existing)}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Journal">
              <Input value={meta.journal} onChange={(e) => set('journal', e.target.value)} disabled={Boolean(existing)} />
            </Field>
            <Field label="Publisher">
              <Input value={meta.publisher} onChange={(e) => set('publisher', e.target.value)} disabled={Boolean(existing)} />
            </Field>
            <Field label="Publication date" hint="YYYY or YYYY-MM-DD">
              <Input value={meta.published_date} onChange={(e) => set('published_date', e.target.value)} disabled={Boolean(existing)} />
            </Field>
            <Field label="DOI">
              <Input value={meta.doi} onChange={(e) => set('doi', e.target.value)} disabled={Boolean(existing)} />
            </Field>
          </div>
          <Field label="Original URL">
            <Input value={meta.url} onChange={(e) => set('url', e.target.value)} disabled={Boolean(existing)} />
          </Field>
          <Field label="Abstract">
            <Textarea rows={5} value={meta.abstract} onChange={(e) => set('abstract', e.target.value)} disabled={Boolean(existing)} />
          </Field>
          <Field label="Link to collection" hint="Optional — it always stays in the central library.">
            <select
              value={collectionId}
              onChange={(e) => setCollectionId(e.target.value)}
              className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm"
            >
              <option value="">Library only</option>
              {collections
                .filter((c) => !c.archived_at)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.icon} {c.name}
                  </option>
                ))}
            </select>
          </Field>
        </div>
      )}
    </Modal>
  );
}
