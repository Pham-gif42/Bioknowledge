'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Archive, ArrowDown, ArrowUp, LogOut, Monitor, Moon, Pencil, Sun } from 'lucide-react';
import { Button, Field, Input, Loading, PhaseBadge, Segmented } from './ui';
import { useAction, useCollections, useSettings } from '@/lib/hooks';
import * as api from '@/lib/api';
import { sb } from '@/lib/supabase/client';
import { openCollectionEditor } from '@/lib/store';

export function SettingsView() {
  const router = useRouter();
  const act = useAction();
  const { data: settings, isPending } = useSettings();
  const { data: user } = useQuery({ queryKey: ['user'], queryFn: api.currentUser });
  const { data: collections = [] } = useCollections();
  const [name, setName] = useState('');

  useEffect(() => setName(settings?.display_name ?? ''), [settings?.display_name]);

  if (isPending) return <Loading />;
  const live = collections.filter((c) => !c.archived_at);
  const ids = live.map((c) => c.id);

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
      <h1 className="font-serif text-3xl text-ink">Settings</h1>

      <Card title="Profile">
        <div className="space-y-3">
          <Field label="Display name" hint="Used in the dashboard greeting.">
            <div className="flex gap-2">
              <Input value={name} onChange={(e) => setName(e.target.value)} />
              <Button onClick={() => act(() => api.saveSettings({ display_name: name.trim() }), 'Saved')}>Save</Button>
            </div>
          </Field>
          <p className="text-sm text-muted">Signed in as {user?.email ?? '…'}</p>
          <Button
            variant="ghost"
            onClick={async () => {
              await sb().auth.signOut();
              router.replace('/login');
              router.refresh();
            }}
          >
            <LogOut className="h-4 w-4" /> Sign out
          </Button>
        </div>
      </Card>

      <Card title="Appearance">
        <Segmented
          label="Theme"
          value={settings?.theme ?? 'system'}
          onChange={(theme) => act(() => api.saveSettings({ theme }))}
          options={[
            { id: 'light', label: 'Light', icon: <Sun className="h-4 w-4" /> },
            { id: 'dark', label: 'Dark', icon: <Moon className="h-4 w-4" /> },
            { id: 'system', label: 'System', icon: <Monitor className="h-4 w-4" /> },
          ]}
        />
      </Card>

      <Card title="Collections" action={<Button size="sm" variant="primary" onClick={() => openCollectionEditor()}>New collection</Button>}>
        <ul className="divide-y divide-line rounded-xl border border-line">
          {live.map((c, i) => (
            <li key={c.id} className="flex items-center gap-2 px-3 py-2">
              <span className="h-6 w-1 rounded-full" style={{ background: c.color }} />
              <span className="text-lg">{c.icon}</span>
              <span className="min-w-0 flex-1 truncate text-sm text-ink">{c.name}</span>
              <button type="button" className="rounded p-1.5 text-muted hover:bg-surface-2 disabled:opacity-30" disabled={i === 0} onClick={() => act(() => api.moveInList('collections', ids, i, -1))} aria-label={`Move ${c.name} up`}>
                <ArrowUp className="h-4 w-4" />
              </button>
              <button type="button" className="rounded p-1.5 text-muted hover:bg-surface-2 disabled:opacity-30" disabled={i === live.length - 1} onClick={() => act(() => api.moveInList('collections', ids, i, 1))} aria-label={`Move ${c.name} down`}>
                <ArrowDown className="h-4 w-4" />
              </button>
              <button type="button" className="rounded p-1.5 text-muted hover:bg-surface-2" onClick={() => openCollectionEditor(c)} aria-label={`Edit ${c.name}`}>
                <Pencil className="h-4 w-4" />
              </button>
              <button type="button" className="rounded p-1.5 text-muted hover:bg-surface-2" onClick={() => act(() => api.archiveCollection(c.id, true), 'Archived')} aria-label={`Archive ${c.name}`}>
                <Archive className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-muted">The order here is the order in the sidebar and on the dashboard.</p>
      </Card>

      <Card title="Coming in later phases">
        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          {[
            ['Custom templates', 6],
            ['Tag management', 2],
            ['Activity types', 3],
            ['Relationship types', 4],
            ['AI configuration & usage costs', 5],
            ['File storage management', 2],
            ['Privacy preferences for AI', 5],
            ['Import & full backup with files', 6],
          ].map(([label, phase]) => (
            <li key={label as string} className="flex items-center justify-between rounded-lg border border-dashed border-line px-3 py-2 text-muted">
              {label}
              <PhaseBadge phase={phase as number} />
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function Card({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-serif text-lg text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
