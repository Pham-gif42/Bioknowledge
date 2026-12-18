'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Link from '@tiptap/extension-link';
import {
  Bold,
  Code,
  CodeSquare,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  KeyRound,
  Undo2,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import * as api from '@/lib/api';
import { promptText, setSaveState, toast } from '@/lib/store';
import * as kn from '@/lib/knowledge';
import { findContext } from '@/lib/keywords/context';
import { cn, safeUrl } from '@/lib/utils';
import type { ContentBlock } from '@/lib/types';

const SAVE_DELAY = 800;
const RETRY_DELAY = 5000;

interface Draft {
  content: unknown;
  plain: string;
  at: number;
}

/**
 * Rich-text editor for one page tab. Saves automatically, keeps a local
 * draft until the server confirms, and offers to recover an unsaved draft.
 */
export function PageEditor({
  pageId,
  tabId,
  block,
  editable,
}: {
  pageId: string;
  tabId: string;
  block: ContentBlock | null;
  editable: boolean;
}) {
  const draftKey = `bk-draft:${tabId}`;
  const blockId = useRef<string | null>(block?.id ?? null);
  const pending = useRef<{ content: unknown; plain: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef(false);
  const [recoverable, setRecoverable] = useState<Draft | null>(null);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (saving.current || !pending.current) return;
    const p = pending.current;
    pending.current = null;
    saving.current = true;
    setSaveState('saving');
    try {
      blockId.current = await api.saveBlock({ id: blockId.current, pageId, tabId, content: p.content, plain: p.plain });
      if (!pending.current) {
        try {
          localStorage.removeItem(draftKey);
        } catch {}
        setSaveState('saved');
      }
    } catch {
      // Keep the newest version queued and try again shortly.
      pending.current = pending.current ?? p;
      setSaveState(navigator.onLine ? 'error' : 'offline');
      timer.current = setTimeout(() => void flush(), RETRY_DELAY);
    } finally {
      saving.current = false;
      if (pending.current && !timer.current) timer.current = setTimeout(() => void flush(), SAVE_DELAY);
    }
  }, [pageId, tabId, draftKey]);

  const initial = isDoc(block?.content) ? (block!.content as object) : '';

  const editor = useEditor({
    extensions: [
      StarterKit,
      Placeholder.configure({ placeholder: 'Start writing…  Use the toolbar for headings, lists, checklists, quotes and code.' }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Link.configure({ openOnClick: false, autolink: true, HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' } }),
    ],
    content: initial,
    editable,
    immediatelyRender: false,
    editorProps: { attributes: { class: 'bk-prose-content', 'aria-label': 'Page content' } },
    onUpdate: ({ editor }) => {
      const content = editor.getJSON();
      const plain = editor.getText({ blockSeparator: '\n' });
      pending.current = { content, plain };
      try {
        localStorage.setItem(draftKey, JSON.stringify({ content, plain, at: Date.now() } satisfies Draft));
      } catch {}
      setSaveState('unsaved');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), SAVE_DELAY);
    },
  });

  // Reading / editing mode.
  useEffect(() => {
    editor?.setEditable(editable);
  }, [editor, editable]);

  // Offer to recover a local draft that never reached the server.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;
      const d = JSON.parse(raw) as Draft;
      const serverAt = block ? Date.parse(block.updated_at) : 0;
      if (isDoc(d.content) && d.at > serverAt) setRecoverable(d);
      else localStorage.removeItem(draftKey);
    } catch {}
  }, [draftKey, block]);

  // Save when the connection returns, when the tab is hidden, and when leaving.
  useEffect(() => {
    const save = () => void flush();
    const onHide = () => document.visibilityState === 'hidden' && save();
    window.addEventListener('online', save);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('online', save);
      document.removeEventListener('visibilitychange', onHide);
      save();
    };
  }, [flush]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (pending.current || saving.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  return (
    <div>
      {recoverable && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
          <span className="flex-1">
            An unsaved draft of this tab was found on this device ({new Date(recoverable.at).toLocaleString()}).
          </span>
          <button
            type="button"
            className="rounded-lg bg-amber-600 px-2.5 py-1 font-medium text-white"
            onClick={() => {
              editor?.commands.setContent(recoverable.content as object, true);
              setRecoverable(null);
            }}
          >
            Restore draft
          </button>
          <button
            type="button"
            className="rounded-lg px-2.5 py-1"
            onClick={() => {
              try {
                localStorage.removeItem(draftKey);
              } catch {}
              setRecoverable(null);
            }}
          >
            Discard
          </button>
        </div>
      )}
      {editable && editor && <Toolbar editor={editor} pageId={pageId} />}
      <div className="bk-prose">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}

function isDoc(v: unknown): boolean {
  return Boolean(v && typeof v === 'object' && (v as { type?: unknown }).type === 'doc');
}

function Toolbar({ editor, pageId }: { editor: Editor; pageId: string }) {
  const qc = useQueryClient();
  const btn = (label: string, icon: ReactNode, run: () => void, active = false, disabled = false) => (
    <button
      key={label}
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={run}
      className={cn(
        'inline-flex h-8 w-8 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-ink disabled:opacity-30',
        active && 'bg-accent-soft text-accent',
      )}
    >
      {icon}
    </button>
  );
  const c = () => editor.chain().focus();
  const sep = (k: string) => <span key={k} className="mx-1 h-5 w-px bg-line" />;

  return (
    <div className="sticky top-0 z-10 -mx-1 mb-3 flex flex-wrap items-center gap-0.5 rounded-xl border border-line bg-surface/95 p-1 backdrop-blur">
      {btn('Heading 1', <Heading1 className="h-4 w-4" />, () => c().toggleHeading({ level: 1 }).run(), editor.isActive('heading', { level: 1 }))}
      {btn('Heading 2', <Heading2 className="h-4 w-4" />, () => c().toggleHeading({ level: 2 }).run(), editor.isActive('heading', { level: 2 }))}
      {btn('Heading 3', <Heading3 className="h-4 w-4" />, () => c().toggleHeading({ level: 3 }).run(), editor.isActive('heading', { level: 3 }))}
      {sep('s1')}
      {btn('Bold', <Bold className="h-4 w-4" />, () => c().toggleBold().run(), editor.isActive('bold'))}
      {btn('Italic', <Italic className="h-4 w-4" />, () => c().toggleItalic().run(), editor.isActive('italic'))}
      {btn('Strikethrough', <Strikethrough className="h-4 w-4" />, () => c().toggleStrike().run(), editor.isActive('strike'))}
      {btn('Inline code', <Code className="h-4 w-4" />, () => c().toggleCode().run(), editor.isActive('code'))}
      {btn(
        'Link',
        <Link2 className="h-4 w-4" />,
        async () => {
          if (editor.isActive('link')) return void c().unsetLink().run();
          const url = await promptText({ title: 'Add link', label: 'Web address', placeholder: 'https://…', confirm: 'Add link' });
          const safe = url && safeUrl(url.includes('://') ? url : `https://${url}`);
          if (safe) editor.chain().focus().extendMarkRange('link').setLink({ href: safe }).run();
        },
        editor.isActive('link'),
      )}
      {sep('s2')}
      {btn('Bullet list', <List className="h-4 w-4" />, () => c().toggleBulletList().run(), editor.isActive('bulletList'))}
      {btn('Numbered list', <ListOrdered className="h-4 w-4" />, () => c().toggleOrderedList().run(), editor.isActive('orderedList'))}
      {btn('Checklist', <ListChecks className="h-4 w-4" />, () => c().toggleTaskList().run(), editor.isActive('taskList'))}
      {btn('Quote', <Quote className="h-4 w-4" />, () => c().toggleBlockquote().run(), editor.isActive('blockquote'))}
      {btn('Code block', <CodeSquare className="h-4 w-4" />, () => c().toggleCodeBlock().run(), editor.isActive('codeBlock'))}
      {btn('Divider', <Minus className="h-4 w-4" />, () => c().setHorizontalRule().run())}
      {sep('s2b')}
      {btn('Save the selected word as a keyword of this page', <KeyRound className="h-4 w-4 text-accent" />, async () => {
        const { from, to } = editor.state.selection;
        const word = editor.state.doc.textBetween(from, to, ' ').replace(/\s+/g, ' ').trim();
        if (!word) return toast('Select a word first, then tap 🔑.');
        if (word.length > 60) return toast('Select just a word or short term to save it as a keyword.', 'error');
        try {
          const block = editor.state.selection.$from.parent.textContent;
          await kn.addItemKeyword(pageId, word, 'manual', { context: findContext(block, word)?.context ?? block.slice(0, 300) });
          await qc.invalidateQueries({ queryKey: ['item-keywords', pageId] });
          toast(`Keyword “${word}” saved — see Keywords in the ⓘ panel.`);
        } catch (e) {
          toast(e instanceof Error ? e.message : String(e), 'error');
        }
      })}
      {sep('s3')}
      {btn('Undo', <Undo2 className="h-4 w-4" />, () => c().undo().run(), false, !editor.can().undo())}
      {btn('Redo', <Redo2 className="h-4 w-4" />, () => c().redo().run(), false, !editor.can().redo())}
    </div>
  );
}
