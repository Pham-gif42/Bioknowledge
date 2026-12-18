'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { Button, Field, Input, Modal, Textarea } from './ui';
import { closeDialog, useDialog, useToasts, type DialogReq } from '@/lib/store';
import { useAction, useCollections, useFolders, useTabs } from '@/lib/hooks';
import * as api from '@/lib/api';
import { placeInKindTab } from '@/lib/docs';
import { CaptureDialog } from './capture/CaptureDialog';
import { AddArticleDialog } from './library/AddArticleDialog';
import { ItemPicker } from './ItemPicker';
import { NewWorkDialog, SaveInsightDialog } from './journal/JournalDialogs';
import { NewMapDialog } from './maps/MapsView';
import { AskAiPanel } from './ai/AiView';
import { HighlightDialog } from './knowledge/HighlightDialog';
import { COLOR_SWATCHES, ICON_SUGGESTIONS } from '@/lib/constants';
import { cn, safeUrl, textToDoc } from '@/lib/utils';
import type { Collection } from '@/lib/types';

/** Renders whichever shared dialog is open. Mounted once in the app shell. */
export function DialogHost() {
  const d = useDialog();
  if (!d) return null;
  switch (d.kind) {
    case 'prompt':
      return <PromptDialog req={d} />;
    case 'confirm':
      return <ConfirmDialog req={d} />;
    case 'collection':
      return <CollectionEditor collection={d.collection} />;
    case 'quicknote':
      return <QuickNote req={d} />;
    case 'move':
      return <MoveDialog req={d} />;
    case 'capture':
      return <CaptureDialog source={d.source} collectionId={d.collectionId} />;
    case 'article':
      return <AddArticleDialog collectionId={d.collectionId} start={d.start} />;
    case 'picker':
      return <ItemPicker title={d.title} types={d.types} exclude={d.exclude} resolve={d.resolve} />;
    case 'newWork':
      return <NewWorkDialog what={d.what} collectionId={d.collectionId} date={d.date} />;
    case 'askAi':
      return <AskAiPanel items={d.items} question={d.question} />;
    case 'newMap':
      return <NewMapDialog preset={d.preset} />;
    case 'highlight':
      return <HighlightDialog preset={d.preset} />;
    case 'insight':
      return <SaveInsightDialog text={d.text} sourceId={d.sourceId} citation={d.citation} href={d.href} suggestedTitle={d.suggestedTitle} />;
  }
}

function PromptDialog({ req }: { req: Extract<DialogReq, { kind: 'prompt' }> }) {
  const [value, setValue] = useState(req.initial ?? '');
  const done = (v: string | null) => {
    closeDialog();
    req.resolve(v);
  };
  return (
    <Modal
      title={req.title}
      onClose={() => done(null)}
      footer={
        <>
          <Button variant="ghost" onClick={() => done(null)}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!value.trim()} onClick={() => done(value.trim())}>
            {req.confirm ?? 'Save'}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) done(value.trim());
        }}
      >
        <Field label={req.label ?? 'Name'}>
          <Input autoFocus value={value} placeholder={req.placeholder} onChange={(e) => setValue(e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}

function ConfirmDialog({ req }: { req: Extract<DialogReq, { kind: 'confirm' }> }) {
  const done = (v: boolean) => {
    closeDialog();
    req.resolve(v);
  };
  return (
    <Modal
      title={req.title}
      onClose={() => done(false)}
      footer={
        <>
          <Button variant="ghost" onClick={() => done(false)}>
            Cancel
          </Button>
          <Button autoFocus variant={req.danger ? 'danger' : 'primary'} onClick={() => done(true)}>
            {req.confirm ?? 'Confirm'}
          </Button>
        </>
      }
    >
      <p className="text-sm leading-relaxed text-muted">{req.message}</p>
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Create / edit a collection
// ---------------------------------------------------------------------
function CollectionEditor({ collection }: { collection?: Collection }) {
  const router = useRouter();
  const act = useAction();
  const [name, setName] = useState(collection?.name ?? '');
  const [icon, setIcon] = useState(collection?.icon ?? '📁');
  const [color, setColor] = useState(collection?.color ?? COLOR_SWATCHES[0]);
  const [description, setDescription] = useState(collection?.description ?? '');
  const [cover, setCover] = useState(collection?.cover_url ?? '');
  const [busy, setBusy] = useState(false);

  const coverOk = !cover.trim() || safeUrl(cover.trim()) !== null;

  async function save() {
    if (!name.trim() || !coverOk) return;
    setBusy(true);
    let newId: string | null = null;
    const ok = await act(async () => {
      if (collection) {
        await api.updateCollection(collection.id, {
          name: name.trim(),
          icon: icon.trim() || '📁',
          color,
          description,
          cover_url: cover.trim() || null,
        });
      } else {
        newId = await api.createCollection({ name: name.trim(), icon: icon.trim() || '📁', color, description });
        if (cover.trim()) await api.updateCollection(newId, { cover_url: cover.trim() });
      }
    }, collection ? 'Collection updated' : 'Collection created');
    setBusy(false);
    if (ok) {
      closeDialog();
      if (newId) router.push(`/collections/${newId}`);
    }
  }

  return (
    <Modal
      title={collection ? 'Edit collection' : 'New collection'}
      onClose={closeDialog}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={closeDialog}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!name.trim() || !coverOk || busy} onClick={save}>
            {collection ? 'Save changes' : 'Create collection'}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="flex gap-3">
          <Field label="Icon">
            <Input value={icon} onChange={(e) => setIcon(e.target.value)} className="w-16 text-center text-lg" maxLength={8} />
          </Field>
          <div className="flex-1">
            <Field label="Name">
              <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. CRISPR delivery" />
            </Field>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {ICON_SUGGESTIONS.map((i) => (
            <button
              key={i}
              type="button"
              onClick={() => setIcon(i)}
              className={cn('h-9 w-9 rounded-lg text-lg hover:bg-surface-2', icon === i && 'bg-accent-soft ring-1 ring-accent')}
              aria-label={`Use icon ${i}`}
            >
              {i}
            </button>
          ))}
        </div>
        <Field label="Colour">
          <div className="flex flex-wrap items-center gap-2">
            {COLOR_SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Colour ${c}`}
                onClick={() => setColor(c)}
                className={cn('h-8 w-8 rounded-full ring-offset-2 ring-offset-surface', color.toLowerCase() === c.toLowerCase() && 'ring-2 ring-ink')}
                style={{ background: c }}
              />
            ))}
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="h-8 w-10 cursor-pointer rounded border border-line bg-surface"
              aria-label="Custom colour"
            />
          </div>
        </Field>
        <Field label="Description" hint="Optional. Shown on the collection card and overview.">
          <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field label="Cover image URL" hint="Optional. Paste an https:// image link. Image upload arrives with file storage in Phase 2.">
          <Input value={cover} onChange={(e) => setCover(e.target.value)} placeholder="https://…" />
        </Field>
        {!coverOk && <p className="text-sm text-danger">That doesn’t look like a web address (it must start with https://).</p>}
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Quick note (Phase 1 version of Quick Capture)
// ---------------------------------------------------------------------
function QuickNote({ req }: { req: Extract<DialogReq, { kind: 'quicknote' }> }) {
  const router = useRouter();
  const refreshAct = useAction();
  const { data: collections = [] } = useCollections();
  const live = collections.filter((c) => !c.archived_at);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [collectionId, setCollectionId] = useState(req.collectionId ?? '');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!collectionId && live.length) setCollectionId(live[0].id);
  }, [collectionId, live]);

  const sameCollection = collectionId === req.collectionId;

  async function save(open: boolean) {
    setBusy(true);
    let id = '';
    const ok = await refreshAct(async () => {
      id = await api.createPage({
        title: title.trim() || 'Untitled',
        collectionId: req.parentPageId ? null : collectionId || null,
        tabId: sameCollection ? req.tabId : null,
        folderId: sameCollection ? req.folderId : null,
        parentPageId: req.parentPageId ?? null,
        content: text.trim() ? textToDoc(text) : undefined,
        plain: text,
      });
    }, open ? undefined : 'Saved');
    setBusy(false);
    if (ok) {
      closeDialog();
      if (open) router.push(`/pages/${id}`);
    }
  }

  return (
    <Modal
      title={req.parentPageId ? 'New sub-page' : 'Quick note'}
      onClose={closeDialog}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={() => save(false)} disabled={busy || (!req.parentPageId && !collectionId)}>
            Save
          </Button>
          <Button variant="primary" onClick={() => save(true)} disabled={busy || (!req.parentPageId && !collectionId)}>
            Save and open
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Title">
          <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Untitled" />
        </Field>
        <Field label="Note" hint="Plain text. Formatting is available once the page is open.">
          <Textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        {!req.parentPageId && (
          <Field label="Save to collection">
            <select
              value={collectionId}
              onChange={(e) => setCollectionId(e.target.value)}
              className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm"
            >
              {live.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <p className="flex items-start gap-2 rounded-lg bg-surface-2 p-3 text-xs text-muted">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          The full Capture Inbox — URLs, DOIs, PDFs, AI conversations and “save now, organise later” — arrives in Phase 2.
        </p>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Move a page / add it to a collection
// ---------------------------------------------------------------------
function MoveDialog({ req }: { req: Extract<DialogReq, { kind: 'move' }> }) {
  const act = useAction();
  const { data: collections = [] } = useCollections();
  const live = collections.filter((c) => !c.archived_at);
  const [collectionId, setCollectionId] = useState('');
  const [tabId, setTabId] = useState('');
  const [folderId, setFolderId] = useState('');
  const { data: tabs = [] } = useTabs(collectionId);
  const { data: folders = [] } = useFolders(collectionId);

  useEffect(() => {
    if (!collectionId && live.length) setCollectionId(live[0].id);
  }, [collectionId, live]);

  const pageTabs = useMemo(() => tabs.filter((t) => t.kind === 'pages' || t.kind === 'custom'), [tabs]);
  useEffect(() => {
    if (pageTabs.length && !pageTabs.some((t) => t.id === tabId)) setTabId(pageTabs[0].id);
  }, [pageTabs, tabId]);

  const tabFolders = folders.filter((f) => f.tab_id === tabId);
  const folderPath = (id: string): string => {
    const f = folders.find((x) => x.id === id);
    if (!f) return '';
    return f.parent_id ? `${folderPath(f.parent_id)} / ${f.name}` : f.name;
  };

  const moving = Boolean(req.placementId);
  const isPage = !req.itemType || req.itemType === 'page';

  async function go() {
    if (!collectionId) return;
    const ok = await act(async () => {
      if (!isPage) {
        await placeInKindTab(req.pageId, collectionId, req.itemType === 'article' ? 'articles' : req.itemType === 'file' ? 'files' : 'activities');
        return;
      }
      if (req.placementId) await api.movePlacement(req.placementId, collectionId, tabId || null, folderId || null);
      else {
        await api.placeItem(req.pageId, collectionId, tabId || null, folderId || null);
        // A sub-page placed in a collection becomes a top-level page there.
        await api.updatePage(req.pageId, { parent_page_id: null });
      }
    }, moving ? 'Moved' : 'Added to collection');
    if (ok) closeDialog();
  }

  return (
    <Modal
      title={moving ? `Move “${req.title}”` : `Link “${req.title}” to a collection`}
      onClose={closeDialog}
      footer={
        <>
          <Button variant="ghost" onClick={closeDialog}>
            Cancel
          </Button>
          <Button variant="primary" onClick={go} disabled={!collectionId || (isPage && !tabId)}>
            {moving ? 'Move here' : 'Add here'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Collection">
          <select
            value={collectionId}
            onChange={(e) => {
              setCollectionId(e.target.value);
              setTabId('');
              setFolderId('');
            }}
            className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm"
          >
            {live.map((c) => (
              <option key={c.id} value={c.id}>
                {c.icon} {c.name}
              </option>
            ))}
          </select>
        </Field>
        {isPage && (
        <>
        <Field label="Tab">
          <select
            value={tabId}
            onChange={(e) => {
              setTabId(e.target.value);
              setFolderId('');
            }}
            className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm"
          >
            {pageTabs.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.is_hidden ? ' (hidden)' : ''}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Folder" hint="Optional.">
          <select
            value={folderId}
            onChange={(e) => setFolderId(e.target.value)}
            className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm"
          >
            <option value="">No folder (tab root)</option>
            {tabFolders.map((f) => (
              <option key={f.id} value={f.id}>
                {folderPath(f.id)}
              </option>
            ))}
          </select>
        </Field>
        </>
        )}
        {!moving && (
          <p className="text-xs text-muted">
            The page is saved once. Adding it here makes the same page appear in both places — edits show everywhere.
          </p>
        )}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------
export function ToastHost() {
  const toasts = useToasts();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn(
            'pointer-events-auto flex max-w-md items-center gap-2 rounded-xl px-4 py-2.5 text-sm shadow-lg',
            t.tone === 'error' ? 'bg-danger text-white' : 'bg-ink text-bg',
          )}
        >
          {t.tone === 'error' ? <AlertCircle className="h-4 w-4 shrink-0" /> : <CheckCircle2 className="h-4 w-4 shrink-0" />}
          {t.text}
        </div>
      ))}
    </div>
  );
}

