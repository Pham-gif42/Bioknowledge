'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Search } from 'lucide-react';
import { EmptyState, Input, Loading, PhaseBadge } from './ui';
import { useSearch } from '@/lib/hooks';
import { timeAgo } from '@/lib/utils';
import type { SearchHit } from '@/lib/types';

const LABELS: Record<SearchHit['kind'], string> = {
  collection: 'Collections',
  page: 'Page titles',
  content: 'Inside pages',
  article: 'Articles',
  file: 'Files & PDF text',
  capture: 'Capture Inbox',
  work: 'Work Journal',
  meeting: 'Meetings',
  map: 'Knowledge maps',
  ai: 'AI conversations',
  highlight: 'Knowledge Highlights',
  keyword: 'Keywords',
};

const KINDS = ['collection', 'page', 'content', 'article', 'file', 'capture', 'work', 'meeting', 'map', 'ai', 'highlight', 'keyword'] as const;

function hrefFor(h: SearchHit) {
  if (h.kind === 'collection') return `/collections/${h.id}`;
  if (h.kind === 'article') return `/articles/${h.id}`;
  if (h.kind === 'file') return `/files/${h.id}`;
  if (h.kind === 'capture') return `/inbox?item=${h.id}`;
  if (h.kind === 'work') return `/journal/${h.id}`;
  if (h.kind === 'meeting') return `/meetings/${h.id}`;
  if (h.kind === 'map') return `/maps/${h.id}`;
  if (h.kind === 'ai') return `/ai?c=${h.id}`;
  if (h.kind === 'highlight') return `/highlights/${h.id}`;
  if (h.kind === 'keyword') return `/keywords?k=${h.id}`;
  return `/pages/${h.id}`;
}

export function SearchView({ initial }: { initial: string }) {
  const router = useRouter();
  const [q, setQ] = useState(initial);
  const { data = [], isFetching } = useSearch(initial);
  const [filter, setFilter] = useState<SearchHit['kind'] | 'all'>('all');

  const shown = filter === 'all' ? data : data.filter((h) => h.kind === filter);
  const groups = KINDS
    .map((k) => ({ kind: k, hits: shown.filter((h) => h.kind === k) }))
    .filter((g) => g.hits.length);

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          router.push(`/search?q=${encodeURIComponent(q.trim())}`);
        }}
        className="relative"
      >
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search collections, pages and notes" className="h-12 pl-9 text-base" />
      </form>

      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-sm">
        {(['all', ...KINDS] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilter(k)}
            className={`rounded-full px-3 py-1 ${filter === k ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-surface-2'}`}
          >
            {k === 'all' ? 'All' : LABELS[k]}
          </button>
        ))}
        <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-muted">
          Semantic search <PhaseBadge phase={5} />
        </span>
      </div>

      <div className="mt-6 space-y-6">
        {!initial.trim() ? (
          <p className="text-sm text-muted">Type a word or phrase and press Enter.</p>
        ) : isFetching ? (
          <Loading label="Searching…" />
        ) : groups.length === 0 ? (
          <EmptyState title="No matches">Nothing contains “{initial}”. Try a shorter or different word.</EmptyState>
        ) : (
          groups.map((g) => (
            <section key={g.kind}>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                {LABELS[g.kind]} · {g.hits.length}
              </h2>
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                {g.hits.map((h, i) => (
                  <li key={`${h.kind}-${h.id}-${i}`}>
                    <Link
                      href={hrefFor(h)}
                      className="block px-4 py-3 hover:bg-surface-2"
                    >
                      <div className="flex items-center gap-2">
                        <span>{h.icon}</span>
                        <span className="flex-1 truncate font-medium text-ink">
                          <Highlight text={h.title} q={initial} />
                        </span>
                        <span className="text-xs text-muted">{timeAgo(h.updated_at)}</span>
                      </div>
                      {h.snippet && (
                        <p className="mt-1 line-clamp-2 text-sm text-muted">
                          <Highlight text={h.snippet} q={initial} />
                        </p>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  );
}

function Highlight({ text, q }: { text: string; q: string }) {
  const needle = q.trim().toLowerCase();
  if (!needle) return <>{text}</>;
  const parts: { t: string; hit: boolean }[] = [];
  let rest = text;
  for (let guard = 0; guard < 50; guard++) {
    const i = rest.toLowerCase().indexOf(needle);
    if (i < 0) break;
    if (i > 0) parts.push({ t: rest.slice(0, i), hit: false });
    parts.push({ t: rest.slice(i, i + needle.length), hit: true });
    rest = rest.slice(i + needle.length);
  }
  parts.push({ t: rest, hit: false });
  return (
    <>
      {parts.map((p, i) =>
        p.hit ? (
          <mark key={i} className="rounded bg-amber-200/70 px-0.5 text-inherit dark:bg-amber-500/30">
            {p.t}
          </mark>
        ) : (
          <span key={i}>{p.t}</span>
        ),
      )}
    </>
  );
}
