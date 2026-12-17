'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { FilePlus2, Library, Unlink } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Button, EmptyState, Loading, Menu } from '../ui';
import { ReadingBadge, authorLine } from '../shared';
import { FileList, UploadButton } from '../library/LibraryView';
import { useAction, useCollectionItems } from '@/lib/hooks';
import * as api from '@/lib/api';
import * as docs from '@/lib/docs';
import { openAddArticle, pickItem } from '@/lib/store';
import type { Collection, CollectionTab } from '@/lib/types';
import { openInWindow } from '../library/openInWindow';

/** The Articles and Files tabs of a collection: links into the central library. */
export function ItemsTab({ collection, tab }: { collection: Collection; tab: CollectionTab }) {
  const type = tab.kind === 'articles' ? 'article' : 'file';
  const act = useAction();
  const { data: links, isPending } = useCollectionItems(collection.id, type);
  const ids = useMemo(() => (links ?? []).map((l) => l.itemId), [links]);
  const membershipOf = useMemo(() => Object.fromEntries((links ?? []).map((l) => [l.itemId, l.membershipId])), [links]);

  const { data: articles = [] } = useQuery({
    queryKey: ['collection-articles', ids],
    queryFn: () => docs.articlesByIds(ids),
    enabled: type === 'article' && ids.length > 0,
  });
  const { data: files = [] } = useQuery({
    queryKey: ['collection-files', ids],
    queryFn: () => docs.filesByIds(ids),
    enabled: type === 'file' && ids.length > 0,
  });

  async function addExisting() {
    const item = await pickItem({ title: type === 'article' ? 'Link an article from the library' : 'Link a file from the library', types: [type], exclude: ids });
    if (item) act(() => docs.placeInKindTab(item.id, collection.id, tab.kind), 'Linked to this collection');
  }

  const unlink = (itemId: string) => (
    <Menu
      label="Options"
      items={[
        {
          label: 'Remove from this collection',
          icon: <Unlink className="h-4 w-4" />,
          onClick: () => act(() => api.removeMembership(membershipOf[itemId]), 'Removed — still in the library'),
        },
      ]}
    />
  );

  const toolbar = (
    <div className="flex flex-wrap items-center gap-2">
      <p className="flex-1 text-sm text-muted">
        {type === 'article' ? 'Articles' : 'Files'} linked here also live in the central library — stored once.
      </p>
      <Button size="sm" onClick={addExisting}>
        <Library className="h-4 w-4" /> Link existing
      </Button>
      {type === 'article' ? (
        <Button size="sm" variant="primary" onClick={() => openAddArticle({ collectionId: collection.id })}>
          <FilePlus2 className="h-4 w-4" /> Add article
        </Button>
      ) : (
        <UploadButton collectionId={collection.id} label="Upload" />
      )}
    </div>
  );

  if (isPending) return <Loading />;
  return (
    <div className="space-y-4">
      {toolbar}
      {ids.length === 0 ? (
        <EmptyState title={type === 'article' ? 'No articles linked yet' : 'No files linked yet'}>
          {type === 'article' ? 'Add one by DOI, link or PDF, or link one already in your library.' : 'Upload documents here, or link files already in your library.'}
        </EmptyState>
      ) : type === 'article' ? (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {articles.map((a) => (
            <li key={a.id} className="flex items-center gap-1 pr-1">
              <Link href={`/articles/${a.id}`} className="min-w-0 flex-1 px-4 py-3 hover:bg-surface-2" onClick={(e) => openInWindow(e, a.id)}>
                <div className="flex items-start gap-2">
                  <span className="min-w-0 flex-1 font-medium leading-snug text-ink">{a.title}</span>
                  <ReadingBadge status={a.reading_status} />
                </div>
                <p className="mt-0.5 truncate text-sm text-muted">{[authorLine(a.authors), a.journal, a.published_date.slice(0, 4)].filter(Boolean).join(' · ')}</p>
              </Link>
              {unlink(a.id)}
            </li>
          ))}
        </ul>
      ) : (
        <FileList files={files} actions={(f) => unlink(f.id)} />
      )}
    </div>
  );
}
