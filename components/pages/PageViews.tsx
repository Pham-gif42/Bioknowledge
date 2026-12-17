'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ChevronRight, Folder as FolderIcon, Star } from 'lucide-react';
import { cn, formatDate, monthKey, safeUrl, timeAgo } from '@/lib/utils';
import type { Folder, PageRow, ViewMode } from '@/lib/types';

export function PageLink({ page, right }: { page: PageRow; right?: ReactNode }) {
  return (
    <Link
      href={`/pages/${page.id}`}
      className="group flex items-center gap-2.5 rounded-lg px-2 py-2 text-sm hover:bg-surface-2"
    >
      <span className="shrink-0 text-base leading-none">{page.icon}</span>
      <span className="min-w-0 flex-1 truncate text-ink">{page.title}</span>
      {page.is_favorite && <Star className="h-3.5 w-3.5 shrink-0 fill-current text-amber-500" aria-label="Favorite" />}
      {right ?? <span className="shrink-0 text-xs text-muted">{timeAgo(page.updated_at)}</span>}
    </Link>
  );
}

/**
 * Renders folders + pages in any of the six display formats.
 * `actions(page)` lets the caller add a per-page menu.
 */
export function PageViews<P extends PageRow>({
  mode,
  pages,
  folders,
  onOpenFolder,
  actions,
  folderActions,
  allFolders,
  allPages,
}: {
  mode: ViewMode;
  pages: P[];
  folders: Folder[];
  onOpenFolder: (id: string) => void;
  actions?: (page: P, index: number) => ReactNode;
  folderActions?: (folder: Folder) => ReactNode;
  /** For the folder (tree) view: every folder and page in this tab. */
  allFolders?: Folder[];
  allPages?: (P & { folder_id?: string | null })[];
}) {
  if (mode === 'folders' && allFolders && allPages) {
    return <TreeView folders={allFolders} pages={allPages} actions={actions} folderActions={folderActions} />;
  }

  const folderTiles = folders.map((f) => (
    <div key={f.id} className="group flex items-center rounded-xl border border-line bg-surface hover:border-accent/40">
      <button type="button" onClick={() => onOpenFolder(f.id)} className="flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2.5 text-left text-sm">
        <FolderIcon className="h-4 w-4 shrink-0 text-sage" />
        <span className="truncate font-medium text-ink">{f.name}</span>
      </button>
      {folderActions && <div className="pr-1">{folderActions(f)}</div>}
    </div>
  ));

  if (mode === 'table') {
    return (
      <div className="space-y-3">
        {folders.length > 0 && <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{folderTiles}</div>}
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-3 py-2.5 font-medium">Title</th>
                <th className="px-3 py-2.5 font-medium">Created</th>
                <th className="px-3 py-2.5 font-medium">Modified</th>
                <th className="px-3 py-2.5 font-medium">Sensitivity</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {pages.map((p, i) => (
                <tr key={p.id} className="border-b border-line last:border-0 hover:bg-surface-2">
                  <td className="px-3 py-2">
                    <Link href={`/pages/${p.id}`} className="flex items-center gap-2 text-ink hover:underline">
                      <span>{p.icon}</span>
                      <span className="truncate">{p.title}</span>
                      {p.is_favorite && <Star className="h-3.5 w-3.5 fill-current text-amber-500" />}
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-muted">{formatDate(p.created_at)}</td>
                  <td className="px-3 py-2 text-muted">{timeAgo(p.updated_at)}</td>
                  <td className="px-3 py-2 capitalize text-muted">{p.sensitivity}</td>
                  <td className="px-1 py-1">{actions?.(p, i)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (mode === 'cards' || mode === 'gallery') {
    const gallery = mode === 'gallery';
    return (
      <div className="space-y-3">
        {folders.length > 0 && <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{folderTiles}</div>}
        <div className={cn('grid gap-3', gallery ? 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4' : 'sm:grid-cols-2 xl:grid-cols-3')}>
          {pages.map((p, i) => {
            const cover = safeUrl(p.cover_url);
            return (
              <div key={p.id} className="group relative overflow-hidden rounded-xl border border-line bg-surface shadow-sm transition hover:shadow-md">
                <Link href={`/pages/${p.id}`} className="block">
                  {gallery && (
                    <div className="flex aspect-[4/3] items-center justify-center bg-surface-2 text-5xl">
                      {cover ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={cover} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                      ) : (
                        p.icon
                      )}
                    </div>
                  )}
                  <div className="p-3.5">
                    <div className="flex items-center gap-2">
                      {!gallery && <span className="text-lg">{p.icon}</span>}
                      <span className="truncate font-medium text-ink">{p.title}</span>
                    </div>
                    {!gallery && p.description && <p className="mt-1 line-clamp-2 text-sm text-muted">{p.description}</p>}
                    <p className="mt-2 text-xs text-muted">Updated {timeAgo(p.updated_at)}</p>
                  </div>
                </Link>
                {actions && <div className="absolute right-1.5 top-1.5 rounded-lg bg-surface/90">{actions(p, i)}</div>}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (mode === 'timeline') {
    const sorted = [...pages].sort((a, b) => b.created_at.localeCompare(a.created_at));
    const groups: { key: string; items: P[] }[] = [];
    for (const p of sorted) {
      const key = monthKey(p.created_at);
      const g = groups[groups.length - 1];
      if (g && g.key === key) g.items.push(p);
      else groups.push({ key, items: [p] });
    }
    return (
      <div className="space-y-6">
        {folders.length > 0 && <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{folderTiles}</div>}
        {groups.map((g) => (
          <section key={g.key}>
            <h3 className="mb-2 font-serif text-base text-muted">{g.key}</h3>
            <ol className="relative ml-2 space-y-1 border-l border-line pl-4">
              {g.items.map((p) => (
                <li key={p.id} className="relative flex items-center">
                  <span className="absolute -left-[21px] h-2.5 w-2.5 rounded-full border-2 border-surface bg-sage" />
                  <div className="min-w-0 flex-1">
                    <PageLink page={p} right={<span className="text-xs text-muted">{formatDate(p.created_at)}</span>} />
                  </div>
                  {actions?.(p, pages.indexOf(p))}
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    );
  }

  // list (default)
  return (
    <div className="space-y-3">
      {folders.length > 0 && <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{folderTiles}</div>}
      <div className="divide-y divide-line rounded-xl border border-line bg-surface">
        {pages.map((p, i) => (
          <div key={p.id} className="flex items-center gap-1 pr-1">
            <div className="min-w-0 flex-1 px-1">
              <PageLink page={p} />
            </div>
            {actions?.(p, i)}
          </div>
        ))}
      </div>
    </div>
  );
}

function TreeView<P extends PageRow>({
  folders,
  pages,
  actions,
  folderActions,
}: {
  folders: Folder[];
  pages: (P & { folder_id?: string | null })[];
  actions?: (page: P, index: number) => ReactNode;
  folderActions?: (folder: Folder) => ReactNode;
}) {
  const ids = new Set(folders.map((f) => f.id));
  const node = (parent: string | null, depth: number): ReactNode => {
    const subFolders = folders.filter((f) => (f.parent_id && ids.has(f.parent_id) ? f.parent_id : null) === parent);
    const subPages = pages.filter((p) => ((p.folder_id && ids.has(p.folder_id)) ? p.folder_id : null) === parent);
    return (
      <ul className={cn(depth > 0 && 'ml-4 border-l border-line pl-2')}>
        {subFolders.map((f) => (
          <li key={f.id}>
            <details open className="group">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-ink hover:bg-surface-2">
                <ChevronRight className="h-3.5 w-3.5 text-muted transition-transform group-open:rotate-90" />
                <FolderIcon className="h-4 w-4 text-sage" />
                <span className="flex-1 truncate">{f.name}</span>
                {folderActions?.(f)}
              </summary>
              {node(f.id, depth + 1)}
            </details>
          </li>
        ))}
        {subPages.map((p) => (
          <li key={p.id} className="flex items-center">
            <div className="min-w-0 flex-1">
              <PageLink page={p} />
            </div>
            {actions?.(p, pages.indexOf(p))}
          </li>
        ))}
      </ul>
    );
  };
  return <div className="rounded-xl border border-line bg-surface p-2">{node(null, 0)}</div>;
}
