'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Archive, Bot, Download, FileUp, Link2, Network, Pencil, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { Button, EmptyState, Loading, Menu } from '../ui';
import { AutoSaveText, ItemCollections } from '../shared';
import { Later } from './ArticleView';
import { TagRow } from '../pages/TagRow';
import { LinkedItems } from '../journal/LinkedItems';
import { HighlightsPanel, KeywordsPanel } from '../knowledge/KnowledgeSettings';
import { AskAiButton } from '../ai/AiActions';
import { fileIcon } from './LibraryView';
import { useAction, useFile } from '@/lib/hooks';
import * as api from '@/lib/api';
import * as docs from '@/lib/docs';
import { confirmAction, openMoveDialog, promptText, toast } from '@/lib/store';
import { errorMessage, formatDate } from '@/lib/utils';
import type { FileRow } from '@/lib/types';

const PdfReader = dynamic(() => import('./PdfReader'), { ssr: false, loading: () => <Loading label="Loading the PDF reader…" /> });

export function FileView({ id, initialPage }: { id: string; initialPage: number }) {
  const { data: file, isPending } = useFile(id);
  const opened = useRef(false);
  useEffect(() => {
    if (file && !opened.current) {
      opened.current = true;
      api.markOpened(id).catch(() => {});
    }
  }, [file, id]);

  // Signed links expire after an hour; refresh them well before.
  const { data: url, error } = useQuery({
    queryKey: ['signed-url', file?.storage_path],
    queryFn: () => docs.signedUrl(file!.storage_path),
    enabled: Boolean(file?.storage_path),
    staleTime: 45 * 60 * 1000,
  });

  if (isPending) return <Loading />;
  if (!file)
    return (
      <div className="mx-auto max-w-xl p-6">
        <EmptyState title="File not found">It may have been permanently deleted.</EmptyState>
      </div>
    );

  return (
    <div>
      <FileHeader file={file} />
      {error ? (
        <p className="m-6 text-sm text-danger">Could not open the file: {errorMessage(error)}</p>
      ) : !url ? (
        <Loading />
      ) : file.extension === 'pdf' ? (
        <PdfReader file={file} url={url} initialPage={initialPage} />
      ) : (
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[1fr_300px]">
          <Preview file={file} url={url} />
          <aside className="space-y-5">
            <Card title="Collections">
              <ItemCollections itemId={file.id} title={file.title} itemType="file" />
            </Card>
            <Card title="Tags">
              <TagRow itemId={file.id} />
            </Card>
            <Card title="Notes">
              <AutoSaveText label="File notes" value={file.notes} onSave={(v) => docs.updateFileNotes(file.id, v)} invalidate={['file', file.id]} />
            </Card>
            <Card title="Details">
              <dl className="space-y-1 text-sm">
                <Row k="File" v={file.file_name} />
                <Row k="Size" v={docs.formatBytes(file.size_bytes)} />
                <Row k="Uploaded" v={formatDate(file.created_at, true)} />
                <Row
                  k="Text"
                  v={
                    file.text_status === 'done'
                      ? 'Searchable'
                      : file.text_status === 'not_applicable'
                        ? 'Not extracted (Phase 6 adds Office files)'
                        : file.text_status
                  }
                />
              </dl>
            </Card>
            <Card title="Keywords">
              <KeywordsPanel itemId={file.id} itemType="file" title={file.title} />
            </Card>
            <Card title="Knowledge Highlights">
              <HighlightsPanel itemId={file.id} itemType="file" title={file.title} />
            </Card>
            <Card title="Related information">
              <LinkedItems itemId={file.id} />
            </Card>
            <AskAiButton id={file.id} title={file.title} type="file" label="Ask AI about this file" />
          </aside>
        </div>
      )}
    </div>
  );
}

function FileHeader({ file }: { file: FileRow }) {
  const router = useRouter();
  const act = useAction();
  const replaceInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function download() {
    try {
      const href = await docs.signedUrl(file.storage_path, file.file_name);
      window.location.href = href;
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-4 py-2.5 sm:px-6">
      <Link href="/library?tab=files" className="text-sm text-muted hover:text-ink">
        Files
      </Link>
      <span className="text-muted">›</span>
      <span className="text-lg">{fileIcon(file.extension)}</span>
      <h1 className="min-w-0 flex-1 truncate font-medium text-ink">{file.title}</h1>
      {busy && <span className="text-xs text-muted">{busy}</span>}
      {file.deleted_at && (
        <Button size="sm" onClick={() => act(() => api.restoreItem(file.id), 'Restored')}>
          <RotateCcw className="h-4 w-4" /> Restore from trash
        </Button>
      )}
      <Button size="sm" onClick={download}>
        <Download className="h-4 w-4" /> <span className="hidden sm:inline">Download</span>
      </Button>
      <Menu
        label="File options"
        items={[
          {
            label: 'Rename',
            icon: <Pencil className="h-4 w-4" />,
            onClick: async () => {
              const name = await promptText({ title: 'Rename', label: 'Name', initial: file.title });
              if (name) act(() => api.updateItem(file.id, { title: name }));
            },
          },
          { label: 'Link to collection…', icon: <Link2 className="h-4 w-4" />, onClick: () => openMoveDialog({ pageId: file.id, title: file.title, itemType: 'file' }) },
          { label: 'Replace file…', icon: <FileUp className="h-4 w-4" />, onClick: () => replaceInput.current?.click() },
          (file.text_status === 'failed' || file.text_status === 'pending') && {
            label: 'Re-index text',
            icon: <RefreshCw className="h-4 w-4" />,
            onClick: async () => {
              setBusy('Extracting text…');
              await act(() => docs.reindexFile(file), 'Text extracted');
              setBusy(null);
            },
          },
          file.archived_at
            ? { label: 'Unarchive', icon: <RotateCcw className="h-4 w-4" />, onClick: () => act(() => api.archiveItem(file.id, false), 'Unarchived') }
            : { label: 'Archive', icon: <Archive className="h-4 w-4" />, onClick: () => act(() => api.archiveItem(file.id, true), 'Archived') },
          'sep',
          !file.deleted_at && {
            label: 'Move to trash',
            icon: <Trash2 className="h-4 w-4" />,
            danger: true,
            onClick: async () => {
              const ok = await confirmAction({
                title: 'Move this file to the trash?',
                message: 'Highlights stay with it. Delete it permanently from Archive & Trash to remove the stored original.',
                confirm: 'Move to trash',
                danger: true,
              });
              if (ok && (await act(() => api.trashItem(file.id), 'Moved to trash'))) router.push('/library?tab=files');
            },
          },
        ]}
      />
      <input
        ref={replaceInput}
        type="file"
        accept={docs.ACCEPT}
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          const ok = await confirmAction({
            title: 'Replace this file?',
            message: `“${f.name}” replaces the stored file. Links, tags and notes are kept. PDF highlights may no longer line up if the pages changed.`,
            confirm: 'Replace',
          });
          if (!ok) return;
          setBusy('Uploading…');
          await act(() => docs.replaceFile(file, f), 'File replaced');
          setBusy(null);
        }}
      />
    </div>
  );
}

function Preview({ file, url }: { file: FileRow; url: string }) {
  const ext = file.extension;
  const isText = ['txt', 'md', 'csv', 'tsv', 'json', 'html', 'htm'].includes(ext);
  const { data: text, isPending } = useQuery({
    queryKey: ['file-text', file.storage_path],
    queryFn: () => docs.downloadText(file.storage_path),
    enabled: isText,
  });

  if (docs.IMAGE_EXT.has(ext)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt={file.title} className="mx-auto max-h-[75vh] rounded-xl border border-line bg-surface object-contain" />
    );
  }
  if (isText) {
    if (isPending) return <Loading />;
    if (ext === 'html' || ext === 'htm') {
      return (
        <div>
          <p className="mb-2 text-xs text-muted">Sandboxed preview — scripts, forms and links are disabled.</p>
          <iframe title={file.title} sandbox="" srcDoc={text ?? ''} className="h-[70vh] w-full rounded-xl border border-line bg-white" />
        </div>
      );
    }
    if (ext === 'csv' || ext === 'tsv') return <CsvTable text={text ?? ''} sep={ext === 'tsv' ? '\t' : ','} />;
    return <pre className="max-h-[75vh] overflow-auto whitespace-pre-wrap rounded-xl border border-line bg-surface p-4 text-sm text-ink">{text}</pre>;
  }
  return (
    <EmptyState title="No preview for this file type yet">
      Word, Excel and PowerPoint previews are planned for a later phase. The original is stored safely — use Download to open it in its app.
    </EmptyState>
  );
}

/** Small CSV parser (handles quoted fields). Shows the first 200 rows. */
function CsvTable({ text, sep }: { text: string; sep: string }) {
  const rows = useMemo(() => {
    const out: string[][] = [];
    let row: string[] = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < text.length && out.length < 201; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"' && text[i + 1] === '"') {
          cell += '"';
          i++;
        } else if (ch === '"') quoted = false;
        else cell += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === sep) {
        row.push(cell);
        cell = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell);
        out.push(row);
        row = [];
        cell = '';
      } else cell += ch;
    }
    if (cell || row.length) {
      row.push(cell);
      out.push(row);
    }
    return out;
  }, [text, sep]);
  if (!rows.length) return <p className="text-sm text-muted">Empty file.</p>;
  const [head, ...body] = rows;
  return (
    <div className="max-h-[75vh] overflow-auto rounded-xl border border-line bg-surface">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-surface-2 text-left">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="whitespace-nowrap px-3 py-2 font-medium text-ink">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((r, i) => (
            <tr key={i} className="border-t border-line">
              {r.map((c, j) => (
                <td key={j} className="whitespace-nowrap px-3 py-1.5 text-muted">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > 200 && <p className="p-2 text-xs text-muted">Showing the first 200 rows.</p>}
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{title}</h3>
      {children}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-muted">{k}</dt>
      <dd className="truncate text-right text-ink">{v}</dd>
    </div>
  );
}
