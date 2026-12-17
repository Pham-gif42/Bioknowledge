'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronRight,
  FilePlus2,
  FolderInput,
  ImageIcon,
  Library,
  Maximize2,
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
  PenLine,
  Pencil,
  Plus,
  RotateCcw,
  Star,
  Trash2,
} from 'lucide-react';
import { AutoTextarea, Button, EmptyState, IconButton, Loading, Menu } from '../ui';
import { PageEditor } from './PageEditor';
import { PageInfoPanel } from './PageInfoPanel';
import { TagRow } from './TagRow';
import { PageLink } from './PageViews';
import { useAction, useBlock, useChildPages, useMemberships, usePage, usePageTabs, useRefresh } from '@/lib/hooks';
import * as api from '@/lib/api';
import { confirmAction, openMoveDialog, openQuickNote, promptText, setSaveState, toast } from '@/lib/store';
import { PAGE_ICONS } from '@/lib/constants';
import { cn, errorMessage, safeUrl } from '@/lib/utils';
import type { PageRow, PageTab } from '@/lib/types';

export function PageView({ id }: { id: string }) {
  const { data: page, isPending } = usePage(id);
  const opened = useRef(false);

  useEffect(() => {
    if (page && !page.deleted_at && !opened.current) {
      opened.current = true;
      api.markOpened(id).catch(() => {});
    }
  }, [page, id]);

  if (isPending) return <Loading />;
  if (!page) {
    return (
      <div className="mx-auto max-w-xl p-6">
        <EmptyState title="Page not found">It may have been permanently deleted.</EmptyState>
      </div>
    );
  }
  return <PageBody page={page} />;
}

function PageBody({ page }: { page: PageRow }) {
  const router = useRouter();
  const act = useAction();
  const refresh = useRefresh();
  const { data: tabs = [] } = usePageTabs(page.id);
  const { data: memberships = [] } = useMemberships(page.id);
  const { data: children = [] } = useChildPages(page.id);
  const [parent, setParent] = useState<PageRow | null>(null);

  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [editing, setEditing] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [panel, setPanel] = useState(false);

  useEffect(() => {
    setPanel(window.innerWidth >= 1280);
  }, []);

  useEffect(() => {
    if (page.parent_page_id) api.getPage(page.parent_page_id).then(setParent).catch(() => setParent(null));
    else setParent(null);
  }, [page.parent_page_id]);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0] ?? null;
  const home = memberships.find((m) => m.collections && !m.collections.deleted_at) ?? null;
  const readOnly = Boolean(page.deleted_at);

  const menu = [
    home
      ? { label: 'Move to…', icon: <FolderInput className="h-4 w-4" />, onClick: () => openMoveDialog({ pageId: page.id, placementId: home.id, title: page.title }) }
      : null,
    { label: 'Add to collection…', icon: <Library className="h-4 w-4" />, onClick: () => openMoveDialog({ pageId: page.id, title: page.title }) },
    { label: 'New sub-page', icon: <FilePlus2 className="h-4 w-4" />, onClick: () => openQuickNote({ parentPageId: page.id }) },
    {
      label: page.cover_url ? 'Change cover image' : 'Add cover image',
      icon: <ImageIcon className="h-4 w-4" />,
      onClick: async () => {
        const url = await promptText({ title: 'Cover image', label: 'Image URL (https://…)', initial: page.cover_url ?? '' });
        if (url === null) return;
        if (!safeUrl(url)) return toast('That doesn’t look like a web address.', 'error');
        act(() => api.updatePage(page.id, { cover_url: url }));
      },
    },
    page.cover_url ? { label: 'Remove cover image', icon: <ImageIcon className="h-4 w-4" />, onClick: () => act(() => api.updatePage(page.id, { cover_url: null })) } : null,
    'sep' as const,
    page.archived_at
      ? { label: 'Unarchive', icon: <RotateCcw className="h-4 w-4" />, onClick: () => act(() => api.archivePage(page.id, false), 'Unarchived') }
      : { label: 'Archive', icon: <Archive className="h-4 w-4" />, onClick: () => act(() => api.archivePage(page.id, true), 'Archived — find it under Archive & Trash') },
    {
      label: 'Move to trash',
      icon: <Trash2 className="h-4 w-4" />,
      danger: true,
      onClick: async () => {
        const ok = await confirmAction({
          title: 'Move this page to the trash?',
          message: children.length ? 'Its sub-pages go to the trash with it. You can restore them together.' : 'You can restore it from Archive & Trash.',
          confirm: 'Move to trash',
          danger: true,
        });
        if (ok && (await act(() => api.trashPage(page.id), 'Moved to trash'))) router.push(home ? `/collections/${home.collection_id}` : '/');
      },
    },
  ];

  const cover = safeUrl(page.cover_url);

  return (
    <div className="flex min-h-full">
      <div className="min-w-0 flex-1">
        {cover && !fullscreen && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover} alt="" className="h-36 w-full object-cover sm:h-48" referrerPolicy="no-referrer" />
        )}
        <div
          className={cn(
            'mx-auto max-w-3xl px-4 pb-24 pt-6 sm:px-8',
            fullscreen && 'fixed inset-0 z-40 max-w-none overflow-y-auto bg-bg sm:px-[max(2rem,calc((100vw-52rem)/2))]',
          )}
        >
          {/* Breadcrumb and toolbar */}
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <nav aria-label="Location" className="flex min-w-0 flex-1 items-center gap-1 text-sm text-muted">
              {home?.collections && (
                <Link href={`/collections/${home.collection_id}`} className="truncate hover:text-ink">
                  {home.collections.icon} {home.collections.name}
                </Link>
              )}
              {parent && (
                <>
                  {home?.collections && <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
                  <Link href={`/pages/${parent.id}`} className="truncate hover:text-ink">
                    {parent.icon} {parent.title}
                  </Link>
                </>
              )}
            </nav>
            <div className="flex items-center gap-0.5">
              <IconButton
                label={page.is_favorite ? 'Remove from favorites' : 'Add to favorites'}
                onClick={() => act(() => api.updateItem(page.id, { is_favorite: !page.is_favorite }))}
              >
                <Star className={cn('h-4 w-4', page.is_favorite && 'fill-current text-amber-500')} />
              </IconButton>
              <IconButton label={editing ? 'Switch to reading mode' : 'Switch to editing mode'} onClick={() => setEditing((e) => !e)} disabled={readOnly}>
                {editing ? <BookOpen className="h-4 w-4" /> : <PenLine className="h-4 w-4" />}
              </IconButton>
              <IconButton label={fullscreen ? 'Exit full screen' : 'Full screen'} onClick={() => setFullscreen((f) => !f)}>
                {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </IconButton>
              {!fullscreen && (
                <IconButton label={panel ? 'Hide details panel' : 'Show details panel'} onClick={() => setPanel((p) => !p)}>
                  {panel ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
                </IconButton>
              )}
              <Menu label="Page options" items={menu} />
            </div>
          </div>

          {page.deleted_at && (
            <div className="mb-4 flex items-center gap-3 rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm">
              <span className="flex-1">This page is in the trash and read-only.</span>
              <Button size="sm" onClick={() => act(() => api.restorePage(page.id), 'Restored')}>
                <RotateCcw className="h-4 w-4" /> Restore
              </Button>
            </div>
          )}
          {page.archived_at && !page.deleted_at && (
            <div className="mb-4 rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm text-muted">
              This page is archived. It is hidden from collections and the dashboard, but still searchable.
            </div>
          )}

          <PageTitle page={page} readOnly={readOnly || !editing} onSaved={refresh} />
          <TagRow itemId={page.id} readOnly={readOnly} />

          {/* Page tabs */}
          <PageTabsBar
            pageId={page.id}
            tabs={tabs}
            activeId={activeTab?.id ?? null}
            onSelect={setActiveTabId}
            readOnly={readOnly}
          />

          {activeTab ? (
            <EditorForTab key={activeTab.id} pageId={page.id} tab={activeTab} editable={editing && !readOnly} />
          ) : (
            <Loading />
          )}

          {/* Sub-pages */}
          <section className="mt-10 border-t border-line pt-5">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">Sub-pages</h2>
              {!readOnly && (
                <Button size="sm" variant="ghost" onClick={() => openQuickNote({ parentPageId: page.id })}>
                  <Plus className="h-4 w-4" /> Add sub-page
                </Button>
              )}
            </div>
            {children.length === 0 ? (
              <p className="text-sm text-muted">None yet. Use sub-pages when a topic grows its own detail.</p>
            ) : (
              <div className="rounded-xl border border-line bg-surface p-1.5">
                {children.map((c) => (
                  <PageLink key={c.id} page={c} />
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {panel && !fullscreen && <PageInfoPanel page={page} memberships={memberships} onClose={() => setPanel(false)} />}
    </div>
  );
}

function PageTitle({ page, readOnly, onSaved }: { page: PageRow; readOnly: boolean; onSaved: () => void }) {
  const [title, setTitle] = useState(page.title);
  const [description, setDescription] = useState(page.description);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef<{ title?: string; description?: string }>({});
  const act = useAction();

  const flush = async () => {
    if (timer.current) clearTimeout(timer.current);
    const d = dirty.current;
    dirty.current = {};
    if (d.title === undefined && d.description === undefined) return;
    setSaveState('saving');
    try {
      if (d.title !== undefined) await api.updateItem(page.id, { title: d.title.trim() || 'Untitled' });
      if (d.description !== undefined) await api.updatePage(page.id, { description: d.description });
      setSaveState('saved');
      onSaved();
    } catch (e) {
      dirty.current = { ...d, ...dirty.current };
      setSaveState(navigator.onLine ? 'error' : 'offline');
      toast(errorMessage(e), 'error');
    }
  };

  const queue = (patch: { title?: string; description?: string }) => {
    dirty.current = { ...dirty.current, ...patch };
    setSaveState('unsaved');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  };

  // Save anything pending when leaving the page.
  useEffect(() => () => void flush(), []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="mb-3">
      <div className="flex items-start gap-2">
        <Menu
          label="Change page icon"
          align="left"
          trigger={<span className="text-3xl leading-none">{page.icon}</span>}
          items={[
            ...PAGE_ICONS.map((i) => ({ label: i, onClick: () => act(() => api.updatePage(page.id, { icon: i })) })),
            'sep' as const,
            {
              label: 'Custom emoji…',
              onClick: async () => {
                const v = await promptText({ title: 'Page icon', label: 'Emoji or short text', initial: page.icon });
                if (v) act(() => api.updatePage(page.id, { icon: v.slice(0, 8) }));
              },
            },
          ]}
        />
        <AutoTextarea
          value={title}
          readOnly={readOnly}
          onChange={(e) => {
            setTitle(e.target.value.replace(/\n/g, ' '));
            queue({ title: e.target.value.replace(/\n/g, ' ') });
          }}
          onBlur={flush}
          placeholder="Untitled"
          aria-label="Page title"
          className="w-full bg-transparent font-serif text-3xl leading-tight text-ink placeholder:text-muted focus:outline-none sm:text-4xl"
        />
      </div>
      <AutoTextarea
        value={description}
        readOnly={readOnly}
        onChange={(e) => {
          setDescription(e.target.value);
          queue({ description: e.target.value });
        }}
        onBlur={flush}
        placeholder={readOnly ? '' : 'Add a short description…'}
        aria-label="Page description"
        className="mt-2 w-full bg-transparent text-base text-muted placeholder:text-muted/60 focus:outline-none"
      />
    </div>
  );
}

function PageTabsBar({
  pageId,
  tabs,
  activeId,
  onSelect,
  readOnly,
}: {
  pageId: string;
  tabs: PageTab[];
  activeId: string | null;
  onSelect: (id: string) => void;
  readOnly: boolean;
}) {
  const act = useAction();
  const ids = tabs.map((t) => t.id);
  if (tabs.length <= 1 && readOnly) return null;

  return (
    <div className="mb-4 mt-4 flex items-center gap-1 overflow-x-auto border-b border-line" role="tablist" aria-label="Page tabs">
      {tabs.map((t, i) => {
        const active = t.id === activeId;
        return (
          <div key={t.id} className="flex shrink-0 items-center">
            <button
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelect(t.id)}
              className={cn(
                '-mb-px border-b-2 px-3 py-2 text-sm',
                active ? 'border-accent font-medium text-ink' : 'border-transparent text-muted hover:text-ink',
              )}
            >
              {t.name}
            </button>
            {active && !readOnly && (
              <Menu
                label={`Options for ${t.name}`}
                align="left"
                items={[
                  {
                    label: 'Rename',
                    icon: <Pencil className="h-4 w-4" />,
                    onClick: async () => {
                      const name = await promptText({ title: 'Rename tab', initial: t.name });
                      if (name) act(() => api.renamePageTab(t.id, name));
                    },
                  },
                  { label: 'Move left', icon: <ArrowLeft className="h-4 w-4" />, disabled: i === 0, onClick: () => act(() => api.moveInList('page_tabs', ids, i, -1)) },
                  { label: 'Move right', icon: <ArrowRight className="h-4 w-4" />, disabled: i === tabs.length - 1, onClick: () => act(() => api.moveInList('page_tabs', ids, i, 1)) },
                  'sep',
                  {
                    label: 'Delete tab',
                    icon: <Trash2 className="h-4 w-4" />,
                    danger: true,
                    disabled: tabs.length <= 1,
                    onClick: async () => {
                      const ok = await confirmAction({
                        title: `Delete the “${t.name}” tab?`,
                        message: 'Everything written in this tab is permanently deleted. Other tabs are not affected.',
                        confirm: 'Delete tab',
                        danger: true,
                      });
                      if (ok && (await act(() => api.deletePageTab(t.id), 'Tab deleted'))) onSelect(tabs[i === 0 ? 1 : 0].id);
                    },
                  },
                ]}
              />
            )}
          </div>
        );
      })}
      {!readOnly && (
        <button
          type="button"
          onClick={async () => {
            const name = await promptText({ title: 'Add a page tab', label: 'Tab name', placeholder: 'e.g. Methods', confirm: 'Add tab' });
            if (!name) return;
            const box: { tab?: PageTab } = {};
            const order = tabs.length ? Math.max(...tabs.map((t) => t.sort_order)) + 1 : 0;
            if (await act(async () => void (box.tab = await api.addPageTab(pageId, name, order))) && box.tab) onSelect(box.tab.id);
          }}
          className="ml-1 flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-sm text-muted hover:bg-surface-2 hover:text-ink"
        >
          <Plus className="h-4 w-4" /> Tab
        </button>
      )}
    </div>
  );
}

function EditorForTab({ pageId, tab, editable }: { pageId: string; tab: PageTab; editable: boolean }) {
  const { data: block, isPending, isError } = useBlock(tab.id);
  if (isPending) return <Loading />;
  if (isError) return <p className="text-sm text-danger">Could not load this tab’s content. Check your connection and reload.</p>;
  return <PageEditor pageId={pageId} tabId={tab.id} block={block ?? null} editable={editable} />;
}
