'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Link2, Paperclip, Sparkles, X } from 'lucide-react';
import { SuggestLinksButton } from '../ai/AiActions';
import { useAction, useLinks, useRelationshipTypes } from '@/lib/hooks';
import * as journal from '@/lib/journal';
import * as docs from '@/lib/docs';
import * as maps from '@/lib/maps';
import { pickItem } from '@/lib/store';
import { ITEM_ICON } from '@/lib/constants';
import type { ItemType } from '@/lib/types';

export const itemHref = (type: ItemType | string, id: string) =>
  type === 'article'
    ? `/articles/${id}`
    : type === 'file'
      ? `/files/${id}`
      : type === 'work_entry'
        ? `/journal/${id}`
        : type === 'meeting'
          ? `/meetings/${id}`
          : type === 'capture'
            ? `/inbox?item=${id}`
            : type === 'map'
              ? `/maps/${id}`
              : type === 'ai_conversation'
                ? `/ai?c=${id}`
                : type === 'highlight'
                  ? `/highlights/${id}`
                  : `/pages/${id}`;

/**
 * Related information for any item: links it makes ("→"), backlinks from
 * other items ("←"), and AI suggestions (Phase 5) shown separately until
 * approved. Uses stable ids, so renaming or moving never breaks a link.
 */
export function LinkedItems({ itemId }: { itemId: string }) {
  const act = useAction();
  const { data: links = [] } = useLinks(itemId);
  const { data: relTypes = [] } = useRelationshipTypes();
  const [relation, setRelation] = useState('related_to');
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const linkedIds = links.map((l) => l.item.id);
  const label = (key: string) => relTypes.find((t) => t.key === key)?.label ?? key.replace(/_/g, ' ');
  const color = (key: string) => relTypes.find((t) => t.key === key)?.color ?? '#94A3B8';

  async function linkExisting(types: ItemType[], title: string, rel = relation) {
    const item = await pickItem({ title, types, exclude: [itemId, ...linkedIds] });
    if (item) act(() => journal.addLink(itemId, item.id, rel), 'Linked');
  }

  const approved = links.filter((l) => l.status !== 'suggested');
  const suggested = links.filter((l) => l.status === 'suggested');
  const outgoing = approved.filter((l) => l.direction === 'out');
  const backlinks = approved.filter((l) => l.direction === 'in');

  const row = (l: (typeof links)[number]) => (
    <li key={l.linkId} className="flex items-center gap-2 rounded-lg px-1 py-1 text-sm">
      <span>{ITEM_ICON[l.item.item_type] ?? '•'}</span>
      <Link href={itemHref(l.item.item_type, l.item.id)} className="min-w-0 flex-1 truncate text-ink hover:underline">
        {l.item.title}
      </Link>
      <span className="inline-flex shrink-0 items-center gap-1 text-xs" style={{ color: color(l.relation) }}>
        {l.direction === 'out' ? <ArrowRight className="h-3 w-3" /> : <ArrowLeft className="h-3 w-3" />}
        {label(l.relation)}
      </span>
      {l.status === 'suggested' && (
        <button type="button" className="rounded p-1 text-accent hover:bg-surface-2" aria-label="Approve suggestion" onClick={() => act(() => maps.updateRelationship(l.linkId, { status: 'approved' }), 'Approved')}>
          <Check className="h-3.5 w-3.5" />
        </button>
      )}
      <button type="button" className="rounded p-1 text-muted hover:bg-surface-2" aria-label={`Unlink ${l.item.title}`} onClick={() => act(() => journal.removeLink(l.linkId), 'Unlinked')}>
        <X className="h-3.5 w-3.5" />
      </button>
    </li>
  );

  return (
    <div className="space-y-3">
      {outgoing.length > 0 && (
        <div>
          <p className="mb-0.5 text-[11px] font-medium uppercase tracking-wide text-muted">Links</p>
          <ul className="space-y-0.5">{outgoing.map(row)}</ul>
        </div>
      )}
      {backlinks.length > 0 && (
        <div>
          <p className="mb-0.5 text-[11px] font-medium uppercase tracking-wide text-muted">Backlinks</p>
          <ul className="space-y-0.5">{backlinks.map(row)}</ul>
        </div>
      )}
      <div>
        <p className="mb-0.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">
          <Sparkles className="h-3 w-3" /> AI-suggested
        </p>
        {suggested.length > 0 ? (
          <ul className="space-y-0.5 border-l-2 border-dashed border-line pl-2">{suggested.map(row)}</ul>
        ) : (
          <p className="text-xs text-muted">None. Suggestions appear here for you to approve (✓) or remove (×).</p>
        )}
        <div className="mt-1">
          <SuggestLinksButton itemId={itemId} />
        </div>
      </div>
      {approved.length === 0 && <p className="text-sm text-muted">Nothing linked yet.</p>}

      <div className="space-y-1.5 border-t border-line pt-2">
        <label className="flex items-center gap-2 text-xs text-muted">
          New link type
          <select value={relation} onChange={(e) => setRelation(e.target.value)} className="h-7 flex-1 rounded-md border border-line bg-surface px-1.5 text-xs text-ink">
            {relTypes
              .filter((t) => t.key !== 'attachment')
              .map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
          <button type="button" className="inline-flex items-center gap-1 text-accent hover:underline" onClick={() => linkExisting(['page'], 'Link a knowledge page')}>
            <Link2 className="h-3.5 w-3.5" /> Page
          </button>
          <button type="button" className="inline-flex items-center gap-1 text-accent hover:underline" onClick={() => linkExisting(['article'], 'Link an article')}>
            <Link2 className="h-3.5 w-3.5" /> Article
          </button>
          <button type="button" className="inline-flex items-center gap-1 text-accent hover:underline" onClick={() => linkExisting(['work_entry', 'meeting'], 'Link a work entry or meeting')}>
            <Link2 className="h-3.5 w-3.5" /> Activity / meeting
          </button>
          <button type="button" className="inline-flex items-center gap-1 text-accent hover:underline" onClick={() => linkExisting(['file'], 'Attach a file from the library', 'attachment')}>
            <Paperclip className="h-3.5 w-3.5" /> Library file
          </button>
          <button type="button" className="inline-flex items-center gap-1 text-accent hover:underline disabled:opacity-50" disabled={uploading} onClick={() => fileInput.current?.click()}>
            <Paperclip className="h-3.5 w-3.5" /> {uploading ? 'Uploading…' : 'Upload attachment'}
          </button>
        </div>
        <input
          ref={fileInput}
          type="file"
          multiple
          accept={docs.ACCEPT}
          className="hidden"
          onChange={async (e) => {
            const list = Array.from(e.target.files ?? []);
            e.target.value = '';
            if (!list.length) return;
            setUploading(true);
            await act(async () => {
              for (const f of list) {
                const { id } = await docs.uploadFile(f);
                await journal.addLink(itemId, id, 'attachment');
              }
            }, list.length === 1 ? 'Attached' : `Attached ${list.length} files`);
            setUploading(false);
          }}
        />
      </div>
    </div>
  );
}
