'use client';

/** Browser side of the AI features. Every call goes to our own server routes. */
import { sb } from '../supabase/client';
import { confirmAction } from '../store';

export type AiMode = 'knowledge' | 'web' | 'combined';

export interface ContextSel {
  items: { id: string; title: string; type: string }[];
  collections: { id: string; name: string }[];
  all: boolean;
  allowRestricted: boolean;
}
export const emptyContext = (): ContextSel => ({ items: [], collections: [], all: false, allowRestricted: false });

export interface Citation {
  kind: 'item' | 'web';
  n?: number;
  itemId?: string;
  type?: string;
  title: string;
  page?: number | null;
  excerpt?: string;
  url?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations: Citation[];
  created_at: string;
}

export interface Conversation {
  id: string;
  title: string;
  mode: AiMode;
  context: { itemIds?: string[]; collectionIds?: string[]; all?: boolean; allowRestricted?: boolean; labels?: ContextSel };
  message_count: number;
  updated_at: string;
  deleted_at: string | null;
}

export interface AiStatus {
  configured: boolean;
  chatModel: string;
  embedModel: string;
  usage: Record<string, { input: number; output: number; requests: number }>;
  indexed: number;
  total: number;
}

export class AiClientError extends Error {
  constructor(
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new AiClientError(j.error ?? `Request failed (${r.status})`, j.code);
  return j as T;
}

export async function aiStatus(): Promise<AiStatus> {
  const r = await fetch('/api/ai/status', { cache: 'no-store' });
  if (!r.ok) throw new AiClientError('Could not check AI status');
  return r.json();
}

/**
 * Run an AI task. If the item is marked Restricted, asks the user first and
 * only then sends it, with explicit permission for this one request.
 */
export async function aiTask<T>(body: Record<string, unknown>): Promise<T> {
  try {
    return await post<T>('/api/ai/task', body);
  } catch (e) {
    if (e instanceof AiClientError && e.code === 'restricted') {
      const ok = await confirmAction({
        title: 'Send restricted information to the AI service?',
        message: 'This item is marked Restricted. Its text would be sent to OpenAI for this one request. Only continue if you are allowed to.',
        confirm: 'Send this once',
        danger: true,
      });
      if (!ok) throw new AiClientError('Cancelled — nothing was sent.', 'cancelled');
      return post<T>('/api/ai/task', { ...body, allowRestricted: true });
    }
    throw e;
  }
}

/** Index the whole library in small batches. */
export async function indexLibrary(onProgress: (done: number, pending: number) => void) {
  let done = 0;
  for (let guard = 0; guard < 400; guard++) {
    const r = await post<{ indexed: number; pending: number; total: number }>('/api/ai/index', { context: { all: true }, batch: 12 });
    done += r.indexed;
    onProgress(done, r.pending);
    if (r.pending === 0) return { done, total: r.total };
  }
  return { done, total: done };
}

export type ChatEvent =
  | { t: 'meta'; conversationId: string; sources: Citation[]; restrictedSkipped: number; pending: number }
  | { t: 'delta'; v: string }
  | { t: 'done'; messageId: string | null; web: { url: string; title: string }[] }
  | { t: 'error'; message: string };

export async function streamChat(
  body: { conversationId: string | null; message: string; mode: AiMode; context: ContextSel },
  onEvent: (e: ChatEvent) => void,
) {
  const r = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      conversationId: body.conversationId,
      message: body.message,
      mode: body.mode,
      context: {
        itemIds: body.context.items.map((i) => i.id),
        collectionIds: body.context.collections.map((c) => c.id),
        all: body.context.all,
        allowRestricted: body.context.allowRestricted,
        labels: body.context,
      },
    }),
  });
  if (!r.ok || !r.body) {
    const j = await r.json().catch(() => ({}));
    throw new AiClientError(j.error ?? `Request failed (${r.status})`, j.code);
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (line) onEvent(JSON.parse(line) as ChatEvent);
    }
  }
}

// ---------------------------------------------------------------------
// Conversations (read directly under row-level security)
// ---------------------------------------------------------------------
export async function listConversations(): Promise<Conversation[]> {
  const { data, error } = await sb().from('v_ai_conversations').select('*').is('deleted_at', null).order('updated_at', { ascending: false }).limit(200);
  if (error) throw new Error(error.message);
  return data as Conversation[];
}

export async function getConversation(id: string): Promise<Conversation | null> {
  const { data, error } = await sb().from('v_ai_conversations').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  return data as Conversation | null;
}

export async function getMessages(id: string): Promise<ChatMessage[]> {
  const { data, error } = await sb().from('ai_messages').select('*').eq('conversation_id', id).order('created_at');
  if (error) throw new Error(error.message);
  return data as ChatMessage[];
}

// ---------------------------------------------------------------------
// Markdown → editor document (for saving answers as pages)
// ---------------------------------------------------------------------
type Node = Record<string, unknown>;

function inline(text: string): Node[] {
  const out: Node[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\((https?:\/\/[^)\s]+)\))/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > last) out.push({ type: 'text', text: text.slice(last, m.index) });
    const t = m[0];
    if (t.startsWith('**')) out.push({ type: 'text', text: t.slice(2, -2), marks: [{ type: 'bold' }] });
    else if (t.startsWith('`')) out.push({ type: 'text', text: t.slice(1, -1), marks: [{ type: 'code' }] });
    else if (t.startsWith('[')) {
      const label = t.slice(1, t.indexOf(']'));
      out.push({ type: 'text', text: label, marks: [{ type: 'link', attrs: { href: m[2] } }] });
    } else out.push({ type: 'text', text: t.slice(1, -1), marks: [{ type: 'italic' }] });
    last = m.index! + t.length;
  }
  if (last < text.length) out.push({ type: 'text', text: text.slice(last) });
  return out.filter((n) => (n.text as string)?.length);
}

export function markdownToDoc(md: string): Node[] {
  const nodes: Node[] = [];
  let list: { ordered: boolean; items: Node[] } | null = null;
  const flush = () => {
    if (list) nodes.push({ type: list.ordered ? 'orderedList' : 'bulletList', content: list.items });
    list = null;
  };
  const lines = md.replace(/\r/g, '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('```')) {
      flush();
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i].startsWith('```'); i++) code.push(lines[i]);
      nodes.push({ type: 'codeBlock', content: code.length ? [{ type: 'text', text: code.join('\n') }] : [] });
      continue;
    }
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    const ul = /^\s*[-*]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (h) {
      flush();
      nodes.push({ type: 'heading', attrs: { level: h[1].length }, content: inline(h[2]) });
    } else if (ul || ol) {
      const ordered = Boolean(ol);
      if (!list || list.ordered !== ordered) {
        flush();
        list = { ordered, items: [] };
      }
      list.items.push({ type: 'listItem', content: [{ type: 'paragraph', content: inline((ul ?? ol)![1]) }] });
    } else if (!line.trim()) {
      flush();
    } else {
      flush();
      nodes.push({ type: 'paragraph', content: inline(line.replace(/^\|/, '').replace(/\|$/, '')) });
    }
  }
  flush();
  return nodes;
}
