'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { Link2, Paperclip, X } from 'lucide-react';
import { useAction, useLinks } from '@/lib/hooks';
import * as journal from '@/lib/journal';
import * as docs from '@/lib/docs';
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
            : `/pages/${id}`;

const RELATION_LABEL: Record<string, string> = {
  related_to: 'Related',
  attachment: 'Attachment',
  derived_from: 'Saved from here',
};

/** Related articles, knowledge pages and attachments of any item. */
export function LinkedItems({ itemId }: { itemId: string }) {
  const act = useAction();
  const { data: links = [] } = useLinks(itemId);
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const linkedIds = links.map((l) => l.item.id);

  async function linkExisting(types: ItemType[], relation: string, title: string) {
    const item = await pickItem({ title, types, exclude: [itemId, ...linkedIds] });
    if (item) act(() => journal.addLink(itemId, item.id, relation), 'Linked');
  }

  return (
    <div className="space-y-2">
      {links.length > 0 ? (
        <ul className="space-y-1">
          {links.map((l) => (
            <li key={l.linkId} className="flex items-center gap-2 rounded-lg px-1 py-1 text-sm">
              <span>{ITEM_ICON[l.item.item_type] ?? '•'}</span>
              <Link href={itemHref(l.item.item_type, l.item.id)} className="min-w-0 flex-1 truncate text-ink hover:underline">
                {l.item.title}
              </Link>
              <span className="text-xs text-muted">{RELATION_LABEL[l.relation] ?? l.relation.replace(/_/g, ' ')}</span>
              <button type="button" className="rounded p-1 text-muted hover:bg-surface-2" aria-label={`Unlink ${l.item.title}`} onClick={() => act(() => journal.removeLink(l.linkId), 'Unlinked')}>
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Nothing linked yet.</p>
      )}
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
        <button type="button" className="inline-flex items-center gap-1 text-accent hover:underline" onClick={() => linkExisting(['article'], 'related_to', 'Link an article')}>
          <Link2 className="h-3.5 w-3.5" /> Article
        </button>
        <button type="button" className="inline-flex items-center gap-1 text-accent hover:underline" onClick={() => linkExisting(['page'], 'related_to', 'Link a knowledge page')}>
          <Link2 className="h-3.5 w-3.5" /> Knowledge page
        </button>
        <button type="button" className="inline-flex items-center gap-1 text-accent hover:underline" onClick={() => linkExisting(['work_entry', 'meeting'], 'related_to', 'Link a work entry or meeting')}>
          <Link2 className="h-3.5 w-3.5" /> Activity / meeting
        </button>
        <button type="button" className="inline-flex items-center gap-1 text-accent hover:underline" onClick={() => linkExisting(['file'], 'attachment', 'Attach a file from the library')}>
          <Paperclip className="h-3.5 w-3.5" /> Library file
        </button>
        <button type="button" className="inline-flex items-center gap-1 text-accent hover:underline disabled:opacity-50" disabled={uploading} onClick={() => fileInput.current?.click()}>
          <Paperclip className="h-3.5 w-3.5" /> {uploading ? 'Uploading…' : 'Upload attachment'}
        </button>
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
