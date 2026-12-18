'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { Button, EmptyState, Input, Loading } from '../ui';
import { useHighlights } from '@/lib/hooks';
import * as kn from '@/lib/knowledge';
import { openHighlightDialog } from '@/lib/store';
import { HIGHLIGHT_KINDS, ITEM_ICON } from '@/lib/constants';
import { cn, errorMessage, timeAgo } from '@/lib/utils';

const NO_IDS: string[] = [];

export function HighlightsView() {
  const { data, isPending, error } = useHighlights();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<string>('all');
  const [minImp, setMinImp] = useState(1);
  const ids = useMemo(() => (data ? data.map((h) => h.id) : NO_IDS), [data]);
  const { data: kws = [] } = useQuery({ queryKey: ['hl-keywords', ids], queryFn: () => kn.keywordsForItems(ids), enabled: ids.length > 0 });
  const kwByItem = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const k of kws) (m.get(k.item_id) ?? m.set(k.item_id, []).get(k.item_id)!).push(k.name);
    return m;
  }, [kws]);

  const shown = (data ?? []).filter((h) => {
    if (kind !== 'all' && h.kind !== kind) return false;
    if (h.importance < minImp) return false;
    const t = q.trim().toLowerCase();
    if (!t) return true;
    return [h.title, h.content, h.note, h.location, h.source_title ?? '', ...(kwByItem.get(h.id) ?? [])].some((x) => x.toLowerCase().includes(t));
  });

  const chip = (on: boolean) => cn('rounded-full border px-3 py-1 text-xs', on ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted hover:text-ink');

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl text-ink">Knowledge Highlights</h1>
          <p className="mt-1 text-sm text-muted">The passages, figures and tables you chose to keep — each linked back to its source.</p>
        </div>
        <Button variant="primary" onClick={() => openHighlightDialog({ sourceId: null })}>
          <Plus className="h-4 w-4" /> New highlight
        </Button>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search titles, text, notes, keywords…" className="pl-9" />
        </div>
        <button type="button" className={chip(kind === 'all')} onClick={() => setKind('all')}>
          All
        </button>
        {HIGHLIGHT_KINDS.map((k) => (
          <button key={k.id} type="button" className={chip(kind === k.id)} onClick={() => setKind(k.id)}>
            {k.icon} {k.label}
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-line" />
        {[1, 2, 3].map((n) => (
          <button key={n} type="button" className={chip(minImp === n)} onClick={() => setMinImp(n)} title={n === 1 ? 'Any importance' : `At least ${n} stars`}>
            {n === 1 ? 'Any ★' : `${'★'.repeat(n)}+`}
          </button>
        ))}
      </div>

      <div className="mt-5">
        {isPending ? (
          <Loading />
        ) : error ? (
          <EmptyState title="Highlights are not set up yet">
            {/does not exist|schema cache|v_highlights/i.test(errorMessage(error)) ? 'Run supabase/migrations/0008_keywords_highlights_maps.sql in the Supabase SQL Editor once.' : errorMessage(error)}
          </EmptyState>
        ) : !shown.length ? (
          <EmptyState title={data?.length ? 'Nothing matches' : 'No highlights yet'}>
            {data?.length ? 'Try another search or filter.' : 'In a PDF, an article abstract or a page, select text and tap ✨ Knowledge. In meetings and work entries, select text and use “New highlight” in Keywords & highlights.'}
          </EmptyState>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {shown.map((h) => (
              <Link key={h.id} href={`/highlights/${h.id}`} className="group flex flex-col rounded-2xl border border-line bg-surface p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                <div className="flex items-start gap-2">
                  <span>{HIGHLIGHT_KINDS.find((k) => k.id === h.kind)?.icon}</span>
                  <h3 className="line-clamp-2 flex-1 font-medium text-ink">{h.title}</h3>
                  <span className="text-xs text-amber-500" title={`Importance ${h.importance} of 3`}>
                    {'★'.repeat(h.importance)}
                  </span>
                </div>
                {h.content && (
                  <p className="mt-2 line-clamp-3 border-l-4 pl-2 font-serif text-sm text-ink" style={{ borderColor: h.color }}>
                    {h.content}
                  </p>
                )}
                {(kwByItem.get(h.id)?.length ?? 0) > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {kwByItem.get(h.id)!.slice(0, 5).map((k) => (
                      <span key={k} className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-muted">
                        {k}
                      </span>
                    ))}
                  </div>
                )}
                <p className="mt-auto pt-3 text-xs text-muted">
                  {h.source_title ? `${ITEM_ICON[h.source_type ?? 'page']} ${h.source_title}` : 'No source'}
                  {h.page_number ? ` · p. ${h.page_number}` : ''} · {timeAgo(h.created_at)}
                </p>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
