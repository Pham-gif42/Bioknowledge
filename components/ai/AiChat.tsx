'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  BookmarkPlus,
  Bot,
  Copy,
  FilePlus2,
  Globe,
  Library,
  Link2,
  Loader2,
  NotebookPen,
  Send,
  Share2,
  ShieldAlert,
  Workflow,
  X,
} from 'lucide-react';
import { Button, Field, Input, Modal, PhaseBadge, Segmented, Textarea } from '../ui';
import { SourcePicker } from '../maps/SourcePicker';
import { Markdown } from './Markdown';
import { itemHref } from '../journal/LinkedItems';
import { useAiStatus, useCollections } from '@/lib/hooks';
import * as aiClient from '@/lib/ai/client';
import { createPage } from '@/lib/api';
import { appendQuoteToPage } from '@/lib/docs';
import * as journal from '@/lib/journal';
import * as maps from '@/lib/maps';
import { openNewMap, pickItem, toast } from '@/lib/store';
import { ITEM_ICON } from '@/lib/constants';
import { cn, errorMessage } from '@/lib/utils';
import type { AiMode, ChatMessage, Citation, ContextSel } from '@/lib/ai/client';

/** Shown wherever AI is used but no key has been configured yet. */
export function AiNotConfigured() {
  return (
    <div className="rounded-xl border border-dashed border-line bg-surface p-4 text-sm text-muted">
      <p className="flex items-center gap-2 font-medium text-ink">
        <Bot className="h-4 w-4" /> AI is not set up yet
      </p>
      <p className="mt-1">
        Add an <code>OPENAI_API_KEY</code> in Vercel → Settings → Environment Variables and redeploy. Until then everything else works normally,
        and nothing is sent anywhere.
      </p>
    </div>
  );
}

export function AiChat({
  conversationId: initialId = null,
  initialContext,
  initialQuestion,
  compact = false,
  onConversation,
}: {
  conversationId?: string | null;
  initialContext?: ContextSel;
  initialQuestion?: string;
  compact?: boolean;
  onConversation?: (id: string) => void;
}) {
  const qc = useQueryClient();
  const { data: status } = useAiStatus();
  const [conversationId, setConversationId] = useState<string | null>(initialId);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [mode, setMode] = useState<AiMode>('knowledge');
  const [context, setContext] = useState<ContextSel>(initialContext ?? aiClient.emptyContext());
  const [input, setInput] = useState(initialQuestion ?? '');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [picking, setPicking] = useState<'items' | 'collections' | null>(null);
  const end = useRef<HTMLDivElement>(null);

  // Load an existing conversation.
  useEffect(() => {
    if (!initialId) return;
    let alive = true;
    Promise.all([aiClient.getConversation(initialId), aiClient.getMessages(initialId)])
      .then(([c, msgs]) => {
        if (!alive) return;
        setMessages(msgs);
        if (c) {
          setMode(c.mode);
          if (c.context?.labels) setContext({ ...aiClient.emptyContext(), ...c.context.labels });
        }
      })
      .catch((e) => toast(errorMessage(e), 'error'));
    return () => {
      alive = false;
    };
  }, [initialId]);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  async function send() {
    const q = input.trim();
    if (!q || busy) return;
    setBusy(true);
    setNotice(null);
    setInput('');
    const tempUser: ChatMessage = { id: `u-${Date.now()}`, role: 'user', content: q, citations: [], created_at: new Date().toISOString() };
    const tempBot: ChatMessage = { id: `a-${Date.now()}`, role: 'assistant', content: '', citations: [], created_at: new Date().toISOString() };
    setMessages((m) => [...m, tempUser, tempBot]);
    const patchBot = (fn: (b: ChatMessage) => ChatMessage) => setMessages((m) => m.map((x) => (x.id === tempBot.id ? fn(x) : x)));
    try {
      await aiClient.streamChat({ conversationId, message: q, mode, context }, (ev) => {
        if (ev.t === 'meta') {
          if (!conversationId) {
            setConversationId(ev.conversationId);
            onConversation?.(ev.conversationId);
          }
          patchBot((b) => ({ ...b, citations: ev.sources.map((s) => ({ ...s, kind: 'item' as const })) }));
          const notes: string[] = [];
          if (ev.restrictedSkipped) notes.push(`${ev.restrictedSkipped} restricted item(s) were left out.`);
          if (ev.pending) notes.push(`${ev.pending} item(s) are not indexed yet — run “Index my library” in Settings for complete answers.`);
          if (notes.length) setNotice(notes.join(' '));
        } else if (ev.t === 'delta') patchBot((b) => ({ ...b, content: b.content + ev.v }));
        else if (ev.t === 'done') {
          patchBot((b) => ({ ...b, id: ev.messageId ?? b.id, citations: [...b.citations, ...ev.web.map((w) => ({ kind: 'web' as const, title: w.title, url: w.url }))] }));
          qc.invalidateQueries({ queryKey: ['ai-conversations'] });
        } else if (ev.t === 'error') {
          patchBot((b) => ({ ...b, content: `${b.content}\n\n⚠️ ${ev.message}` }));
        }
      });
    } catch (e) {
      patchBot((b) => ({ ...b, content: `⚠️ ${errorMessage(e)}` }));
    } finally {
      setBusy(false);
    }
  }

  if (status && !status.configured) return <AiNotConfigured />;

  const ctxCount = context.items.length + context.collections.length + (context.all ? 1 : 0);

  return (
    <div className={cn('flex min-h-0 flex-col', compact ? 'h-full' : 'h-full')}>
      {/* Context and mode */}
      <div className="space-y-2 border-b border-line p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            label="Mode"
            value={mode}
            onChange={setMode}
            options={[
              { id: 'knowledge', label: 'My Knowledge', icon: <Library className="h-4 w-4" /> },
              { id: 'web', label: 'Web', icon: <Globe className="h-4 w-4" /> },
              { id: 'combined', label: 'Combined', icon: <Workflow className="h-4 w-4" /> },
            ]}
          />
        </div>
        {mode !== 'web' && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-muted">Use:</span>
            {context.all && <Chip onRemove={() => setContext({ ...context, all: false })}>📚 Entire library</Chip>}
            {context.collections.map((c) => (
              <Chip key={c.id} onRemove={() => setContext({ ...context, collections: context.collections.filter((x) => x.id !== c.id) })}>
                🗂️ {c.name}
              </Chip>
            ))}
            {context.items.map((i) => (
              <Chip key={i.id} onRemove={() => setContext({ ...context, items: context.items.filter((x) => x.id !== i.id) })}>
                {ITEM_ICON[i.type] ?? '•'} {i.title}
              </Chip>
            ))}
            {ctxCount === 0 && <span className="text-muted">nothing selected yet —</span>}
            <button type="button" className="rounded-full border border-dashed border-line px-2 py-0.5 text-accent hover:bg-accent-soft" onClick={() => setPicking('items')}>
              + Items
            </button>
            <button type="button" className="rounded-full border border-dashed border-line px-2 py-0.5 text-accent hover:bg-accent-soft" onClick={() => setPicking('collections')}>
              + Collections
            </button>
            {!context.all && (
              <button type="button" className="rounded-full border border-dashed border-line px-2 py-0.5 text-accent hover:bg-accent-soft" onClick={() => setContext({ ...context, all: true })}>
                + Entire library
              </button>
            )}
            <label className="ml-auto inline-flex items-center gap-1 text-muted" title="Restricted items are never sent unless you tick this for this conversation.">
              <input type="checkbox" className="h-3.5 w-3.5 accent-[var(--danger)]" checked={context.allowRestricted} onChange={(e) => setContext({ ...context, allowRestricted: e.target.checked })} />
              <ShieldAlert className="h-3.5 w-3.5" /> Include restricted
            </label>
          </div>
        )}
      </div>

      {/* Messages */}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
        {messages.length === 0 && (
          <div className="mx-auto max-w-md py-8 text-center text-sm text-muted">
            <Bot className="mx-auto mb-2 h-8 w-8" />
            {mode === 'web'
              ? 'Ask a research question — answers come from a web search with linked sources.'
              : 'Choose what I may use above, then ask. Answers cite your pages, articles and PDF page numbers. Nothing else is sent.'}
          </div>
        )}
        {messages.map((m) => (
          <MessageView key={m.id} m={m} conversationId={conversationId} streaming={busy && m === messages[messages.length - 1] && m.role === 'assistant'} />
        ))}
        {notice && <p className="rounded-lg bg-surface-2 p-2 text-xs text-muted">{notice}</p>}
        <div ref={end} />
      </div>

      {/* Input */}
      <form
        className="flex items-end gap-2 border-t border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <Textarea
          rows={compact ? 2 : 3}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          placeholder="Ask about your research…  (Enter to send, Shift+Enter for a new line)"
          className="min-h-0 flex-1 resize-none"
          aria-label="Your question"
        />
        <Button type="submit" variant="primary" disabled={busy || !input.trim()} aria-label="Send">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </Button>
      </form>

      {picking === 'items' && (
        <PickItems
          onClose={() => setPicking(null)}
          onAdd={(items) => {
            setContext({ ...context, items: [...context.items, ...items.filter((x) => !context.items.some((y) => y.id === x.id))] });
            setPicking(null);
          }}
        />
      )}
      {picking === 'collections' && (
        <PickCollections
          selected={context.collections.map((c) => c.id)}
          onClose={() => setPicking(null)}
          onDone={(cols) => {
            setContext({ ...context, collections: cols });
            setPicking(null);
          }}
        />
      )}
    </div>
  );
}

function Chip({ children, onRemove }: { children: ReactNode; onRemove: () => void }) {
  return (
    <span className="inline-flex max-w-[16rem] items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-accent">
      <span className="truncate">{children}</span>
      <button type="button" aria-label="Remove from context" onClick={onRemove}>
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}

function MessageView({ m, conversationId, streaming }: { m: ChatMessage; conversationId: string | null; streaming: boolean }) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState<string | null>(null);
  if (m.role === 'user') {
    return (
      <div className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-accent px-3.5 py-2 text-sm text-on-accent">{m.content}</div>
    );
  }
  const items = m.citations.filter((c) => c.kind === 'item');
  const web = m.citations.filter((c) => c.kind === 'web');
  /** The selected part of this answer, or the whole answer. */
  const chosenText = () => {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && box.current?.contains(sel.anchorNode)) return sel.toString().trim();
    return m.content;
  };
  const citeLine = 'AI-generated answer (BioKnowledge Ask AI) — verify against the cited sources';
  const href = conversationId && typeof window !== 'undefined' ? `${window.location.origin}/ai?c=${conversationId}` : undefined;

  async function savePage(collectionId: string, title: string, text: string) {
    const nodes = [
      { type: 'paragraph', content: [{ type: 'text', marks: [{ type: 'italic' }], text: `${citeLine}.` }] },
      ...aiClient.markdownToDoc(text),
      ...(items.length
        ? [
            { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Sources' }] },
            {
              type: 'bulletList',
              content: items.map((c) => ({
                type: 'listItem',
                content: [
                  {
                    type: 'paragraph',
                    content: [
                      {
                        type: 'text',
                        text: `S${c.n}: ${c.title}${c.page ? `, p. ${c.page}` : ''}`,
                        marks: [{ type: 'link', attrs: { href: `${window.location.origin}${c.type === 'file' && c.page ? `/files/${c.itemId}?page=${c.page}` : itemHref(c.type ?? 'page', c.itemId!)}` } }],
                      },
                    ],
                  },
                ],
              })),
            },
          ]
        : []),
    ];
    const id = await createPage({ title, collectionId, content: { type: 'doc', content: nodes }, plain: text });
    if (conversationId) await journal.addLink(id, conversationId, 'derived_from');
    for (const c of items) if (c.itemId) await journal.addLink(id, c.itemId, 'references').catch(() => {});
    return id;
  }

  return (
    <div ref={box} className="max-w-full rounded-2xl rounded-bl-sm border border-line bg-surface px-3.5 py-3">
      {m.content ? <Markdown text={m.content} citations={m.citations} /> : <Loader2 className="h-4 w-4 animate-spin text-muted" />}
      {(items.length > 0 || web.length > 0) && !streaming && (
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer text-muted">
            {items.length ? `${items.length} source passage${items.length === 1 ? '' : 's'} from your library` : ''}
            {items.length && web.length ? ' · ' : ''}
            {web.length ? `${web.length} web source${web.length === 1 ? '' : 's'}` : ''}
          </summary>
          <ul className="mt-2 space-y-1.5">
            {items.map((c) => (
              <li key={`s${c.n}`} className="rounded-lg bg-surface-2 p-2">
                <Link href={c.type === 'file' && c.page ? `/files/${c.itemId}?page=${c.page}` : itemHref(c.type ?? 'page', c.itemId!)} className="font-medium text-accent hover:underline">
                  S{c.n} · {ITEM_ICON[c.type ?? 'page']} {c.title}
                  {c.page ? `, p. ${c.page}` : ''}
                </Link>
                {c.excerpt && <p className="mt-0.5 line-clamp-3 text-muted">{c.excerpt}</p>}
              </li>
            ))}
            {web.map((w) => (
              <li key={w.url}>
                <a href={w.url} target="_blank" rel="noopener noreferrer nofollow" className="text-accent hover:underline">
                  🌐 {w.title}
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}
      {!streaming && m.content && (
        <div className="mt-2 flex flex-wrap gap-1 border-t border-line pt-2">
          <Act icon={<Copy className="h-3.5 w-3.5" />} label="Copy" onClick={() => navigator.clipboard.writeText(chosenText()).then(() => toast('Copied'))} />
          <Act icon={<FilePlus2 className="h-3.5 w-3.5" />} label="New page" onClick={() => setSaving('page')} />
          <Act
            icon={<BookmarkPlus className="h-3.5 w-3.5" />}
            label="Append to page"
            onClick={async () => {
              const text = chosenText();
              const page = await pickItem({ title: 'Append this answer to which page?', types: ['page'] });
              if (!page) return;
              try {
                await appendQuoteToPage(page.id, text, citeLine, href);
                if (conversationId) await journal.addLink(page.id, conversationId, 'derived_from');
                toast(`Added to “${page.title}”`);
              } catch (e) {
                toast(errorMessage(e), 'error');
              }
            }}
          />
          <Act
            icon={<NotebookPen className="h-3.5 w-3.5" />}
            label="Work entry"
            onClick={async () => {
              try {
                const id = await journal.createEntry(`AI notes: ${m.content.split('\n')[0].replace(/^#+\s*/, '').slice(0, 60)}`, { notes: `${citeLine}.\n\n${chosenText()}`, entry_date: journal.isoDay() });
                if (conversationId) await journal.addLink(id, conversationId, 'derived_from');
                router.push(`/journal/${id}`);
              } catch (e) {
                toast(errorMessage(e), 'error');
              }
            }}
          />
          {conversationId && (
            <Act
              icon={<Link2 className="h-3.5 w-3.5" />}
              label="Link to article"
              onClick={async () => {
                const a = await pickItem({ title: 'Link this conversation to which article?', types: ['article'] });
                if (a) journal.addLink(conversationId, a.id, 'related_to').then(() => toast('Linked'), (e) => toast(errorMessage(e), 'error'));
              }}
            />
          )}
          {items.length > 0 && (
            <Act icon={<Share2 className="h-3.5 w-3.5" />} label="Map the sources" onClick={() => openNewMap({ title: 'Sources of an AI answer', itemIds: [...new Set(items.map((c) => c.itemId!))] })} />
          )}
          <span className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted">
            Diagram <PhaseBadge phase={6} />
          </span>
        </div>
      )}
      {saving === 'page' && (
        <SaveAsPage
          defaultTitle={m.content.split('\n').find((l) => l.trim())?.replace(/^#+\s*/, '').slice(0, 80) ?? 'AI answer'}
          onClose={() => setSaving(null)}
          onSave={async (collectionId, title) => {
            try {
              const id = await savePage(collectionId, title, chosenText());
              setSaving(null);
              router.push(`/pages/${id}`);
            } catch (e) {
              toast(errorMessage(e), 'error');
            }
          }}
        />
      )}
    </div>
  );
}

function Act({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted hover:bg-surface-2 hover:text-ink">
      {icon} {label}
    </button>
  );
}

function SaveAsPage({ defaultTitle, onClose, onSave }: { defaultTitle: string; onClose: () => void; onSave: (collectionId: string, title: string) => void }) {
  const { data: collections = [] } = useCollections();
  const [title, setTitle] = useState(defaultTitle);
  const [collectionId, setCollectionId] = useState('');
  return (
    <Modal
      title="Save as a knowledge page"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!collectionId || !title.trim()} onClick={() => onSave(collectionId, title.trim())}>
            Save page
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-xs text-muted">If you selected part of the answer, only that part is saved. The page is labelled as AI-generated and links to its sources.</p>
        <Field label="Title">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <select value={collectionId} onChange={(e) => setCollectionId(e.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm" aria-label="Collection">
          <option value="">Choose a collection…</option>
          {collections
            .filter((c) => !c.archived_at)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.icon} {c.name}
              </option>
            ))}
        </select>
      </div>
    </Modal>
  );
}

function PickItems({ onClose, onAdd }: { onClose: () => void; onAdd: (items: ContextSel['items']) => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      title="Choose what the AI may use"
      onClose={onClose}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!selected.length || busy}
            onClick={async () => {
              setBusy(true);
              try {
                const items = await maps.itemsByIds(selected);
                onAdd(items.map((i) => ({ id: i.id, title: i.title, type: i.item_type })));
              } catch (e) {
                toast(errorMessage(e), 'error');
              } finally {
                setBusy(false);
              }
            }}
          >
            Use {selected.length || ''} item{selected.length === 1 ? '' : 's'}
          </Button>
        </>
      }
    >
      <SourcePicker selected={selected} onChange={setSelected} />
    </Modal>
  );
}

function PickCollections({ selected, onClose, onDone }: { selected: string[]; onClose: () => void; onDone: (cols: ContextSel['collections']) => void }) {
  const { data: collections = [] } = useCollections();
  const [chosen, setChosen] = useState<string[]>(selected);
  return (
    <Modal
      title="Use these collections"
      onClose={onClose}
      footer={
        <Button variant="primary" onClick={() => onDone(collections.filter((c) => chosen.includes(c.id)).map((c) => ({ id: c.id, name: c.name })))}>
          Done
        </Button>
      }
    >
      <div className="space-y-1">
        {collections
          .filter((c) => !c.archived_at)
          .map((c) => (
            <label key={c.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--accent)]"
                checked={chosen.includes(c.id)}
                onChange={() => setChosen(chosen.includes(c.id) ? chosen.filter((x) => x !== c.id) : [...chosen, c.id])}
              />
              {c.icon} {c.name}
            </label>
          ))}
      </div>
    </Modal>
  );
}

/** Download a conversation as Markdown. */
export async function exportConversation(id: string, title: string) {
  const msgs = await aiClient.getMessages(id);
  const md = [`# ${title}`, '', ...msgs.flatMap((m) => [`## ${m.role === 'user' ? 'Question' : 'Answer'}`, '', m.content, '', ...(m.citations ?? []).map((c: Citation) => (c.kind === 'web' ? `- ${c.title}: ${c.url}` : `- S${c.n}: ${c.title}${c.page ? `, p. ${c.page}` : ''}`)), ''])].join('\n');
  const blob = new Blob([md], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${title.replace(/[^\w\- ]+/g, '').slice(0, 60) || 'conversation'}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

