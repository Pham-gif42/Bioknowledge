'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, GitMerge, Pencil, Plus, RefreshCw, Search, Share2, Trash2, X } from 'lucide-react';
import { Button, EmptyState, Input, Loading, Segmented, Spinner } from '../ui';
import { itemHref } from '../journal/LinkedItems';
import { useAction, useKeywordItems, useKeywords, useRefresh } from '@/lib/hooks';
import * as kn from '@/lib/knowledge';
import * as maps from '@/lib/maps';
import { confirmAction, openNewMap, promptText, toast } from '@/lib/store';
import { ITEM_ICON, KEYWORD_COLORS } from '@/lib/constants';
import { cn, errorMessage } from '@/lib/utils';
import type { Keyword } from '@/lib/types';

export function KeywordsView({ initial }: { initial: string | null }) {
  const router = useRouter();
  const { data, isPending, error } = useKeywords();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'count' | 'name'>('count');
  const [tab, setTab] = useState<'keywords' | 'review'>('keywords');
  const selected = initial;

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (data ?? [])
      .filter((k) => !t || k.name.toLowerCase().includes(t) || k.synonyms.some((s) => s.toLowerCase().includes(t)))
      .sort((a, b) => (sort === 'count' ? b.item_count - a.item_count || a.name.localeCompare(b.name) : a.name.localeCompare(b.name)));
  }, [data, q, sort]);
  const current = (data ?? []).find((k) => k.id === selected) ?? null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl text-ink">Keywords</h1>
          <p className="mt-1 text-sm text-muted">Your own keyword dictionary. Keywords connect documents and highlights on your maps — found for free, without AI.</p>
        </div>
        <Segmented
          label="Show"
          value={tab}
          onChange={setTab}
          options={[
            { id: 'keywords', label: 'Dictionary' },
            { id: 'review', label: 'Review connections' },
          ]}
        />
      </div>

      {error ? (
        <div className="mt-6">
          <EmptyState title="Keywords are not set up yet">
            {/does not exist|schema cache|v_keywords/i.test(errorMessage(error)) ? 'Run supabase/migrations/0008_keywords_highlights_maps.sql in the Supabase SQL Editor once.' : errorMessage(error)}
          </EmptyState>
        </div>
      ) : tab === 'review' ? (
        <ReviewConnections />
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[320px_1fr]">
          <div className="space-y-3">
            <ScanLibrary />
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a keyword or synonym" className="pl-9" />
            </div>
            <div className="flex items-center gap-2 text-xs text-muted">
              Sort
              <button type="button" className={cn('rounded px-1.5 py-0.5', sort === 'count' && 'bg-accent-soft text-accent')} onClick={() => setSort('count')}>
                most used
              </button>
              <button type="button" className={cn('rounded px-1.5 py-0.5', sort === 'name' && 'bg-accent-soft text-accent')} onClick={() => setSort('name')}>
                A–Z
              </button>
              <span className="flex-1" />
              <NewKeyword onCreated={(id) => router.push(`/keywords?k=${id}`)} />
            </div>
            {isPending ? (
              <Loading />
            ) : !list.length ? (
              <p className="text-sm text-muted">{data?.length ? 'Nothing matches.' : 'No keywords yet. Open any document and accept its suggested keywords, or add your own here.'}</p>
            ) : (
              <ul className="max-h-[65vh] overflow-y-auto rounded-xl border border-line bg-surface">
                {list.map((k) => (
                  <li key={k.id}>
                    <Link href={`/keywords?k=${k.id}`} scroll={false} className={cn('flex items-center gap-2 border-b border-line px-3 py-2 text-sm last:border-0 hover:bg-surface-2', k.id === selected && 'bg-accent-soft')}>
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: k.color }} />
                      <span className="min-w-0 flex-1 truncate text-ink">{k.name}</span>
                      {k.synonyms.length > 0 && <span className="text-[11px] text-muted">+{k.synonyms.length}</span>}
                      <span className="rounded-full bg-surface-2 px-2 text-xs text-muted">{k.item_count}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>{current ? <KeywordDetail key={current.id} k={current} all={data ?? []} /> : <EmptyState title="Choose a keyword">Its documents, highlights, synonyms and settings appear here.</EmptyState>}</div>
        </div>
      )}
    </div>
  );
}

function NewKeyword({ onCreated }: { onCreated: (id: string) => void }) {
  const refresh = useRefresh();
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 text-accent hover:underline"
      onClick={async () => {
        const name = await promptText({ title: 'New keyword', label: 'Keyword', placeholder: 'e.g. rAAV', confirm: 'Create' });
        if (!name) return;
        try {
          const id = await kn.ensureKeyword(name);
          await refresh();
          onCreated(id);
        } catch (e) {
          toast(errorMessage(e), 'error');
        }
      }}
    >
      <Plus className="h-3.5 w-3.5" /> New
    </button>
  );
}

function ScanLibrary() {
  const refresh = useRefresh();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  return (
    <div className="rounded-xl border border-line bg-surface p-3 text-sm">
      <p className="text-ink">Update the local index</p>
      <p className="mt-0.5 text-xs text-muted">Reads your documents (including PDF text) to find keyword suggestions and possible connections. Unchanged items are skipped.</p>
      <Button
        size="sm"
        className="mt-2 w-full"
        disabled={Boolean(progress)}
        onClick={async () => {
          setProgress({ done: 0, total: 0 });
          try {
            const r = await kn.indexLibrary((done, total) => setProgress({ done, total }));
            toast(`Index updated: ${r.updated} of ${r.total} item${r.total === 1 ? '' : 's'} re-read.`);
            await refresh();
          } catch (e) {
            toast(errorMessage(e), 'error');
          } finally {
            setProgress(null);
          }
        }}
      >
        {progress ? <Spinner className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />}
        {progress ? `Reading ${progress.done}/${progress.total || '…'}` : 'Scan my library'}
      </Button>
    </div>
  );
}

function KeywordDetail({ k, all }: { k: Keyword; all: Keyword[] }) {
  const router = useRouter();
  const act = useAction();
  const { data: items = [], isPending } = useKeywordItems(k.id);
  const { data: syns = [] } = useQuery({ queryKey: ['synonyms', k.id], queryFn: () => kn.listSynonyms(k.id) });
  const [syn, setSyn] = useState('');
  const [desc, setDesc] = useState(k.description);
  const docs = items.filter((i) => i.item_type !== 'highlight');
  const highlights = items.filter((i) => i.item_type === 'highlight');

  return (
    <div className="space-y-5 rounded-2xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="h-4 w-4 rounded-full" style={{ background: k.color }} />
        <h2 className="flex-1 font-serif text-2xl text-ink">{k.name}</h2>
        <Button
          size="sm"
          onClick={async () => {
            const name = await promptText({ title: 'Rename keyword', label: 'Keyword', initial: k.name, confirm: 'Rename' });
            if (name && name !== k.name) act(() => kn.renameKeyword(k.id, name), 'Renamed');
          }}
        >
          <Pencil className="h-4 w-4" /> Rename
        </Button>
        <Button size="sm" variant="primary" disabled={!items.length} onClick={() => openNewMap({ title: k.name, itemIds: items.map((i) => i.id) })}>
          <Share2 className="h-4 w-4" /> Map it
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs text-muted">Colour</span>
        {KEYWORD_COLORS.map((c) => (
          <button key={c} type="button" aria-label={`Colour ${c}`} onClick={() => act(() => kn.updateKeyword(k.id, { color: c }))} className={cn('h-6 w-6 rounded-full ring-offset-2 ring-offset-surface', k.color === c && 'ring-2 ring-ink')} style={{ background: c }} />
        ))}
      </div>

      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Description</p>
        <Input value={desc} onChange={(e) => setDesc(e.target.value)} onBlur={() => desc !== k.description && act(() => kn.updateKeyword(k.id, { description: desc }))} placeholder="What you mean by this keyword (optional)" />
      </div>

      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Synonyms</p>
        <p className="mb-1.5 text-xs text-muted">Other spellings that mean the same thing (e.g. “recombinant AAV”). Text containing them is matched to “{k.name}”.</p>
        <div className="flex flex-wrap items-center gap-1.5">
          {syns.map((s) => (
            <span key={s.id} className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs text-ink">
              {s.name}
              <button type="button" aria-label={`Remove ${s.name}`} onClick={() => act(() => kn.removeSynonym(s.id))}>
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          <Input
            value={syn}
            onChange={(e) => setSyn(e.target.value)}
            onKeyDown={async (e) => {
              if (e.key === 'Enter' && syn.trim()) {
                e.preventDefault();
                const v = syn;
                setSyn('');
                await act(() => kn.addSynonym(k.id, v), 'Synonym added');
              }
            }}
            placeholder="Add synonym + Enter"
            className="h-8 w-48 text-sm"
          />
        </div>
      </div>

      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
          Documents ({docs.length}) and highlights ({highlights.length})
        </p>
        {isPending ? (
          <Spinner />
        ) : !items.length ? (
          <p className="text-sm text-muted">Nothing uses this keyword yet.</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {[...docs, ...highlights].map((i) => (
              <li key={i.id}>
                <Link href={itemHref(i.item_type, i.id)} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-surface-2">
                  <span>{ITEM_ICON[i.item_type]}</span>
                  <span className="min-w-0 flex-1 truncate text-ink">{i.title}</span>
                  {i.important && <span className="text-xs text-amber-500" title="Marked important on this item">★</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        <MergeButton k={k} all={all} onMerged={(into) => router.push(`/keywords?k=${into}`)} />
        <Button
          size="sm"
          variant="ghost"
          className="text-danger"
          onClick={async () => {
            if (await confirmAction({ title: `Delete “${k.name}”?`, message: `It is removed from ${k.item_count} item${k.item_count === 1 ? '' : 's'} and from maps. The documents and highlights themselves stay untouched.`, confirm: 'Delete keyword', danger: true }))
              if (await act(() => kn.deleteKeyword(k.id), 'Keyword deleted')) router.push('/keywords');
          }}
        >
          <Trash2 className="h-4 w-4" /> Delete keyword
        </Button>
      </div>
    </div>
  );
}

function MergeButton({ k, all, onMerged }: { k: Keyword; all: Keyword[]; onMerged: (into: string) => void }) {
  const act = useAction();
  const [open, setOpen] = useState(false);
  const others = all.filter((x) => x.id !== k.id);
  if (!open)
    return (
      <Button size="sm" onClick={() => setOpen(true)} disabled={!others.length}>
        <GitMerge className="h-4 w-4" /> Merge into…
      </Button>
    );
  return (
    <select
      autoFocus
      className="h-8 rounded-lg border border-line bg-surface px-2 text-sm"
      defaultValue=""
      onBlur={() => setOpen(false)}
      onChange={async (e) => {
        const into = e.target.value;
        if (!into) return;
        const target = others.find((o) => o.id === into);
        setOpen(false);
        if (await confirmAction({ title: `Merge “${k.name}” into “${target?.name}”?`, message: `Items keep their keyword under the name “${target?.name}”, and “${k.name}” becomes a synonym.`, confirm: 'Merge' }))
          if (await act(() => kn.mergeKeywords(k.id, into), 'Merged')) onMerged(into);
      }}
      aria-label="Merge into"
    >
      <option value="">Merge into which keyword?</option>
      {others.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
    </select>
  );
}

/** Newly discovered keyword-based connections, for you to approve or reject. */
export function ReviewConnections({ itemIds, compact }: { itemIds?: string[]; compact?: boolean }) {
  const act = useAction();
  const { data: list, isPending, error } = useQuery({ queryKey: ['conn-review', itemIds ?? 'all'], queryFn: () => kn.connectionSuggestions(itemIds), retry: false });
  const ids = useMemo(() => [...new Set((list ?? []).slice(0, 60).flatMap((s) => [s.a, s.b]))], [list]);
  const { data: items = [] } = useQuery({ queryKey: ['conn-review-items', ids], queryFn: () => maps.itemsByIds(ids), enabled: ids.length > 0 });
  const byId = new Map(items.map((i) => [i.id, i]));

  return (
    <div className={cn(!compact && 'mt-6')}>
      <p className="mb-3 rounded-lg bg-surface-2 px-3 py-2 text-xs text-muted">{kn.KEYWORD_LINK_NOTE} Approving one creates a normal “Related to” link that you can change later.</p>
      {isPending ? (
        <Loading />
      ) : error ? (
        <p className="text-sm text-danger">{errorMessage(error)}</p>
      ) : !list?.length ? (
        <EmptyState title="Nothing to review">When two items share an approved keyword and are not linked yet, they appear here.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {list.slice(0, 60).map((s) => {
            const a = byId.get(s.a);
            const b = byId.get(s.b);
            return (
              <li key={`${s.a}${s.b}`} className="rounded-xl border border-line bg-surface p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={a ? itemHref(a.item_type, a.id) : '#'} className="min-w-0 max-w-full truncate font-medium text-ink hover:underline">
                    {a ? `${ITEM_ICON[a.item_type]} ${a.title}` : '…'}
                  </Link>
                  <span className="text-muted">↔</span>
                  <Link href={b ? itemHref(b.item_type, b.id) : '#'} className="min-w-0 max-w-full truncate font-medium text-ink hover:underline">
                    {b ? `${ITEM_ICON[b.item_type]} ${b.title}` : '…'}
                  </Link>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <span className="flex-1 text-xs text-muted">Why: {s.reason}</span>
                  <Button size="sm" onClick={() => act(() => kn.rejectConnection(s.a, s.b), 'Dismissed')}>
                    <X className="h-4 w-4" /> Not related
                  </Button>
                  <Button size="sm" variant="primary" onClick={() => act(() => kn.approveConnection(s), 'Connected')}>
                    <Check className="h-4 w-4" /> Connect
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
