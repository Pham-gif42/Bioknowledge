'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { FileDown, MessageSquarePlus, Pencil, Trash2, X } from 'lucide-react';
import { Button, IconButton, Loading, Menu } from '../ui';
import { AiChat, exportConversation } from './AiChat';
import { useAction, useConversations } from '@/lib/hooks';
import * as api from '@/lib/api';
import * as maps from '@/lib/maps';
import * as aiClient from '@/lib/ai/client';
import { closeDialog, confirmAction, promptText } from '@/lib/store';
import { cn, timeAgo } from '@/lib/utils';
import type { ContextSel } from '@/lib/ai/client';

/** The Ask AI workspace: conversation history on the left, chat on the right. */
export function AiView({ conversationId, itemIds, collectionId }: { conversationId?: string; itemIds?: string[]; collectionId?: string }) {
  const router = useRouter();
  const act = useAction();
  const { data: list = [], isPending } = useConversations();
  const [active, setActive] = useState<string | null>(conversationId ?? null);
  const [chatKey, setChatKey] = useState(0);
  const [preset, setPreset] = useState<ContextSel | undefined>(undefined);
  const [showList, setShowList] = useState(false);

  // Opening /ai?items=… starts a new conversation about those items.
  useEffect(() => {
    if (!itemIds?.length) return;
    maps.itemsByIds(itemIds).then((items) => {
      setPreset({ ...aiClient.emptyContext(), items: items.map((i) => ({ id: i.id, title: i.title, type: i.item_type })) });
      setChatKey((k) => k + 1);
    });
  }, [itemIds]);

  // Opening /ai?collection=… starts a new conversation about that collection.
  useEffect(() => {
    if (!collectionId) return;
    api.getCollection(collectionId).then((c) => {
      if (!c) return;
      setPreset({ ...aiClient.emptyContext(), collections: [{ id: c.id, name: c.name }] });
      setChatKey((k) => k + 1);
    });
  }, [collectionId]);

  const open = (id: string | null) => {
    setActive(id);
    setPreset(undefined);
    setChatKey((k) => k + 1);
    setShowList(false);
    router.replace(id ? `/ai?c=${id}` : '/ai');
  };

  return (
    <div className="flex h-[calc(100dvh-3.5rem)]">
      <aside className={cn('w-72 shrink-0 flex-col border-r border-line bg-surface', showList ? 'fixed inset-y-0 left-0 z-30 flex shadow-xl' : 'hidden md:flex')}>
        <div className="flex items-center gap-2 border-b border-line p-3">
          <Button variant="primary" className="flex-1" onClick={() => open(null)}>
            <MessageSquarePlus className="h-4 w-4" /> New conversation
          </Button>
          {showList && (
            <IconButton label="Close" onClick={() => setShowList(false)}>
              <X className="h-4 w-4" />
            </IconButton>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {isPending ? (
            <Loading />
          ) : list.length === 0 ? (
            <p className="p-2 text-sm text-muted">Conversations are saved here automatically.</p>
          ) : (
            list.map((c) => (
              <div key={c.id} className={cn('group flex items-center rounded-lg', active === c.id ? 'bg-accent-soft' : 'hover:bg-surface-2')}>
                <button type="button" onClick={() => open(c.id)} className="min-w-0 flex-1 px-2.5 py-2 text-left">
                  <span className={cn('block truncate text-sm', active === c.id ? 'font-medium text-accent' : 'text-ink')}>{c.title}</span>
                  <span className="block text-[11px] text-muted">
                    {{ knowledge: 'My Knowledge', web: 'Web', combined: 'Combined' }[c.mode]} · {timeAgo(c.updated_at)}
                  </span>
                </button>
                <Menu
                  label={`Options for ${c.title}`}
                  items={[
                    {
                      label: 'Rename',
                      icon: <Pencil className="h-4 w-4" />,
                      onClick: async () => {
                        const t = await promptText({ title: 'Rename conversation', initial: c.title });
                        if (t) act(() => api.updateItem(c.id, { title: t }));
                      },
                    },
                    { label: 'Export as Markdown', icon: <FileDown className="h-4 w-4" />, onClick: () => exportConversation(c.id, c.title) },
                    'sep',
                    {
                      label: 'Delete',
                      icon: <Trash2 className="h-4 w-4" />,
                      danger: true,
                      onClick: async () => {
                        if (await confirmAction({ title: 'Move this conversation to the trash?', message: 'Pages you saved from it are kept.', confirm: 'Move to trash', danger: true }))
                          if (await act(() => api.trashItem(c.id), 'Moved to trash') && active === c.id) open(null);
                      },
                    },
                  ]}
                />
              </div>
            ))
          )}
        </div>
      </aside>
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2 border-b border-line px-3 py-2 md:hidden">
          <Button size="sm" variant="ghost" onClick={() => setShowList(true)}>
            History
          </Button>
          <span className="flex-1 truncate text-sm font-medium">{list.find((c) => c.id === active)?.title ?? 'New conversation'}</span>
        </div>
        <div className="min-h-0 flex-1">
          <AiChat
            key={`${active ?? 'new'}-${chatKey}`}
            conversationId={active}
            initialContext={preset}
            onConversation={(id) => {
              setActive(id);
              router.replace(`/ai?c=${id}`);
            }}
          />
        </div>
      </section>
    </div>
  );
}

/** Slide-over AI panel opened from any page, article, file, entry or meeting. */
export function AskAiPanel({ items, question }: { items: ContextSel['items']; question?: string }) {
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/20" onMouseDown={closeDialog}>
      <div className="flex h-full w-full max-w-lg flex-col border-l border-line bg-bg shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-line bg-surface px-3 py-2.5">
          <span className="flex-1 truncate text-sm font-medium text-ink">Ask AI about {items.length === 1 ? `“${items[0].title}”` : `${items.length} items`}</span>
          <IconButton label="Close" onClick={closeDialog}>
            <X className="h-4 w-4" />
          </IconButton>
        </div>
        <div className="min-h-0 flex-1">
          <AiChat compact initialContext={{ ...aiClient.emptyContext(), items }} initialQuestion={question} />
        </div>
        <p className="border-t border-line px-3 py-1.5 text-[11px] text-muted">Saved automatically under Ask AI → conversation history.</p>
      </div>
    </div>
  );
}
