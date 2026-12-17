'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  ChevronRight,
  FilePlus2,
  FolderInput,
  FolderPlus,
  Library,
  Pencil,
  Trash2,
  Unlink,
} from 'lucide-react';
import { Button, EmptyState, Menu } from '../ui';
import { PageViews } from '../pages/PageViews';
import { useAction } from '@/lib/hooks';
import * as api from '@/lib/api';
import { confirmAction, openMoveDialog, promptText, toast } from '@/lib/store';
import { VIEW_MODES } from '@/lib/constants';
import type { Collection, CollectionTab, Folder, Placement, ViewMode } from '@/lib/types';

export function PagesTab({
  collection,
  tab,
  tabs,
  folders,
  placements,
  folderId,
}: {
  collection: Collection;
  tab: CollectionTab;
  tabs: CollectionTab[];
  folders: Folder[];
  placements: Placement[];
  folderId: string | null;
}) {
  const router = useRouter();
  const act = useAction();

  // Items without a tab belong to the collection's first pages tab.
  const primaryTabId = useMemo(
    () => tabs.find((t) => t.kind === 'pages')?.id ?? tabs.find((t) => t.kind === 'custom')?.id ?? null,
    [tabs],
  );
  const inTab = (tabId: string | null) => tabId === tab.id || (tabId === null && tab.id === primaryTabId);

  const tabFolders = folders.filter((f) => inTab(f.tab_id));
  const folderIds = new Set(tabFolders.map((f) => f.id));
  const tabPages = placements.filter((p) => inTab(p.tab_id));
  const current = folderId && folderIds.has(folderId) ? tabFolders.find((f) => f.id === folderId)! : null;

  const childFolders = tabFolders.filter((f) => (f.parent_id && folderIds.has(f.parent_id) ? f.parent_id : null) === (current?.id ?? null));
  const pages = tabPages.filter((p) => (p.folder_id && folderIds.has(p.folder_id) ? p.folder_id : null) === (current?.id ?? null));

  const mode: ViewMode = tab.view_mode ?? collection.default_view;

  const crumbs: Folder[] = [];
  for (let f = current; f; f = f.parent_id ? (tabFolders.find((x) => x.id === f!.parent_id) ?? null) : null) crumbs.unshift(f);

  const folderHref = (id: string | null) => `/collections/${collection.id}?tab=${tab.id}${id ? `&folder=${id}` : ''}`;

  async function newPage() {
    let id = '';
    if (await act(async () => void (id = await api.createPage({ collectionId: collection.id, tabId: tab.id, folderId: current?.id ?? null }))))
      router.push(`/pages/${id}`);
  }

  async function newFolder() {
    const name = await promptText({ title: 'New folder', label: 'Folder name', confirm: 'Create folder' });
    if (name) act(() => api.createFolder(collection.id, tab.id, current?.id ?? null, name));
  }

  const pageActions = (p: Placement) => {
    const siblings = (mode === 'folders' ? tabPages.filter((x) => x.folder_id === p.folder_id) : pages).map((x) => x.placement_id);
    const i = siblings.indexOf(p.placement_id);
    return (
      <Menu
        label={`Options for ${p.title}`}
        items={[
          { label: 'Move up', icon: <ArrowUp className="h-4 w-4" />, disabled: i <= 0, onClick: () => act(() => api.moveInList('collection_memberships', siblings, i, -1)) },
          {
            label: 'Move down',
            icon: <ArrowDown className="h-4 w-4" />,
            disabled: i < 0 || i >= siblings.length - 1,
            onClick: () => act(() => api.moveInList('collection_memberships', siblings, i, 1)),
          },
          'sep',
          { label: 'Move to…', icon: <FolderInput className="h-4 w-4" />, onClick: () => openMoveDialog({ pageId: p.id, placementId: p.placement_id, title: p.title }) },
          { label: 'Also add to collection…', icon: <Library className="h-4 w-4" />, onClick: () => openMoveDialog({ pageId: p.id, title: p.title }) },
          {
            label: 'Remove from this collection',
            icon: <Unlink className="h-4 w-4" />,
            onClick: async () => {
              const homes = await api.listMemberships(p.id);
              if (homes.length <= 1) {
                toast('This is the page’s only collection. Use “Move to…” or move it to the trash instead.', 'error');
                return;
              }
              act(() => api.removeMembership(p.placement_id), 'Removed from this collection');
            },
          },
          'sep',
          { label: 'Archive', icon: <Archive className="h-4 w-4" />, onClick: () => act(() => api.archivePage(p.id, true), 'Archived') },
          { label: 'Move to trash', icon: <Trash2 className="h-4 w-4" />, danger: true, onClick: () => act(() => api.trashPage(p.id), 'Moved to trash') },
        ]}
      />
    );
  };

  const folderActions = (f: Folder) => (
    <Menu
      label={`Options for folder ${f.name}`}
      items={[
        {
          label: 'Rename',
          icon: <Pencil className="h-4 w-4" />,
          onClick: async () => {
            const name = await promptText({ title: 'Rename folder', initial: f.name });
            if (name) act(() => api.renameFolder(f.id, name));
          },
        },
        {
          label: 'Delete folder',
          icon: <Trash2 className="h-4 w-4" />,
          danger: true,
          onClick: async () => {
            const ok = await confirmAction({
              title: `Delete folder “${f.name}”?`,
              message: 'Pages and sub-folders inside it are kept and move up to the top of this tab.',
              confirm: 'Delete folder',
              danger: true,
            });
            if (ok && (await act(() => api.deleteFolder(f.id), 'Folder deleted')) && current?.id === f.id) router.push(folderHref(null));
          },
        },
      ]}
    />
  );

  const empty = pages.length === 0 && childFolders.length === 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label="Folder path" className="flex min-w-0 flex-1 flex-wrap items-center gap-1 text-sm">
          {mode !== 'folders' && (
            <>
              <Link href={folderHref(null)} className={current ? 'text-muted hover:text-ink' : 'font-medium text-ink'}>
                {tab.name}
              </Link>
              {crumbs.map((f) => (
                <span key={f.id} className="flex items-center gap-1">
                  <ChevronRight className="h-3.5 w-3.5 text-muted" />
                  <Link href={folderHref(f.id)} className={f.id === current?.id ? 'font-medium text-ink' : 'text-muted hover:text-ink'}>
                    {f.name}
                  </Link>
                </span>
              ))}
            </>
          )}
        </nav>
        <label className="flex items-center gap-1.5 text-sm text-muted">
          <span className="sr-only sm:not-sr-only">View</span>
          <select
            value={mode}
            onChange={(e) => act(() => api.updateTab(tab.id, { view_mode: e.target.value as ViewMode }))}
            className="h-8 rounded-lg border border-line bg-surface px-2 text-sm text-ink"
            aria-label="Display format"
          >
            {VIEW_MODES.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
        <Button size="sm" onClick={newFolder}>
          <FolderPlus className="h-4 w-4" /> Folder
        </Button>
        <Button size="sm" variant="primary" onClick={newPage}>
          <FilePlus2 className="h-4 w-4" /> New page
        </Button>
      </div>

      {(mode === 'folders' ? tabPages.length === 0 && tabFolders.length === 0 : empty) ? (
        <EmptyState
          title={current ? 'This folder is empty' : 'Nothing here yet'}
          action={
            <Button variant="primary" onClick={newPage}>
              <FilePlus2 className="h-4 w-4" /> Create a page
            </Button>
          }
        >
          Pages can live directly in this tab, or in folders when you need more structure.
        </EmptyState>
      ) : (
        <PageViews
          mode={mode}
          pages={pages}
          folders={childFolders}
          onOpenFolder={(id) => router.push(folderHref(id))}
          actions={pageActions}
          folderActions={folderActions}
          allFolders={tabFolders}
          allPages={tabPages}
        />
      )}
    </div>
  );
}
