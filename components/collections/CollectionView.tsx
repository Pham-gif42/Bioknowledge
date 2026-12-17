'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Copy,
  Eye,
  EyeOff,
  LayoutList,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { Button, EmptyState, Loading, Menu, Modal, PhaseBadge } from '../ui';
import { PagesTab } from './PagesTab';
import { OverviewTab } from './OverviewTab';
import { ItemsTab } from './ItemsTab';
import { ActivitiesTab } from './ActivitiesTab';
import { ConnectionsTab } from './ConnectionsTab';
import { useAction, useCollection, useFolders, usePlacements, useTabs } from '@/lib/hooks';
import * as api from '@/lib/api';
import { confirmAction, openCollectionEditor, promptText } from '@/lib/store';
import { TAB_KINDS } from '@/lib/constants';
import { cn, safeUrl } from '@/lib/utils';
import type { Collection, CollectionTab } from '@/lib/types';

export function CollectionView({ id, tabId, folderId }: { id: string; tabId: string | null; folderId: string | null }) {
  const router = useRouter();
  const act = useAction();
  const { data: collection, isPending } = useCollection(id);
  const { data: tabs = [] } = useTabs(id);
  const { data: folders = [] } = useFolders(id);
  const { data: placements = [] } = usePlacements(id);
  const [managing, setManaging] = useState(false);

  if (isPending) return <Loading />;
  if (!collection) {
    return (
      <div className="mx-auto max-w-xl p-6">
        <EmptyState title="Collection not found">It may have been permanently deleted.</EmptyState>
      </div>
    );
  }

  const visible = tabs.filter((t) => !t.is_hidden);
  const active = tabs.find((t) => t.id === tabId) ?? visible[0] ?? null;
  const goTab = (t: CollectionTab) => router.push(`/collections/${id}?tab=${t.id}`);
  const cover = safeUrl(collection.cover_url);

  const tabMenu = (t: CollectionTab) => {
    const idx = tabs.findIndex((x) => x.id === t.id);
    const ids = tabs.map((x) => x.id);
    return [
      {
        label: 'Rename',
        icon: <Pencil className="h-4 w-4" />,
        onClick: async () => {
          const name = await promptText({ title: 'Rename tab', initial: t.name });
          if (name) act(() => api.updateTab(t.id, { name }));
        },
      },
      {
        label: 'Duplicate (settings only)',
        icon: <Copy className="h-4 w-4" />,
        onClick: () => act(() => api.duplicateTab(t), 'Tab duplicated'),
      },
      { label: 'Move left', icon: <ArrowLeft className="h-4 w-4" />, disabled: idx === 0, onClick: () => act(() => api.moveInList('collection_tabs', ids, idx, -1)) },
      {
        label: 'Move right',
        icon: <ArrowRight className="h-4 w-4" />,
        disabled: idx === tabs.length - 1,
        onClick: () => act(() => api.moveInList('collection_tabs', ids, idx, 1)),
      },
      { label: 'Hide tab', icon: <EyeOff className="h-4 w-4" />, onClick: () => act(() => api.updateTab(t.id, { is_hidden: true }), 'Tab hidden — show it again from “Manage tabs”') },
      'sep' as const,
      {
        label: 'Delete tab',
        icon: <Trash2 className="h-4 w-4" />,
        danger: true,
        onClick: async () => {
          const ok = await confirmAction({
            title: `Delete “${t.name}”?`,
            message: 'Any pages and folders in this tab move to another pages tab in this collection. Nothing is deleted except the tab itself.',
            confirm: 'Delete tab',
            danger: true,
          });
          if (ok && (await act(() => api.deleteTab(t.id), 'Tab deleted'))) router.push(`/collections/${id}`);
        },
      },
    ];
  };

  return (
    <div className="pb-16">
      {/* Header */}
      <div className="relative h-28 sm:h-36" style={{ background: `linear-gradient(135deg, ${collection.color}, ${collection.color}aa)` }}>
        {cover && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
        )}
      </div>
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="-mt-8 flex flex-wrap items-end gap-3">
          <span className="flex h-16 w-16 items-center justify-center rounded-2xl border border-line bg-surface text-4xl shadow-sm">
            {collection.icon}
          </span>
          <div className="min-w-0 flex-1 pb-1">
            <h1 className="truncate font-serif text-3xl text-ink">{collection.name}</h1>
          </div>
          <div className="flex items-center gap-1 pb-1">
            <Button size="sm" onClick={() => openCollectionEditor(collection)}>
              <Pencil className="h-4 w-4" /> Edit
            </Button>
            <CollectionMenu collection={collection} onManageTabs={() => setManaging(true)} />
          </div>
        </div>
        {collection.description && <p className="mt-3 max-w-3xl text-sm text-muted">{collection.description}</p>}

        {(collection.deleted_at || collection.archived_at) && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm">
            <span className="flex-1">{collection.deleted_at ? 'This collection is in the trash.' : 'This collection is archived.'}</span>
            <Button
              size="sm"
              onClick={() =>
                act(
                  () => (collection.deleted_at ? api.restoreCollection(collection.id) : api.archiveCollection(collection.id, false)),
                  'Restored',
                )
              }
            >
              <RotateCcw className="h-4 w-4" /> Restore
            </Button>
          </div>
        )}

        {/* Tabs */}
        <div className="mt-6 flex items-center gap-1 overflow-x-auto border-b border-line" role="tablist">
          {visible.map((t) => {
            const isActive = active?.id === t.id;
            return (
              <div key={t.id} className="group flex shrink-0 items-center">
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => goTab(t)}
                  className={cn(
                    '-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm transition-colors',
                    isActive ? 'font-medium text-ink' : 'border-transparent text-muted hover:text-ink',
                  )}
                  style={isActive ? { borderColor: collection.color } : undefined}
                >
                  {t.name}
                  {TAB_KINDS[t.kind].phase && <PhaseBadge phase={TAB_KINDS[t.kind].phase!} />}
                </button>
                {isActive && <Menu label={`Options for ${t.name} tab`} items={tabMenu(t)} align="left" />}
              </div>
            );
          })}
          <button
            type="button"
            onClick={async () => {
              const name = await promptText({ title: 'Add a tab', label: 'Tab name', placeholder: 'e.g. Protocols', confirm: 'Add tab' });
              if (!name) return;
              const box: { tab?: CollectionTab } = {};
              const ok = await act(async () => {
                box.tab = await api.addTab(id, name);
              });
              if (ok && box.tab) goTab(box.tab);
            }}
            className="ml-1 flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-medium text-accent hover:bg-accent-soft"
          >
            <Plus className="h-4 w-4" /> Add tab
          </button>
        </div>

        <div className="pt-5">
          {!active ? (
            <EmptyState
              title="All tabs are hidden"
              action={<Button onClick={() => setManaging(true)}>Manage tabs</Button>}
            >
              Show a tab again, or add a new one.
            </EmptyState>
          ) : active.kind === 'overview' ? (
            <OverviewTab collection={collection} tabs={visible} placements={placements} />
          ) : active.kind === 'pages' || active.kind === 'custom' ? (
            <PagesTab
              key={active.id}
              collection={collection}
              tab={active}
              tabs={tabs}
              folders={folders}
              placements={placements}
              folderId={folderId}
            />
          ) : active.kind === 'connections' ? (
            <ConnectionsTab key={active.id} collection={collection} />
          ) : active.kind === 'activities' ? (
            <ActivitiesTab key={active.id} collection={collection} />
          ) : active.kind === 'articles' || active.kind === 'files' ? (
            <ItemsTab key={active.id} collection={collection} tab={active} />
          ) : (
            <ComingSoonTab tab={active} />
          )}
        </div>
      </div>
      {managing && <ManageTabs collection={collection} tabs={tabs} onClose={() => setManaging(false)} />}
    </div>
  );
}

function ComingSoonTab({ tab }: { tab: CollectionTab }) {
  const info = TAB_KINDS[tab.kind];
  return (
    <EmptyState icon={<LayoutList />} title={`${tab.name} — coming in Phase ${info.phase}`}>
      {info.blurb} The tab is already part of this collection, so anything added later appears here automatically. You can
      rename, hide or delete it now.
    </EmptyState>
  );
}

function CollectionMenu({ collection, onManageTabs }: { collection: Collection; onManageTabs: () => void }) {
  const router = useRouter();
  const act = useAction();
  return (
    <Menu
      label="Collection options"
      items={[
        { label: 'Manage tabs', icon: <LayoutList className="h-4 w-4" />, onClick: onManageTabs },
        { label: 'Ask AI about this collection', icon: <span className="text-sm">🤖</span>, onClick: () => router.push(`/ai?collection=${collection.id}`) },
        {
          label: 'Duplicate structure',
          icon: <Copy className="h-4 w-4" />,
          hint: 'tabs & folders',
          onClick: async () => {
            let newId = '';
            if (await act(async () => void (newId = await api.duplicateCollection(collection.id)), 'Collection duplicated'))
              router.push(`/collections/${newId}`);
          },
        },
        collection.archived_at
          ? { label: 'Unarchive', icon: <RotateCcw className="h-4 w-4" />, onClick: () => act(() => api.archiveCollection(collection.id, false), 'Unarchived') }
          : {
              label: 'Archive',
              icon: <Archive className="h-4 w-4" />,
              onClick: () => act(() => api.archiveCollection(collection.id, true), 'Archived — find it under Archive & Trash'),
            },
        'sep',
        !collection.deleted_at && {
          label: 'Move to trash',
          icon: <Trash2 className="h-4 w-4" />,
          danger: true,
          onClick: async () => {
            const ok = await confirmAction({
              title: `Move “${collection.name}” to the trash?`,
              message: 'You can restore it from Archive & Trash. Pages that are also saved in other collections stay available there.',
              confirm: 'Move to trash',
              danger: true,
            });
            if (ok && (await act(() => api.trashCollection(collection.id), 'Moved to trash'))) router.push('/');
          },
        },
      ]}
    />
  );
}

function ManageTabs({ collection, tabs, onClose }: { collection: Collection; tabs: CollectionTab[]; onClose: () => void }) {
  const act = useAction();
  const ids = tabs.map((t) => t.id);
  return (
    <Modal title={`Tabs in ${collection.name}`} onClose={onClose} footer={<Button onClick={onClose}>Done</Button>}>
      <ul className="space-y-1">
        {tabs.map((t, i) => (
          <li key={t.id} className="flex items-center gap-1 rounded-lg border border-line px-2 py-1.5">
            <button
              type="button"
              className="rounded p-1.5 text-muted hover:bg-surface-2"
              onClick={() => act(() => api.updateTab(t.id, { is_hidden: !t.is_hidden }))}
              aria-label={t.is_hidden ? `Show ${t.name}` : `Hide ${t.name}`}
              title={t.is_hidden ? 'Show' : 'Hide'}
            >
              {t.is_hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4 text-accent" />}
            </button>
            <span className={cn('flex-1 truncate text-sm', t.is_hidden && 'text-muted line-through')}>{t.name}</span>
            {TAB_KINDS[t.kind].phase && <PhaseBadge phase={TAB_KINDS[t.kind].phase!} />}
            <button
              type="button"
              className="rounded p-1.5 text-muted hover:bg-surface-2"
              onClick={async () => {
                const name = await promptText({ title: 'Rename tab', initial: t.name });
                if (name) act(() => api.updateTab(t.id, { name }));
              }}
              aria-label={`Rename ${t.name}`}
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button type="button" className="rounded p-1.5 text-muted hover:bg-surface-2 disabled:opacity-30" disabled={i === 0} onClick={() => act(() => api.moveInList('collection_tabs', ids, i, -1))} aria-label="Move up">
              <ArrowLeft className="h-3.5 w-3.5 rotate-90" />
            </button>
            <button type="button" className="rounded p-1.5 text-muted hover:bg-surface-2 disabled:opacity-30" disabled={i === tabs.length - 1} onClick={() => act(() => api.moveInList('collection_tabs', ids, i, 1))} aria-label="Move down">
              <ArrowRight className="h-3.5 w-3.5 rotate-90" />
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
