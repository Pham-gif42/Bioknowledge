'use client';

/**
 * Knowledge Settings — the same panel on every kind of item: its keywords
 * (yours and suggested), which ones matter and appear on maps, its
 * Knowledge Highlights, keyword-based connection suggestions and whether
 * the item appears on maps. Works without any AI key.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Map as MapIcon, Pencil, RefreshCw, Sparkles, Star, X } from 'lucide-react';
import { Button, Input, Spinner } from '../ui';
import { useAction, useHighlights, useItemKeywords, useKeywords, useMapHidden } from '@/lib/hooks';
import * as kn from '@/lib/knowledge';
import * as maps from '@/lib/maps';
import { grabSelection } from '@/lib/selection';
import { confirmAction, openHighlightDialog, pickItem, promptText, toast } from '@/lib/store';
import { HIGHLIGHT_KINDS, ITEM_ICON } from '@/lib/constants';
import { cn, errorMessage } from '@/lib/utils';
import type { ItemType, KeywordSuggestion } from '@/lib/types';
import { itemHref } from '../journal/LinkedItems';

/**
 * Keywords of one item — separate from its Knowledge Highlights. Choose
 * which keywords go on knowledge maps (🗺) and add them to a map.
 */
export function KeywordsPanel({ itemId, itemType, title }: { itemId: string; itemType: ItemType; title: string }) {
  const router = useRouter();
  const act = useAction();
  const qc = useQueryClient();
  const { data: kws = [], error: kwError } = useItemKeywords(itemId);
  const { data: dict = [] } = useKeywords();
  const sug = useQuery({ queryKey: ['kw-suggestions', itemId], queryFn: () => kn.getSuggestions(itemId), retry: false });
  const [scanning, setScanning] = useState(false);
  const [pdfPending, setPdfPending] = useState(false);
  const [input, setInput] = useState('');
  const auto = useRef(false);

  const migrationMissing = kwError && /item_keywords|keywords|schema cache|does not exist/i.test(errorMessage(kwError));

  async function scan(force = false) {
    setScanning(true);
    try {
      const r = await kn.indexItem(itemId, itemType, { force });
      setPdfPending(Boolean(r.pdfPending));
      qc.setQueryData(['kw-suggestions', itemId], { suggestions: r.suggestions, indexed: true });
    } catch (e) {
      if (force) toast(errorMessage(e), 'error');
    } finally {
      setScanning(false);
    }
  }

  // First visit: find suggestions automatically (fast, local, skipped if unchanged).
  useEffect(() => {
    if (auto.current || migrationMissing || sug.isPending) return;
    auto.current = true;
    if (!sug.data?.indexed) scan();
  }, [sug.isPending, migrationMissing]);

  if (migrationMissing)
    return (
      <p className="rounded-lg border border-dashed border-line p-2.5 text-xs text-muted">
        Keywords need a one-time database update: run <code>supabase/migrations/0008_keywords_highlights_maps.sql</code> in the Supabase SQL Editor.
      </p>
    );

  const add = async (name: string) => {
    if (!name.trim()) return;
    setInput('');
    await act(() => kn.addItemKeyword(itemId, name, 'manual'));
  };
  const suggestions: KeywordSuggestion[] = sug.data?.suggestions ?? [];
  const chosen = kws.filter((k) => k.show_on_map);

  return (
    <div className="space-y-4 text-sm">
      {/* Keywords */}
      <div>
        {kws.length === 0 && <p className="mb-1.5 text-xs text-muted">No keywords yet. Type your own below, or accept a suggestion.</p>}
        <div className="flex flex-wrap gap-1.5">
          {kws.map((k) => (
            <span
              key={k.id}
              className={cn(
                'inline-flex items-center gap-0.5 rounded-full border py-0.5 pl-1 pr-1 text-xs',
                k.show_on_map ? 'border-accent bg-accent-soft text-ink' : 'border-line bg-surface text-ink',
                k.important && 'ring-1 ring-amber-400',
              )}
            >
              <button
                type="button"
                className={cn('inline-flex items-center gap-1 rounded-full px-1.5 py-0.5', k.show_on_map ? 'text-accent' : 'text-muted hover:text-ink')}
                title={k.show_on_map ? 'Chosen for knowledge maps — tap to unchoose' : 'Tap to choose this keyword for knowledge maps'}
                aria-pressed={k.show_on_map}
                aria-label={k.show_on_map ? `${k.name} is chosen for maps` : `Choose ${k.name} for maps`}
                onClick={() => act(() => kn.updateItemKeyword(k.id, { show_on_map: !k.show_on_map }))}
              >
                {k.show_on_map ? <MapIcon className="h-3 w-3" /> : <span className="h-2 w-2 rounded-full" style={{ background: k.color }} />}
              </button>
              <Link href={`/keywords?k=${k.keyword_id}`} className="mr-0.5 font-medium hover:underline" title="Open keyword (rename, synonyms)">
                {k.name}
              </Link>
              <button type="button" className="rounded-full p-1 hover:bg-surface-2" title={k.important ? 'Important — tap to unmark' : 'Mark as important'} aria-label={k.important ? `Unmark ${k.name} as important` : `Mark ${k.name} as important`} onClick={() => act(() => kn.updateItemKeyword(k.id, { important: !k.important }))}>
                <Star className={cn('h-3 w-3', k.important ? 'fill-current text-amber-500' : 'text-muted')} />
              </button>
              <button type="button" className="rounded-full p-1 text-muted hover:bg-surface-2 hover:text-ink" aria-label={`Remove ${k.name}`} title="Remove from this item" onClick={() => act(() => kn.removeItemKeyword(k.id))}>
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
        <div className="mt-2 flex gap-1.5">
          <Input
            list={`kw-dict-${itemId}`}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add(input);
              }
            }}
            placeholder="Add a keyword…"
            className="h-8 flex-1 text-sm"
            aria-label="Add a keyword"
          />
          <datalist id={`kw-dict-${itemId}`}>
            {dict.map((k) => (
              <option key={k.id} value={k.name} />
            ))}
          </datalist>
          <Button size="sm" onClick={() => add(input)} disabled={!input.trim()}>
            Add
          </Button>
        </div>
        <p className="mt-1 text-[11px] text-muted">Tap the dot to choose a keyword for maps (🗺) · ★ important · tap the name to rename or add synonyms.</p>

        {kws.length > 0 && (
          <div className="mt-2 rounded-lg border border-line bg-surface-2/50 p-2">
            <div className="flex items-center gap-2">
              <span className="flex-1 text-xs text-muted">
                {chosen.length ? `${chosen.length} keyword${chosen.length === 1 ? '' : 's'} chosen for maps` : 'No keywords chosen for maps yet'}
              </span>
              {chosen.length < kws.length && (
                <button type="button" className="text-xs text-accent hover:underline" onClick={() => act(async () => { for (const k of kws.filter((x) => !x.show_on_map)) await kn.updateItemKeyword(k.id, { show_on_map: true }); })}>
                  Choose all
                </button>
              )}
            </div>
            <Button
              size="sm"
              variant="primary"
              className="mt-1.5 w-full"
              disabled={!chosen.length}
              onClick={async () => {
                const target = await pickItem({ title: 'Add this item and its chosen keywords to which map?', types: ['map'] });
                if (!target) return;
                const ok = await act(() => maps.addItemWithKeywords(target.id, itemId, chosen.map((k) => k.keyword_id)));
                if (ok && (await confirmAction({ title: `Added to “${target.title}”`, message: `“${title}” and ${chosen.length} keyword${chosen.length === 1 ? '' : 's'} (${chosen.map((k) => k.name).join(', ')}) are on the map. Other items with the same keywords on that map connect to the same keyword nodes.`, confirm: 'Open the map' })))
                  router.push(`/maps/${target.id}`);
              }}
            >
              <MapIcon className="h-4 w-4" /> Add to a knowledge map…
            </Button>
          </div>
        )}
      </div>

      {/* Suggestions */}
      <div>
        <div className="flex items-center gap-2">
          <Label>Suggested keywords</Label>
          <span className="flex-1" />
          <button type="button" onClick={() => scan(true)} disabled={scanning} className="mb-1.5 inline-flex items-center gap-1 text-xs text-accent hover:underline disabled:opacity-50">
            {scanning ? <Spinner className="h-3 w-3" /> : <RefreshCw className="h-3 w-3" />} {scanning ? 'Reading…' : 'Find keywords'}
          </button>
        </div>
        {pdfPending && <p className="mb-1 text-xs text-muted">The PDF text is still being read — try again in a moment.</p>}
        {suggestions.length === 0 ? (
          <p className="text-xs text-muted">{scanning ? 'Reading the text…' : sug.data?.indexed ? 'Nothing new to suggest.' : 'Tap “Find keywords”.'}</p>
        ) : (
          <ul className="space-y-1">
            {suggestions.map((s) => (
              <li key={s.norm} className="group flex items-start gap-1 rounded-lg px-1.5 py-1 hover:bg-surface-2">
                <div className="min-w-0 flex-1">
                  <span className={cn('font-medium', s.keywordId ? 'text-accent' : 'text-ink')}>{s.term}</span>
                  <span className="block truncate text-[11px] text-muted" title={s.reasons.join(' · ')}>
                    {s.reasons.join(' · ')}
                  </span>
                </div>
                <button type="button" className="rounded p-1 text-accent hover:bg-surface" aria-label={`Add ${s.term}`} title="Add" onClick={() => act(() => kn.acceptSuggestion(itemId, s))}>
                  <Check className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  className="rounded p-1 text-muted hover:bg-surface hover:text-ink"
                  aria-label={`Rename and add ${s.term}`}
                  title="Rename, then add"
                  onClick={async () => {
                    const name = await promptText({ title: 'Add keyword as…', label: 'Keyword', initial: s.term, confirm: 'Add' });
                    if (name) await act(() => kn.acceptSuggestion(itemId, s, name));
                  }}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button type="button" className="rounded p-1 text-muted hover:bg-surface hover:text-danger" aria-label={`Dismiss ${s.term}`} title="Not relevant (won't be suggested again here)" onClick={() => act(() => kn.rejectSuggestion(itemId, s.norm))}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConnectionSuggestionsFor itemId={itemId} />
      <MapVisibility itemId={itemId} />
    </div>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">{children}</p>;
}

/** Knowledge Highlights taken from one item — separate from its keywords. */
export function HighlightsPanel({ itemId, itemType, title }: { itemId: string; itemType: ItemType; title: string }) {
  const { data = [] } = useHighlights(itemId);
  const sel = useRef('');
  return (
    <div>
      <div className="flex items-center gap-2">
        <span className="flex-1 text-xs text-muted">{data.length ? `${data.length} saved` : ''}</span>
        <button
          type="button"
          className="mb-1.5 inline-flex items-center gap-1 text-xs text-accent hover:underline"
          onPointerDown={() => (sel.current = grabSelection())}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            openHighlightDialog({ sourceId: itemId, sourceTitle: title, sourceType: itemType, content: sel.current || grabSelection() });
            sel.current = '';
          }}
          title="Select text first to save it as a highlight"
        >
          <Sparkles className="h-3 w-3" /> New highlight
        </button>
      </div>
      {data.length === 0 ? (
        <p className="text-xs text-muted">Select text and tap “New highlight”, or add one for a figure or table.</p>
      ) : (
        <ul className="space-y-1">
          {data.map((h) => (
            <li key={h.id}>
              <Link href={`/highlights/${h.id}`} className="flex items-start gap-2 rounded-lg px-1.5 py-1 hover:bg-surface-2">
                <span className="mt-0.5">{HIGHLIGHT_KINDS.find((k) => k.id === h.kind)?.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-ink">{h.title}</span>
                  <span className="text-[11px] text-muted">
                    {'★'.repeat(h.importance)}
                    {h.page_number ? ` · p. ${h.page_number}` : ''}
                    {h.location ? ` · ${h.location}` : ''}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ConnectionSuggestionsFor({ itemId }: { itemId: string }) {
  const act = useAction();
  const { data: list = [] } = useQuery({ queryKey: ['conn-suggestions', itemId], queryFn: () => kn.connectionSuggestionsFor(itemId), retry: false });
  const otherIds = list.map((s) => (s.a === itemId ? s.b : s.a));
  const { data: items = [] } = useQuery({ queryKey: ['conn-items', otherIds], queryFn: () => maps.itemsByIds(otherIds), enabled: otherIds.length > 0 });
  if (!list.length) return null;
  const byId = new Map(items.map((i) => [i.id, i]));
  return (
    <div>
      <Label>Possible connections</Label>
      <p className="mb-1.5 text-[11px] text-muted">{kn.KEYWORD_LINK_NOTE}</p>
      <ul className="space-y-1">
        {list.slice(0, 8).map((s) => {
          const other = byId.get(s.a === itemId ? s.b : s.a);
          if (!other) return null;
          return (
            <li key={`${s.a}${s.b}`} className="flex items-start gap-1 rounded-lg px-1.5 py-1 hover:bg-surface-2">
              <Link href={itemHref(other.item_type, other.id)} className="min-w-0 flex-1">
                <span className="line-clamp-1 text-ink">
                  {ITEM_ICON[other.item_type]} {other.title}
                </span>
                <span className="block text-[11px] text-muted">{s.reason}</span>
              </Link>
              <button type="button" className="rounded p-1 text-accent hover:bg-surface" title="Connect" aria-label={`Connect to ${other.title}`} onClick={() => act(() => kn.approveConnection(s), 'Connected')}>
                <Check className="h-3.5 w-3.5" />
              </button>
              <button type="button" className="rounded p-1 text-muted hover:bg-surface hover:text-danger" title="Not related" aria-label={`Dismiss ${other.title}`} onClick={() => act(() => kn.rejectConnection(s.a, s.b))}>
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function MapVisibility({ itemId }: { itemId: string }) {
  const act = useAction();
  const { data: hidden = false } = useMapHidden(itemId);
  return (
    <label className="flex items-start gap-2 text-sm text-ink">
      <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--accent)]" checked={!hidden} onChange={(e) => act(() => kn.setMapHidden(itemId, !e.target.checked))} />
      <span>
        Show on knowledge maps
        <span className="block text-[11px] text-muted">When off, dynamic maps and keyword views leave it out. Maps you built by hand still keep it until you remove it.</span>
      </span>
    </label>
  );
}
