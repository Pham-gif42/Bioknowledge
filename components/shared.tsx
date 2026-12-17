'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Upload, X } from 'lucide-react';
import { AutoTextarea } from './ui';
import { useAction, useMemberships } from '@/lib/hooks';
import * as api from '@/lib/api';
import { openMoveDialog, setSaveState, toast } from '@/lib/store';
import { ACCEPT, formatBytes, validateFile } from '@/lib/docs';
import { READING_STATUSES } from '@/lib/constants';
import { cn, errorMessage } from '@/lib/utils';
import type { ItemType, ReadingStatus } from '@/lib/types';

/** Drag-and-drop or tap-to-choose file area. Validates type and size. */
export function FileDrop({
  files,
  onChange,
  multiple = false,
  accept = ACCEPT,
  label = 'Drop a file here, or tap to choose',
}: {
  files: File[];
  onChange: (files: File[]) => void;
  multiple?: boolean;
  accept?: string;
  label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const take = (list: FileList | null) => {
    if (!list) return;
    const picked = Array.from(list);
    const ok: File[] = [];
    for (const f of picked) {
      const problem = validateFile(f);
      if (problem) toast(problem, 'error');
      else ok.push(f);
    }
    onChange(multiple ? [...files, ...ok] : ok.slice(0, 1));
  };

  return (
    <div>
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          take(e.dataTransfer.files);
        }}
        className={cn(
          'flex w-full flex-col items-center gap-1 rounded-xl border-2 border-dashed px-4 py-5 text-sm transition-colors',
          over ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted hover:border-accent/60',
        )}
      >
        <Upload className="h-5 w-5" />
        {label}
        <span className="text-xs">PDF, Word, Excel, PowerPoint, CSV, text, HTML, images · up to 50 MB</span>
      </button>
      <input
        ref={input}
        type="file"
        className="hidden"
        accept={accept}
        multiple={multiple}
        onChange={(e) => {
          take(e.target.files);
          e.target.value = '';
        }}
      />
      {files.length > 0 && (
        <ul className="mt-2 space-y-1">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-1.5 text-sm">
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <span className="text-xs text-muted">{formatBytes(f.size)}</span>
              <button type="button" aria-label={`Remove ${f.name}`} onClick={() => onChange(files.filter((_, j) => j !== i))}>
                <X className="h-3.5 w-3.5 text-muted" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A text area that saves itself shortly after you stop typing. */
export function AutoSaveText({
  value,
  onSave,
  placeholder,
  label,
  readOnly,
  className,
  invalidate,
}: {
  value: string;
  onSave: (v: string) => Promise<void>;
  /** Query to mark stale after saving, so revisits show the new text. */
  invalidate?: unknown[];
  placeholder?: string;
  label: string;
  readOnly?: boolean;
  className?: string;
}) {
  const qc = useQueryClient();
  const [text, setText] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<string | null>(null);

  const flush = async () => {
    if (timer.current) clearTimeout(timer.current);
    const v = pending.current;
    if (v === null) return;
    pending.current = null;
    setSaveState('saving');
    try {
      await onSave(v);
      setSaveState('saved');
      if (invalidate) qc.invalidateQueries({ queryKey: invalidate, refetchType: 'none' });
    } catch (e) {
      pending.current = pending.current ?? v;
      setSaveState(navigator.onLine ? 'error' : 'offline');
      toast(errorMessage(e), 'error');
    }
  };
  // Save on unmount.
  useEffect(() => () => void flush(), []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <AutoTextarea
      aria-label={label}
      value={text}
      readOnly={readOnly}
      placeholder={placeholder}
      onChange={(e) => {
        setText(e.target.value);
        pending.current = e.target.value;
        setSaveState('unsaved');
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(flush, 800);
      }}
      onBlur={flush}
      className={cn(
        'min-h-[4.5rem] w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm leading-relaxed text-ink placeholder:text-muted focus:border-accent focus:outline-none',
        className,
      )}
    />
  );
}

/** Collections an item belongs to, with add / remove. Works for any item type. */
export function ItemCollections({ itemId, title, itemType }: { itemId: string; title: string; itemType: ItemType }) {
  const act = useAction();
  const { data: memberships = [] } = useMemberships(itemId);
  const homes = memberships.filter((m) => m.collections && !m.collections.deleted_at);
  return (
    <div>
      <ul className="space-y-1">
        {homes.map((m) => (
          <li key={m.id} className="flex items-center gap-2 rounded-lg px-1 py-1 text-sm">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: m.collections!.color }} />
            <Link href={`/collections/${m.collection_id}`} className="min-w-0 flex-1 truncate text-ink hover:underline">
              {m.collections!.icon} {m.collections!.name}
            </Link>
            <button
              type="button"
              className="rounded p-1 text-muted hover:bg-surface-2"
              aria-label={`Remove from ${m.collections!.name}`}
              onClick={() => act(() => api.removeMembership(m.id), 'Removed from collection — it stays in the library')}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </li>
        ))}
        {homes.length === 0 && <li className="text-sm text-muted">Not linked to a collection yet.</li>}
      </ul>
      <button
        type="button"
        onClick={() => openMoveDialog({ pageId: itemId, title, itemType })}
        className="mt-1 inline-flex items-center gap-1 text-sm text-accent hover:underline"
      >
        <Plus className="h-3.5 w-3.5" /> Link to collection
      </button>
    </div>
  );
}

export function ReadingBadge({ status }: { status: ReadingStatus }) {
  const s = READING_STATUSES.find((r) => r.id === status) ?? READING_STATUSES[0];
  return <span className={cn('inline-flex shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium', s.tone)}>{s.label}</span>;
}

export function ReadingSelect({ value, onChange }: { value: ReadingStatus; onChange: (v: ReadingStatus) => void }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as ReadingStatus)}
      aria-label="Reading status"
      className="h-9 rounded-lg border border-line bg-surface px-2 text-sm text-ink"
    >
      {READING_STATUSES.map((r) => (
        <option key={r.id} value={r.id}>
          {r.label}
        </option>
      ))}
    </select>
  );
}

export function authorLine(authors: string[], max = 3) {
  if (!authors.length) return '';
  return authors.length > max ? `${authors.slice(0, max).join(', ')} et al.` : authors.join(', ');
}
