'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { Button, EmptyState, Loading, Segmented } from './ui';
import { useAction, useArchive, useTrash } from '@/lib/hooks';
import * as api from '@/lib/api';
import { confirmAction } from '@/lib/store';
import { timeAgo } from '@/lib/utils';
import { ITEM_ICON } from '@/lib/constants';

const itemHref = (t: string, id: string) =>
  t === 'article' ? `/articles/${id}` : t === 'file' ? `/files/${id}` : t === 'capture' ? `/inbox?item=${id}` : t === 'work_entry' ? `/journal/${id}` : t === 'meeting' ? `/meetings/${id}` : t === 'map' ? `/maps/${id}` : t === 'ai_conversation' ? `/ai?c=${id}` : t === 'highlight' ? `/highlights/${id}` : `/go/${id}`;

export function TrashView() {
  const [view, setView] = useState<'trash' | 'archive'>('trash');
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif text-3xl text-ink">Archive & Trash</h1>
        <Segmented
          label="Show"
          value={view}
          onChange={setView}
          options={[
            { id: 'trash', label: 'Trash' },
            { id: 'archive', label: 'Archive' },
          ]}
        />
      </div>
      <div className="mt-6">{view === 'trash' ? <Trash /> : <ArchiveList />}</div>
    </div>
  );
}

function Trash() {
  const act = useAction();
  const { data, isPending } = useTrash();
  if (isPending || !data) return <Loading />;
  const empty = !data.collections.length && !data.pages.length && !data.items.length;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted">Items stay here until you delete them permanently.</p>
        {!empty && (
          <Button
            size="sm"
            variant="danger"
            onClick={async () => {
              const ok = await confirmAction({
                title: 'Empty the trash?',
                message: `This permanently deletes ${data.collections.length} collection(s), ${data.pages.length} page(s) and ${data.items.length} other item(s), including stored files. Pages that also live in other collections are kept. This cannot be undone.`,
                confirm: 'Delete permanently',
                danger: true,
              });
              if (!ok) return;
              act(async () => {
                for (const c of data.collections) await api.purgeCollection(c.id);
                for (const p of data.pages) await api.purgePage(p.id).catch(() => {}); // may already be gone with its parent
                for (const it of data.items) await api.purgeItem(it);
              }, 'Trash emptied');
            }}
          >
            <Trash2 className="h-4 w-4" /> Empty trash
          </Button>
        )}
      </div>
      {empty ? (
        <EmptyState title="The trash is empty" />
      ) : (
        <>
          {data.collections.length > 0 && (
            <Group title="Collections">
              {data.collections.map((c) => (
                <Row
                  key={c.id}
                  icon={c.icon}
                  title={c.name}
                  meta={`Deleted ${timeAgo(c.deleted_at)}`}
                  onRestore={() => act(() => api.restoreCollection(c.id), 'Collection restored')}
                  onDelete={async () => {
                    const ok = await confirmAction({
                      title: `Delete “${c.name}” permanently?`,
                      message: 'Its tabs and folders are deleted, and so are pages that exist only in this collection. Pages also saved in other collections are kept. This cannot be undone.',
                      confirm: 'Delete permanently',
                      danger: true,
                    });
                    if (ok) act(() => api.purgeCollection(c.id), 'Deleted permanently');
                  }}
                />
              ))}
            </Group>
          )}
          {data.items.length > 0 && (
            <Group title="Articles, files, captures & journal">
              {data.items.map((it) => (
                <Row
                  key={it.id}
                  icon={ITEM_ICON[it.item_type] ?? '•'}
                  title={it.title}
                  href={itemHref(it.item_type, it.id)}
                  meta={`Deleted ${timeAgo(it.deleted_at)}`}
                  onRestore={() => act(() => api.restoreItem(it.id), 'Restored')}
                  onDelete={async () => {
                    const ok = await confirmAction({
                      title: `Delete “${it.title}” permanently?`,
                      message: it.item_type === 'file' ? 'The stored original file and its highlights are deleted. This cannot be undone.' : 'This cannot be undone.',
                      confirm: 'Delete permanently',
                      danger: true,
                    });
                    if (ok) act(() => api.purgeItem(it), 'Deleted permanently');
                  }}
                />
              ))}
            </Group>
          )}
          {data.pages.length > 0 && (
            <Group title="Pages">
              {data.pages.map((p) => (
                <Row
                  key={p.id}
                  icon={p.icon}
                  title={p.title}
                  href={`/pages/${p.id}`}
                  meta={`Deleted ${timeAgo(p.deleted_at)}${p.parent_page_id ? ' · sub-page' : ''}`}
                  onRestore={() => act(() => api.restorePage(p.id), 'Page restored')}
                  onDelete={async () => {
                    const ok = await confirmAction({
                      title: `Delete “${p.title}” permanently?`,
                      message: 'The page, its tabs, content and sub-pages are deleted. This cannot be undone.',
                      confirm: 'Delete permanently',
                      danger: true,
                    });
                    if (ok) act(() => api.purgePage(p.id), 'Deleted permanently');
                  }}
                />
              ))}
            </Group>
          )}
        </>
      )}
    </div>
  );
}

function ArchiveList() {
  const act = useAction();
  const { data, isPending } = useArchive();
  if (isPending || !data) return <Loading />;
  if (!data.collections.length && !data.pages.length && !data.items.length)
    return <EmptyState title="Nothing archived">Archive collections or pages you want out of the way but not deleted.</EmptyState>;
  return (
    <div className="space-y-6">
      {data.collections.length > 0 && (
        <Group title="Collections">
          {data.collections.map((c) => (
            <Row
              key={c.id}
              icon={c.icon}
              title={c.name}
              href={`/collections/${c.id}`}
              meta={`Archived ${timeAgo(c.archived_at)}`}
              onRestore={() => act(() => api.archiveCollection(c.id, false), 'Unarchived')}
              restoreLabel="Unarchive"
            />
          ))}
        </Group>
      )}
      {data.items.length > 0 && (
        <Group title="Articles, files, captures & journal">
          {data.items.map((it) => (
            <Row
              key={it.id}
              icon={ITEM_ICON[it.item_type] ?? '•'}
              title={it.title}
              href={itemHref(it.item_type, it.id)}
              meta={`Archived ${timeAgo(it.archived_at)}`}
              onRestore={() => act(() => api.archiveItem(it.id, false), 'Unarchived')}
              restoreLabel="Unarchive"
            />
          ))}
        </Group>
      )}
      {data.pages.length > 0 && (
        <Group title="Pages">
          {data.pages.map((p) => (
            <Row
              key={p.id}
              icon={p.icon}
              title={p.title}
              href={`/pages/${p.id}`}
              meta={`Archived ${timeAgo(p.archived_at)}`}
              onRestore={() => act(() => api.archivePage(p.id, false), 'Unarchived')}
              restoreLabel="Unarchive"
            />
          ))}
        </Group>
      )}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{title}</h2>
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">{children}</ul>
    </section>
  );
}

function Row({
  icon,
  title,
  meta,
  href,
  onRestore,
  onDelete,
  restoreLabel = 'Restore',
}: {
  icon: string;
  title: string;
  meta: string;
  href?: string;
  onRestore: () => void;
  onDelete?: () => void;
  restoreLabel?: string;
}) {
  const label = (
    <>
      <span className="text-lg">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-ink">{title}</span>
        <span className="block text-xs text-muted">{meta}</span>
      </span>
    </>
  );
  return (
    <li className="flex items-center gap-2 px-3 py-2.5">
      {href ? (
        <Link href={href} className="flex min-w-0 flex-1 items-center gap-3 hover:underline">
          {label}
        </Link>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-3">{label}</div>
      )}
      <Button size="sm" onClick={onRestore}>
        <RotateCcw className="h-4 w-4" /> <span className="hidden sm:inline">{restoreLabel}</span>
      </Button>
      {onDelete && (
        <Button size="sm" variant="ghost" className="text-danger" onClick={onDelete} aria-label="Delete permanently">
          <Trash2 className="h-4 w-4" />
        </Button>
      )}
    </li>
  );
}
