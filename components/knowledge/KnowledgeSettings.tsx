'use client';

/**
 * Keywords of one item, kept simple: save the keywords you want, and switch
 * on “Show on map” for the ones that should appear on your knowledge map.
 * Works without any AI key.
 */
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, RefreshCw, Sparkles, Trash2, X } from 'lucide-react';
import { Button, Input, Spinner } from '../ui';
import { useAction, useHighlights, useItemKeywords, useKeywords } from '@/lib/hooks';
import * as kn from '@/lib/knowledge';
import * as maps from '@/lib/maps';
import { grabSelection } from '@/lib/selection';
import { confirmAction, openHighlightDialog, pickItem, toast } from '@/lib/store';
import { HIGHLIGHT_KINDS } from '@/lib/constants';
import { cn, errorMessage } from '@/lib/utils';
import type { ItemKeyword, ItemType } from '@/lib/types';

export function KeywordsPanel({ itemId, itemType }: { itemId: string; itemType: ItemType; title?: string }) {
  const act = useAction();
  const qc = useQueryClient();
  const { data: kws = [], error: kwError } = useItemKeywords(itemId);
  const { data: dict = [] } = useKeywords();
  const sug = useQuery({ queryKey: ['kw-suggestions', itemId], queryFn: () => kn.getSuggestions(itemId), retry: false });
  const onMaps = useQuery({ queryKey: ['maps-with-item', itemId], queryFn: () => maps.mapsWithItem(itemId), retry: false });
  const [scanning, setScanning] = useState(false);
  const [input, setInput] = useState('');
  const [showSug, setShowSug] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const auto = useRef(false);
  const filled = useRef(false);

  // Older keywords: look up where they appear in the text, once.
  useEffect(() => {
    if (filled.current || !kws.length || !kws.some((k) => k.context === '')) return;
    filled.current = true;
    kn.fillMissingContext(itemId, kws)
      .then((changed) => {
        if (changed) qc.invalidateQueries({ queryKey: ['item-keywords', itemId] });
      })
      .catch(() => {});
  }, [kws, itemId, qc]);

  const migrationMissing = kwError && /item_keywords|keywords|schema cache|does not exist/i.test(errorMessage(kwError));

  async function scan(force = false) {
    setScanning(true);
    try {
      const r = await kn.indexItem(itemId, itemType, { force });
      qc.setQueryData(['kw-suggestions', itemId], { suggestions: r.suggestions, indexed: true });
    } catch (e) {
      if (force) toast(errorMessage(e), 'error');
    } finally {
      setScanning(false);
    }
  }

  // Prepare suggestions quietly in the background (local, free).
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

  // Turning “Show on map” on: if this item is on no map yet, ask which map once.
  async function toggleMap(k: ItemKeyword) {
    if (k.show_on_map) return act(() => kn.updateItemKeyword(k.id, { show_on_map: false }));
    const list = onMaps.data ?? [];
    if (list.length) return act(() => kn.updateItemKeyword(k.id, { show_on_map: true }), `Shown on ${list.length === 1 ? `“${list[0].title}”` : `${list.length} maps`}`);
    const target = await pickItem({ title: 'This document is not on a map yet — add it to which map?', types: ['map'] });
    if (!target) return;
    if (await act(() => maps.addItemWithKeywords(target.id, itemId, [k.keyword_id]), `Added to “${target.title}”`)) qc.invalidateQueries({ queryKey: ['maps-with-item', itemId] });
  }

  const suggestions = (sug.data?.suggestions ?? []).filter((s) => !kws.some((k) => k.name.toLowerCase() === s.term.toLowerCase()));

  return (
    <div className="space-y-3 text-sm">
      {kws.length === 0 ? (
        <p className="text-xs text-muted">No keywords yet. Select a word in the text and tap 🔑 Keyword, or type one below.</p>
      ) : (
        <>
          <div className="flex items-center gap-2 text-xs">
            {selecting ? (
              <>
                <button type="button" className="text-accent hover:underline" onClick={() => setPicked(picked.length === kws.length ? [] : kws.map((k) => k.id))}>
                  {picked.length === kws.length ? 'Select none' : 'Select all'}
                </button>
                <span className="flex-1 text-muted">{picked.length} selected</span>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={!picked.length}
                  onClick={async () => {
                    const names = kws.filter((k) => picked.includes(k.id)).map((k) => k.name);
                    if (!(await confirmAction({ title: `Delete ${names.length} keyword${names.length === 1 ? '' : 's'} from this document?`, message: `${names.join(', ')} will be removed from this document (and from maps through it). The document and the keywords on other documents stay.`, confirm: 'Delete', danger: true }))) return;
                    if (await act(() => kn.removeItemKeywords(picked), 'Deleted')) {
                      setPicked([]);
                      setSelecting(false);
                    }
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </Button>
                <button type="button" className="text-muted hover:text-ink" onClick={() => { setSelecting(false); setPicked([]); }}>
                  Cancel
                </button>
              </>
            ) : (
              <>
                <span className="flex-1 text-muted">
                  {kws.length} keyword{kws.length === 1 ? '' : 's'} · switch on = show on map
                </span>
                {kws.length > 1 && (
                  <button type="button" className="text-accent hover:underline" onClick={() => setSelecting(true)}>
                    Select to delete
                  </button>
                )}
              </>
            )}
          </div>
          <ul className="divide-y divide-line rounded-lg border border-line">
            {kws.map((k) => {
              const href = kn.keywordHref(k, itemType, itemId);
              const isPicked = picked.includes(k.id);
              return (
                <li key={k.id} className={cn('px-2.5 py-2', isPicked && 'bg-danger/5')}>
                  <div className="flex items-center gap-2">
                    {selecting ? (
                      <input type="checkbox" className="h-4 w-4 accent-[var(--danger)]" checked={isPicked} onChange={() => setPicked(isPicked ? picked.filter((x) => x !== k.id) : [...picked, k.id])} aria-label={`Select ${k.name}`} />
                    ) : (
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: k.color }} />
                    )}
                    <Link href={`/keywords?k=${k.keyword_id}`} className="min-w-0 flex-1 truncate font-medium text-ink hover:underline" title="Open keyword">
                      {k.name}
                    </Link>
                    {!selecting && (
                      <>
                        <Switch on={k.show_on_map} label={`Show ${k.name} on map`} onChange={() => toggleMap(k)} />
                        <button type="button" className="rounded p-1 text-muted hover:bg-surface-2 hover:text-danger" aria-label={`Delete ${k.name}`} title="Delete this keyword from the document" onClick={() => act(() => kn.removeItemKeyword(k.id), `Deleted “${k.name}”`)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                  {k.context ? (
                    <Link href={href} className="mt-1 block rounded-md bg-surface-2/60 px-2 py-1 text-[12px] leading-snug text-muted hover:text-ink" title="Open the original place">
                      <Mark text={k.context} term={k.name} />
                      {k.page_number ? <span className="ml-1 whitespace-nowrap text-accent">· p. {k.page_number} ↗</span> : <span className="ml-1 text-accent">↗</span>}
                    </Link>
                  ) : k.context === '' ? (
                    <p className="mt-1 text-[11px] text-muted">Not found in the text (typed by you).</p>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {onMaps.data?.length ? (
            <p className="-mt-1 text-right text-[11px] text-muted">
              On map:{' '}
              {onMaps.data.map((m, i) => (
                <span key={m.id}>
                  {i > 0 && ', '}
                  <Link href={`/maps/${m.id}`} className="text-accent hover:underline">
                    {m.title}
                  </Link>
                </span>
              ))}
            </p>
          ) : null}
        </>
      )}

      <div className="flex gap-1.5">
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
          placeholder="Type a keyword…"
          className="h-8 flex-1 text-sm"
          aria-label="Add a keyword"
        />
        <datalist id={`kw-dict-${itemId}`}>
          {dict.map((k) => (
            <option key={k.id} value={k.name} />
          ))}
        </datalist>
        <Button size="sm" onClick={() => add(input)} disabled={!input.trim()}>
          Save
        </Button>
      </div>

      <div>
        <button type="button" className="inline-flex items-center gap-1 text-xs text-accent hover:underline" onClick={() => setShowSug((v) => !v)}>
          {showSug ? 'Hide ideas' : `Keyword ideas from this text${suggestions.length ? ` (${suggestions.length})` : ''}`}
        </button>
        {showSug && (
          <div className="mt-1.5">
            {scanning ? (
              <p className="flex items-center gap-1.5 text-xs text-muted">
                <Spinner className="h-3 w-3" /> Reading the text…
              </p>
            ) : suggestions.length === 0 ? (
              <p className="text-xs text-muted">
                No ideas yet.{' '}
                <button type="button" className="text-accent hover:underline" onClick={() => scan(true)}>
                  <RefreshCw className="mr-0.5 inline h-3 w-3" />
                  Read again
                </button>
              </p>
            ) : (
              <div className="flex flex-wrap gap-1">
                {suggestions.slice(0, 12).map((s) => (
                  <span key={s.norm} className="inline-flex items-center rounded-full border border-dashed border-line text-xs" title={s.reasons.join(' · ')}>
                    <button type="button" className="inline-flex items-center gap-0.5 py-1 pl-2 pr-1 text-ink hover:text-accent" onClick={() => act(() => kn.acceptSuggestion(itemId, s))}>
                      <Plus className="h-3 w-3" /> {s.term}
                    </button>
                    <button type="button" className="py-1 pl-0.5 pr-1.5 text-muted hover:text-danger" aria-label={`Not useful: ${s.term}`} title="Not useful" onClick={() => act(() => kn.rejectSuggestion(itemId, s.norm))}>
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** The sentence with the keyword in bold. */
function Mark({ text, term }: { text: string; term: string }) {
  const i = text.toLowerCase().indexOf(term.toLowerCase());
  if (i < 0) return <>“{text}”</>;
  return (
    <>
      “{text.slice(0, i)}
      <b className="font-semibold text-ink">{text.slice(i, i + term.length)}</b>
      {text.slice(i + term.length)}”
    </>
  );
}

function Switch({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      title={on ? 'Shown on map — tap to hide' : 'Tap to show on map'}
      onClick={onChange}
      className={cn('relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors', on ? 'bg-accent' : 'bg-line')}
    >
      <span className={cn('inline-block h-4 w-4 rounded-full bg-white shadow transition-transform', on ? 'translate-x-4' : 'translate-x-0.5')} />
    </button>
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

