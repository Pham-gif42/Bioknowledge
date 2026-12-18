'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, EmptyState, Field, Input, Loading, Modal, Textarea } from '../ui';
import { SourcePicker } from './SourcePicker';
import { useMaps, useRefresh } from '@/lib/hooks';
import * as maps from '@/lib/maps';
import { layout } from '@/lib/layout';
import { closeDialog, openNewMap, toast } from '@/lib/store';
import { COLOR_SWATCHES, MAP_LAYOUTS } from '@/lib/constants';
import { cn, errorMessage, timeAgo } from '@/lib/utils';
import type { MapLayout } from '@/lib/types';

export function MapsView() {
  const { data: list, isPending } = useMaps();
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl text-ink">Knowledge Maps</h1>
          <p className="mt-1 text-sm text-muted">Interactive maps of your documents, keywords and highlights — hand-picked, or following a collection or keyword.</p>
        </div>
        <Button variant="primary" onClick={() => openNewMap()}>
          <Plus className="h-4 w-4" /> New map
        </Button>
      </div>
      <div className="mt-6">
        {isPending ? (
          <Loading />
        ) : !list?.length ? (
          <EmptyState title="No maps yet" action={<Button variant="primary" onClick={() => openNewMap()}>Create your first map</Button>}>
            Pick a few notes, articles, meetings and work entries, connect them, and save the map. Removing something from a map never deletes it.
          </EmptyState>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {list.map((m) => (
              <Link key={m.id} href={`/maps/${m.id}`} className="group overflow-hidden rounded-2xl border border-line bg-surface shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                <div className="h-2" style={{ background: m.color }} />
                <div className="p-4">
                  <div className="flex items-center gap-2">
                    <span className="text-2xl">{m.icon}</span>
                    <h3 className="truncate font-medium text-ink">{m.title}</h3>
                  </div>
                  <p className="mt-1 line-clamp-2 min-h-[2.5rem] text-sm text-muted">{m.description || 'No description.'}</p>
                  <p className="mt-2 text-xs text-muted">
                    {m.node_count} node{m.node_count === 1 ? '' : 's'} · {MAP_LAYOUTS.find((l) => l.id === m.layout)?.label}
                    {m.settings?.mode === 'dynamic' ? ' · Dynamic' : ''} · {timeAgo(m.updated_at)}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Create a map: name, look, layout, and exactly which items to show. */
export function NewMapDialog({ preset }: { preset?: { title?: string; itemIds?: string[] } }) {
  const router = useRouter();
  const refresh = useRefresh();
  const [title, setTitle] = useState(preset?.title ?? '');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState('🕸️');
  const [color, setColor] = useState(COLOR_SWATCHES[0]);
  const [kind, setKind] = useState<MapLayout>('network');
  const [selected, setSelected] = useState<string[]>(preset?.itemIds ?? []);
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    try {
      const id = await maps.createMap({ title, description, icon, color, layout: kind });
      if (selected.length) {
        const [items, rels] = await Promise.all([maps.itemsByIds(selected), maps.relationshipsAmong(selected)]);
        const pos = layout(
          kind,
          items.map((i) => ({ id: i.id, group: i.item_type, w: 200, h: 56 })),
          rels.map((r) => ({ source: r.source_id, target: r.target_id })),
        );
        await maps.addNodes(id, items.map((i) => ({ id: i.id, x: pos[i.id]?.x ?? 0, y: pos[i.id]?.y ?? 0 })));
      }
      await refresh();
      closeDialog();
      router.push(`/maps/${id}`);
    } catch (e) {
      toast(errorMessage(e), 'error');
      setBusy(false);
    }
  }

  return (
    <Modal
      title="New knowledge map"
      onClose={closeDialog}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={closeDialog}>
            Cancel
          </Button>
          <Button variant="primary" onClick={create} disabled={busy || !title.trim()}>
            {busy ? 'Creating…' : selected.length ? `Create with ${selected.length} item${selected.length === 1 ? '' : 's'}` : 'Create empty map'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex gap-3">
          <Field label="Icon">
            <Input value={icon} onChange={(e) => setIcon(e.target.value)} className="w-16 text-center text-lg" maxLength={8} />
          </Field>
          <div className="flex-1">
            <Field label="Map name">
              <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. AAV delivery evidence" />
            </Field>
          </div>
        </div>
        <Field label="Description" hint="Optional.">
          <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-ink">Colour</span>
          {COLOR_SWATCHES.map((c) => (
            <button key={c} type="button" aria-label={`Colour ${c}`} onClick={() => setColor(c)} className={cn('h-7 w-7 rounded-full ring-offset-2 ring-offset-surface', color === c && 'ring-2 ring-ink')} style={{ background: c }} />
          ))}
        </div>
        <Field label="Layout">
          <div className="grid gap-1.5 sm:grid-cols-2">
            {MAP_LAYOUTS.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setKind(l.id)}
                className={cn('rounded-lg border px-3 py-2 text-left text-sm', kind === l.id ? 'border-accent bg-accent-soft' : 'border-line hover:bg-surface-2')}
              >
                <span className="block font-medium text-ink">{l.label}</span>
                <span className="block text-xs text-muted">{l.hint}</span>
              </button>
            ))}
          </div>
        </Field>
        <div>
          <p className="mb-2 text-sm font-medium text-ink">What to show</p>
          <SourcePicker selected={selected} onChange={setSelected} />
        </div>
      </div>
    </Modal>
  );
}
