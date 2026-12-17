'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Archive, ArrowDown, ArrowUp, LogOut, Monitor, Moon, Pencil, Sun } from 'lucide-react';
import { Button, Field, Input, Loading, PhaseBadge, Segmented } from './ui';
import { useAction, useCollections, useSettings } from '@/lib/hooks';
import * as api from '@/lib/api';
import { sb } from '@/lib/supabase/client';
import { openCollectionEditor, confirmAction, promptText } from '@/lib/store';
import { useActivityTypes, useTemplates } from '@/lib/hooks';
import * as journal from '@/lib/journal';
import * as maps from '@/lib/maps';
import { useRelationshipTypes, useAiStatus } from '@/lib/hooks';
import * as aiClient from '@/lib/ai/client';
import { toast } from '@/lib/store';
import { errorMessage } from '@/lib/utils';
import { Trash2, Plus } from 'lucide-react';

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

      <AiCard />
      <ActivityTypesCard />
      <TemplatesCard />
      <RelationshipTypesCard />

      <Card title="Coming in later phases">
        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          {[
            ['Custom templates', 6],
            ['Tag management', 6],
            ['File storage overview', 6],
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

function ActivityTypesCard() {
  const act = useAction();
  const { data: types = [] } = useActivityTypes();
  const ids = types.map((t) => t.id);
  return (
    <Card
      title="Work activity types"
      action={
        <Button
          size="sm"
          onClick={async () => {
            const name = await promptText({ title: 'New activity type', label: 'Name', placeholder: 'e.g. Cell culture', confirm: 'Add' });
            if (!name) return;
            const icon = (await promptText({ title: 'Icon for this type', label: 'Emoji', initial: '📌', confirm: 'Save' })) ?? '📌';
            act(() => journal.addActivityType(name, icon.slice(0, 8), '#A7BBA8', types.length + 1), 'Type added');
          }}
        >
          <Plus className="h-4 w-4" /> Add type
        </Button>
      }
    >
      <ul className="divide-y divide-line rounded-xl border border-line">
        {types.map((t, i) => (
          <li key={t.id} className="flex items-center gap-2 px-3 py-2">
            <input
              type="color"
              value={t.color}
              onChange={(e) => act(() => journal.updateActivityType(t.id, { color: e.target.value }))}
              className="h-6 w-6 cursor-pointer rounded border border-line bg-surface"
              aria-label={`Colour for ${t.name}`}
            />
            <button
              type="button"
              className="text-lg"
              aria-label={`Change icon for ${t.name}`}
              onClick={async () => {
                const icon = await promptText({ title: 'Icon', label: 'Emoji', initial: t.icon });
                if (icon) act(() => journal.updateActivityType(t.id, { icon: icon.slice(0, 8) }));
              }}
            >
              {t.icon}
            </button>
            <span className="min-w-0 flex-1 truncate text-sm text-ink">{t.name}</span>
            <button
              type="button"
              className="rounded p-1.5 text-muted hover:bg-surface-2"
              aria-label={`Rename ${t.name}`}
              onClick={async () => {
                const name = await promptText({ title: 'Rename activity type', initial: t.name });
                if (name) act(() => journal.updateActivityType(t.id, { name }));
              }}
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button type="button" className="rounded p-1.5 text-muted hover:bg-surface-2 disabled:opacity-30" disabled={i === 0} aria-label="Move up"
              onClick={() => act(() => api.moveInList('activity_types', ids, i, -1))}>
              <ArrowUp className="h-4 w-4" />
            </button>
            <button type="button" className="rounded p-1.5 text-muted hover:bg-surface-2 disabled:opacity-30" disabled={i === types.length - 1} aria-label="Move down"
              onClick={() => act(() => api.moveInList('activity_types', ids, i, 1))}>
              <ArrowDown className="h-4 w-4" />
            </button>
            <button
              type="button"
              className="rounded p-1.5 text-muted hover:bg-surface-2"
              aria-label={`Remove ${t.name}`}
              onClick={async () => {
                if (await confirmAction({ title: `Remove “${t.name}”?`, message: 'Entries with this type are kept; they just lose the type.', confirm: 'Remove', danger: true }))
                  act(() => journal.deleteActivityType(t.id), 'Type removed');
              }}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function TemplatesCard() {
  const act = useAction();
  const { data: templates = [] } = useTemplates();
  return (
    <Card title="Work Journal templates">
      {templates.length === 0 ? (
        <p className="text-sm text-muted">Open any work entry or meeting and choose “Save as template” from its menu. Templates appear when you create a new one.</p>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {templates.map((t) => (
            <li key={t.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              <span>{t.kind === 'meeting' ? '🗓️' : '🧰'}</span>
              <span className="flex-1 truncate text-ink">{t.name}</span>
              <button type="button" className="rounded p-1.5 text-muted hover:bg-surface-2" aria-label={`Delete template ${t.name}`} onClick={() => act(() => journal.deleteTemplate(t.id), 'Template deleted')}>
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function RelationshipTypesCard() {
  const act = useAction();
  const { data: types = [] } = useRelationshipTypes();
  return (
    <Card
      title="Relationship types"
      action={
        <Button
          size="sm"
          onClick={async () => {
            const label = await promptText({ title: 'New relationship type', label: 'Name', placeholder: 'e.g. Replicates', confirm: 'Add' });
            if (label) act(() => maps.addRelationshipType(label, '#94A3B8', types.length + 1), 'Type added');
          }}
        >
          <Plus className="h-4 w-4" /> Add type
        </Button>
      }
    >
      <p className="mb-3 text-sm text-muted">Used for links between items and on knowledge maps.</p>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {types.map((t) => (
          <li key={t.id} className="flex items-center gap-2 px-3 py-2">
            <input
              type="color"
              value={t.color}
              onChange={(e) => act(() => maps.updateRelationshipType(t.id, { color: e.target.value }))}
              className="h-6 w-6 cursor-pointer rounded border border-line bg-surface"
              aria-label={`Colour for ${t.label}`}
            />
            <span className="min-w-0 flex-1 truncate text-sm text-ink">{t.label}</span>
            <button
              type="button"
              className="rounded p-1.5 text-muted hover:bg-surface-2"
              aria-label={`Rename ${t.label}`}
              onClick={async () => {
                const label = await promptText({ title: 'Rename relationship type', initial: t.label });
                if (label) act(() => maps.updateRelationshipType(t.id, { label }));
              }}
            >
              <Pencil className="h-4 w-4" />
            </button>
            {t.key !== 'related_to' && (
              <button
                type="button"
                className="rounded p-1.5 text-muted hover:bg-surface-2"
                aria-label={`Remove ${t.label}`}
                onClick={async () => {
                  if (await confirmAction({ title: `Remove “${t.label}”?`, message: 'Existing links of this type become “Related to”. No item is deleted.', confirm: 'Remove', danger: true }))
                    act(() => maps.deleteRelationshipType(t.key), 'Type removed');
                }}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function AiCard() {
  const { data: status, isPending, refetch } = useAiStatus();
  const [progress, setProgress] = useState<string | null>(null);
  if (isPending) return <Card title="AI">{<Loading />}</Card>;
  if (!status?.configured) {
    return (
      <Card title="AI">
        <div className="space-y-2 text-sm text-muted">
          <p className="text-ink">AI is not set up yet. Everything else works without it.</p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>Create an API key at platform.openai.com → API keys (and add a payment method / spending limit).</li>
            <li>In Vercel → your project → Settings → Environment Variables, add <code>OPENAI_API_KEY</code> with that key (Production and Preview). Never add it with a NEXT_PUBLIC_ prefix.</li>
            <li>Optional: <code>OPENAI_MODEL</code> (default gpt-5-mini) and <code>OPENAI_EMBEDDING_MODEL</code> (default text-embedding-3-small).</li>
            <li>Redeploy (Deployments → ⋯ → Redeploy), then reload this page.</li>
          </ol>
        </div>
      </Card>
    );
  }
  const models = Object.entries(status.usage) as [string, { input: number; output: number; requests: number }][];
  return (
    <Card title="AI">
      <div className="space-y-4 text-sm">
        <dl className="grid grid-cols-2 gap-2">
          <div>
            <dt className="text-xs text-muted">Chat model</dt>
            <dd className="text-ink">{status.chatModel}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Search (embedding) model</dt>
            <dd className="text-ink">{status.embedModel}</dd>
          </div>
        </dl>
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Usage this month</p>
          {models.length === 0 ? (
            <p className="text-muted">No AI requests yet this month.</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="py-1 font-medium">Model</th>
                  <th className="py-1 font-medium">Requests</th>
                  <th className="py-1 font-medium">Input tokens</th>
                  <th className="py-1 font-medium">Output tokens</th>
                </tr>
              </thead>
              <tbody>
                {models.map(([m, u]) => (
                  <tr key={m} className="border-t border-line">
                    <td className="py-1">{m}</td>
                    <td className="py-1">{u.requests}</td>
                    <td className="py-1">{u.input.toLocaleString()}</td>
                    <td className="py-1">{u.output.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="mt-1 text-xs text-muted">Multiply by the current prices on openai.com/api/pricing for the cost. Set a monthly spending limit in your OpenAI account.</p>
        </div>
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Library index</p>
          <p className="text-muted">
            {status.indexed} of {status.total} items indexed for semantic search. Items are also indexed automatically the first time you ask about them.
          </p>
          <Button
            size="sm"
            className="mt-2"
            disabled={progress !== null}
            onClick={async () => {
              setProgress('Starting…');
              try {
                const r = await aiClient.indexLibrary((done, pending) => setProgress(`Indexed ${done} · ${pending} to go…`));
                toast(`Library indexed (${r.done} updated)`);
                refetch();
              } catch (e) {
                toast(errorMessage(e), 'error');
              } finally {
                setProgress(null);
              }
            }}
          >
            {progress ?? 'Index my library'}
          </Button>
        </div>
        <div className="rounded-lg bg-surface-2 p-3 text-xs text-muted">
          <p className="font-medium text-ink">Privacy</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            <li>The AI only receives what you select (a page, collections, items or “Entire library”) — never everything automatically.</li>
            <li>Items marked <b>Restricted</b> are never sent unless you explicitly allow it for that request.</li>
            <li>Indexing (for search) sends text of non-restricted items to OpenAI’s embedding service.</li>
            <li>Requests are sent with storage turned off (store: false). Your API key stays on the server.</li>
          </ul>
        </div>
      </div>
    </Card>
  );
}
