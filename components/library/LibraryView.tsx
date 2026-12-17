'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { FilePlus2, Search, Star, Upload } from 'lucide-react';
import { Button, EmptyState, Input, Loading, Segmented } from '../ui';
import { ReadingBadge, authorLine } from '../shared';
import { useCollections, useArticles, useFiles, useMembershipMap, useRefresh, useTagMap } from '@/lib/hooks';
import * as docs from '@/lib/docs';
import { openAddArticle, toast } from '@/lib/store';
import { READING_STATUSES } from '@/lib/constants';
import { cn, errorMessage, timeAgo } from '@/lib/utils';
import type { FileRow } from '@/lib/types';
import { openInWindow } from './openInWindow';

export function LibraryView({ initialTab }: { initialTab: 'articles' | 'files' }) {
  const [tab, setTab] = useState<'articles' | 'files'>(initialTab);
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl text-ink">Articles & Files</h1>
          <p className="mt-1 text-sm text-muted">One central library. Each item is stored once and can be linked to any number of collections.</p>
        </div>
        <Segmented
          label="Library section"
          value={tab}
          onChange={setTab}
          options={[
            { id: 'articles', label: 'Articles' },
            { id: 'files', label: 'Files' },
          ]}
        />
      </div>
      <div className="mt-6">{tab === 'articles' ? <ArticlesSection /> : <FilesSection />}</div>
    </div>
  );
}

function ArticlesSection() {
  const { data: articles, isPending } = useArticles();
  const { data: collections = [] } = useCollections();
  const ids = useMemo(() => (articles ?? []).map((a) => a.id), [articles]);
  const { data: homes = {} } = useMembershipMap(ids);
  const { data: tags = {} } = useTagMap(ids);

  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [collection, setCollection] = useState('');
  const [tag, setTag] = useState('');
  const [year, setYear] = useState('');
  const [sort, setSort] = useState<'added' | 'published' | 'title'>('added');

  const allTags = useMemo(() => [...new Set(Object.values(tags).flat())].sort(), [tags]);
  const years = useMemo(
    () => [...new Set((articles ?? []).map((a) => a.published_date.slice(0, 4)).filter((y) => /^\d{4}$/.test(y)))].sort().reverse(),
    [articles],
  );

  const shown = (articles ?? [])
    .filter((a) => {
      const hay = `${a.title} ${a.authors.join(' ')} ${a.journal} ${a.doi}`.toLowerCase();
      return (
        (!q.trim() || hay.includes(q.trim().toLowerCase())) &&
        (!status || a.reading_status === status) &&
        (!collection || (homes[a.id] ?? []).includes(collection)) &&
        (!tag || (tags[a.id] ?? []).includes(tag)) &&
        (!year || a.published_date.startsWith(year))
      );
    })
    .sort((a, b) =>
      sort === 'title' ? a.title.localeCompare(b.title) : sort === 'published' ? b.published_date.localeCompare(a.published_date) : b.created_at.localeCompare(a.created_at),
    );

  const sel = 'h-9 rounded-lg border border-line bg-surface px-2 text-sm';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Title, author, journal or DOI" className="h-9 pl-9" />
        </div>
        <Button variant="primary" onClick={() => openAddArticle()}>
          <FilePlus2 className="h-4 w-4" /> Add article
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={sel} aria-label="Reading status">
          <option value="">Any status</option>
          {READING_STATUSES.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </select>
        <select value={collection} onChange={(e) => setCollection(e.target.value)} className={sel} aria-label="Collection">
          <option value="">Any collection</option>
          {collections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.icon} {c.name}
            </option>
          ))}
        </select>
        <select value={tag} onChange={(e) => setTag(e.target.value)} className={sel} aria-label="Tag">
          <option value="">Any tag</option>
          {allTags.map((t) => (
            <option key={t} value={t}>
              #{t}
            </option>
          ))}
        </select>
        <select value={year} onChange={(e) => setYear(e.target.value)} className={sel} aria-label="Publication year">
          <option value="">Any year</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className={cn(sel, 'ml-auto')} aria-label="Sort">
          <option value="added">Recently added</option>
          <option value="published">Publication date</option>
          <option value="title">Title A–Z</option>
        </select>
      </div>

      {isPending ? (
        <Loading />
      ) : !articles?.length ? (
        <EmptyState title="No articles yet" action={<Button variant="primary" onClick={() => openAddArticle()}>Add your first article</Button>}>
          Add by DOI, publisher link, PDF upload, or by typing the details.
        </EmptyState>
      ) : shown.length === 0 ? (
        <EmptyState title="No articles match these filters" />
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {shown.map((a) => (
            <li key={a.id}>
              <Link href={`/articles/${a.id}`} className="block px-4 py-3 hover:bg-surface-2" onClick={(e) => openInWindow(e, a.id)}>
                <div className="flex items-start gap-2">
                  <span className="min-w-0 flex-1 font-medium leading-snug text-ink">{a.title}</span>
                  {a.is_favorite && <Star className="mt-0.5 h-3.5 w-3.5 fill-current text-amber-500" />}
                  <ReadingBadge status={a.reading_status} />
                </div>
                <p className="mt-0.5 truncate text-sm text-muted">
                  {[authorLine(a.authors), a.journal, a.published_date.slice(0, 4)].filter(Boolean).join(' · ')}
                </p>
                <p className="mt-1 text-xs text-muted">
                  {a.pdf_file_id ? '📎 PDF · ' : ''}
                  {(homes[a.id] ?? []).length} collection{(homes[a.id] ?? []).length === 1 ? '' : 's'}
                  {(tags[a.id] ?? []).length ? ` · ${(tags[a.id] ?? []).map((t) => `#${t}`).join(' ')}` : ''}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const TYPE_GROUPS: { id: string; label: string; exts: string[] }[] = [
  { id: 'pdf', label: 'PDF', exts: ['pdf'] },
  { id: 'office', label: 'Word / Excel / PowerPoint', exts: ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'] },
  { id: 'data', label: 'CSV / data', exts: ['csv', 'tsv', 'json'] },
  { id: 'text', label: 'Text / HTML', exts: ['txt', 'md', 'html', 'htm'] },
  { id: 'image', label: 'Images', exts: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'heic'] },
];

export const fileIcon = (ext: string) =>
  ext === 'pdf' ? '📕' : ['doc', 'docx'].includes(ext) ? '📘' : ['xls', 'xlsx', 'csv', 'tsv'].includes(ext) ? '📗' : ['ppt', 'pptx'].includes(ext) ? '📙' : docs.IMAGE_EXT.has(ext) ? '🖼️' : '📄';

/** Upload several files with progress messages. Returns the new ids. */
export async function uploadMany(files: File[], collectionId?: string | null): Promise<string[]> {
  const ids: string[] = [];
  for (const [i, f] of files.entries()) {
    try {
      if (files.length > 1) toast(`Uploading ${i + 1} of ${files.length}: ${f.name}`);
      const { id } = await docs.uploadFile(f);
      if (collectionId) await docs.placeInKindTab(id, collectionId, 'files');
      ids.push(id);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }
  return ids;
}

export function UploadButton({ collectionId, label = 'Upload files', onDone }: { collectionId?: string; label?: string; onDone?: (ids: string[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const refresh = useRefresh();
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button variant="primary" onClick={() => input.current?.click()} disabled={busy}>
        <Upload className="h-4 w-4" /> {busy ? 'Uploading…' : label}
      </Button>
      <input
        ref={input}
        type="file"
        multiple
        accept={docs.ACCEPT}
        className="hidden"
        onChange={async (e) => {
          const list = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (!list.length) return;
          setBusy(true);
          const ids = await uploadMany(list, collectionId);
          setBusy(false);
          await refresh();
          if (ids.length) toast(ids.length === 1 ? 'Uploaded' : `Uploaded ${ids.length} files`);
          onDone?.(ids);
        }}
      />
    </>
  );
}

function FilesSection() {
  const router = useRouter();
  const { data: files, isPending } = useFiles();
  const { data: collections = [] } = useCollections();
  const ids = useMemo(() => (files ?? []).map((f) => f.id), [files]);
  const { data: homes = {} } = useMembershipMap(ids);
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [collection, setCollection] = useState('');

  const shown = (files ?? []).filter((f) => {
    const g = TYPE_GROUPS.find((t) => t.id === type);
    return (
      (!q.trim() || `${f.title} ${f.file_name}`.toLowerCase().includes(q.trim().toLowerCase())) &&
      (!g || g.exts.includes(f.extension)) &&
      (!collection || (homes[f.id] ?? []).includes(collection))
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="File name" className="h-9 pl-9" />
        </div>
        <select value={type} onChange={(e) => setType(e.target.value)} className="h-9 rounded-lg border border-line bg-surface px-2 text-sm" aria-label="File type">
          <option value="">All types</option>
          {TYPE_GROUPS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
        <select value={collection} onChange={(e) => setCollection(e.target.value)} className="h-9 rounded-lg border border-line bg-surface px-2 text-sm" aria-label="Collection">
          <option value="">Any collection</option>
          {collections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.icon} {c.name}
            </option>
          ))}
        </select>
        <UploadButton onDone={(ids) => ids.length === 1 && router.push(`/files/${ids[0]}`)} />
      </div>
      {isPending ? (
        <Loading />
      ) : !files?.length ? (
        <EmptyState title="No files yet" action={<UploadButton />}>
          Upload PDFs, spreadsheets, documents and images. Originals are kept privately and never changed.
        </EmptyState>
      ) : shown.length === 0 ? (
        <EmptyState title="No files match these filters" />
      ) : (
        <FileList files={shown} />
      )}
    </div>
  );
}

export function FileList({ files, actions }: { files: FileRow[]; actions?: (f: FileRow) => ReactNode }) {
  return (
    <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
      {files.map((f) => (
        <li key={f.id} className="flex items-center gap-1 pr-1">
          <Link href={`/files/${f.id}`} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 hover:bg-surface-2">
            <span className="text-xl">{fileIcon(f.extension)}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-ink">{f.title}</span>
              <span className="block truncate text-xs text-muted">
                {f.extension.toUpperCase()} · {docs.formatBytes(f.size_bytes)}
                {f.page_count ? ` · ${f.page_count} pages` : ''}
                {f.text_status === 'needs_ocr' ? ' · scanned (needs OCR)' : ''} · {timeAgo(f.created_at)}
              </span>
            </span>
          </Link>
          {actions?.(f)}
        </li>
      ))}
    </ul>
  );
}
