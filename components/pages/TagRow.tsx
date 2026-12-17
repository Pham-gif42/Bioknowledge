'use client';

import { useState } from 'react';
import { Hash, Plus, X } from 'lucide-react';
import { useAction, useAllTags, useItemTags } from '@/lib/hooks';
import * as api from '@/lib/api';

export function TagRow({ itemId, readOnly }: { itemId: string; readOnly?: boolean }) {
  const act = useAction();
  const { data: tags = [] } = useItemTags(itemId);
  const { data: all = [] } = useAllTags();
  const [adding, setAdding] = useState(false);
  const [value, setValue] = useState('');
  const listId = `tags-${itemId}`;

  async function add() {
    const v = value.trim();
    setValue('');
    setAdding(false);
    if (v) await act(() => api.addTagToItem(itemId, v));
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {tags.map((t) => (
        <span key={t.id} className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-0.5 text-xs text-accent">
          <Hash className="h-3 w-3" />
          {t.name}
          {!readOnly && (
            <button
              type="button"
              aria-label={`Remove tag ${t.name}`}
              className="-mr-1 rounded-full p-0.5 hover:bg-accent/15"
              onClick={() => act(() => api.removeTagFromItem(itemId, t.id))}
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </span>
      ))}
      {!readOnly &&
        (adding ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <input
              autoFocus
              list={listId}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onBlur={add}
              onKeyDown={(e) => e.key === 'Escape' && (setValue(''), setAdding(false))}
              placeholder="Tag name"
              aria-label="New tag"
              className="h-7 w-36 rounded-full border border-line bg-surface px-3 text-xs focus:border-accent focus:outline-none"
            />
            <datalist id={listId}>
              {all
                .filter((t) => !tags.some((x) => x.id === t.id))
                .map((t) => (
                  <option key={t.id} value={t.name} />
                ))}
            </datalist>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex items-center gap-1 rounded-full border border-dashed border-line px-2.5 py-0.5 text-xs text-muted hover:border-accent hover:text-accent"
          >
            <Plus className="h-3 w-3" /> Tag
          </button>
        ))}
    </div>
  );
}
