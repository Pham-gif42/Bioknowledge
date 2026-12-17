'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Check, CloudOff, Loader2, Menu as MenuIcon, PanelLeftClose, PanelLeftOpen, Plus, Search, TriangleAlert } from 'lucide-react';
import { openQuickNote, setNavOpen, useSaveState } from '@/lib/store';
import { cn } from '@/lib/utils';

export function Topbar({ onToggleCollapsed, collapsed }: { onToggleCollapsed: () => void; collapsed: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState('');

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface/80 px-3 backdrop-blur sm:px-4">
      <button
        type="button"
        className="rounded-lg p-2 text-muted hover:bg-surface-2 lg:hidden"
        onClick={() => setNavOpen(true)}
        aria-label="Open menu"
      >
        <MenuIcon className="h-5 w-5" />
      </button>
      <button
        type="button"
        className="hidden rounded-lg p-2 text-muted hover:bg-surface-2 lg:inline-flex"
        onClick={onToggleCollapsed}
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      >
        {collapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
      </button>

      <form
        role="search"
        className="relative min-w-0 flex-1 sm:max-w-md"
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim()) router.push(`/search?q=${encodeURIComponent(q.trim())}`);
        }}
      >
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search everything…"
          aria-label="Search everything"
          className="h-9 w-full rounded-lg border border-line bg-bg pl-9 pr-3 text-sm placeholder:text-muted focus:border-accent focus:outline-none"
        />
      </form>

      <div className="ml-auto flex items-center gap-2">
        <SavePill />
        <button
          type="button"
          onClick={() => openQuickNote()}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-sm font-medium text-on-accent hover:opacity-90"
        >
          <Plus className="h-4 w-4" />
          <span className="hidden sm:inline">Capture</span>
        </button>
      </div>
    </header>
  );
}

function SavePill() {
  const s = useSaveState();
  const map = {
    saved: { icon: <Check className="h-3.5 w-3.5" />, text: 'Saved', cls: 'text-muted' },
    saving: { icon: <Loader2 className="h-3.5 w-3.5 animate-spin" />, text: 'Saving…', cls: 'text-muted' },
    unsaved: { icon: <Loader2 className="h-3.5 w-3.5" />, text: 'Unsaved changes', cls: 'text-muted' },
    error: { icon: <TriangleAlert className="h-3.5 w-3.5" />, text: 'Not saved — retrying', cls: 'text-danger' },
    offline: { icon: <CloudOff className="h-3.5 w-3.5" />, text: 'Offline — kept on this device', cls: 'text-danger' },
  }[s];
  return (
    <span className={cn('hidden items-center gap-1 text-xs sm:inline-flex', map.cls)} role="status" aria-live="polite">
      {map.icon}
      {map.text}
    </span>
  );
}
