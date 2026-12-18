'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Archive,
  Bot,
  ChevronRight,
  Database,
  FileText,
  Home,
  Inbox,
  KeyRound,
  NotebookPen,
  Plus,
  Settings,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import { useCollections, useTabs } from '@/lib/hooks';
import { openCapture, openCollectionEditor, setNavOpen, useNavOpen } from '@/lib/store';
import { MODULES } from '@/lib/constants';
import { cn } from '@/lib/utils';
import { PhaseBadge } from '../ui';
import type { Collection } from '@/lib/types';

export function Sidebar({ collapsed }: { collapsed: boolean }) {
  const open = useNavOpen();
  const pathname = usePathname();

  // Close the mobile drawer whenever the route changes.
  useEffect(() => setNavOpen(false), [pathname]);

  return (
    <>
      {/* Mobile / iPad-portrait drawer backdrop */}
      {open && <div className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setNavOpen(false)} />}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-line bg-surface transition-transform lg:static lg:z-auto lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
          collapsed ? 'lg:w-16' : 'lg:w-64',
        )}
        aria-label="Main navigation"
      >
        <SidebarBody collapsed={collapsed} />
      </aside>
    </>
  );
}

function SidebarBody({ collapsed }: { collapsed: boolean }) {
  const pathname = usePathname();
  const { data: collections = [] } = useCollections();
  const live = collections.filter((c) => !c.archived_at);
  // On small screens the drawer is always full width, so "collapsed" only applies on desktop.
  const mini = collapsed;

  const item = (href: string, icon: ReactNode, label: string, phase?: number) => {
    const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
    return (
      <Link
        key={href}
        href={href}
        title={label}
        className={cn(
          'flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors',
          active ? 'bg-accent-soft font-medium text-accent' : 'text-ink hover:bg-surface-2',
          mini && 'lg:justify-center lg:px-0',
        )}
      >
        <span className="flex h-4 w-4 shrink-0 items-center justify-center">{icon}</span>
        <span className={cn('flex-1 truncate', mini && 'lg:hidden')}>{label}</span>
        {phase && <PhaseBadge phase={phase} className={cn(mini && 'lg:hidden')} />}
      </Link>
    );
  };

  const heading = (label: string) => (
    <div className={cn('px-2.5 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted', mini && 'lg:hidden')}>
      {label}
    </div>
  );

  return (
    <div className="flex h-full flex-col">
      <div className={cn('flex h-14 items-center gap-2 border-b border-line px-4', mini && 'lg:justify-center lg:px-0')}>
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-sm font-bold text-on-accent">B</span>
        <span className={cn('flex-1 font-serif text-lg', mini && 'lg:hidden')}>BioKnowledge</span>
        <button className="rounded-lg p-1.5 text-muted hover:bg-surface-2 lg:hidden" onClick={() => setNavOpen(false)} aria-label="Close menu">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-3 pb-0">
        <button
          type="button"
          onClick={() => openCapture()}
          className={cn(
            'flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-accent text-sm font-medium text-on-accent hover:opacity-90',
          )}
          title="Quick capture"
        >
          <Plus className="h-4 w-4" />
          <span className={cn(mini && 'lg:hidden')}>Quick capture</span>
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-4">
        {heading('Workspace')}
        {item('/', <Home className="h-4 w-4" />, 'Home')}
        {item('/inbox', <Inbox className="h-4 w-4" />, MODULES.inbox.label, MODULES.inbox.phase)}
        {item('/library', <FileText className="h-4 w-4" />, MODULES.articles.label, MODULES.articles.phase)}
        {item('/journal', <NotebookPen className="h-4 w-4" />, MODULES.journal.label, MODULES.journal.phase)}
        {item('/maps', <Share2 className="h-4 w-4" />, MODULES.map.label, MODULES.map.phase)}
        {item('/highlights', <Sparkles className="h-4 w-4" />, 'Knowledge Highlights')}
        {item('/keywords', <KeyRound className="h-4 w-4" />, 'Keywords')}
        {item('/ai', <Bot className="h-4 w-4" />, MODULES.ai.label, MODULES.ai.phase)}

        {heading('My Collections')}
        {live.map((c) => (
          <CollectionNavItem key={c.id} c={c} mini={mini} active={pathname === `/collections/${c.id}`} />
        ))}
        <button
          type="button"
          onClick={() => openCollectionEditor()}
          title="Add collection"
          className={cn(
            'mt-0.5 flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm text-muted hover:bg-surface-2 hover:text-ink',
            mini && 'lg:justify-center lg:px-0',
          )}
        >
          <Plus className="h-4 w-4" />
          <span className={cn(mini && 'lg:hidden')}>Add collection</span>
        </button>

        {heading('System')}
        {item('/settings', <Settings className="h-4 w-4" />, 'Settings')}
        {item('/trash', <Archive className="h-4 w-4" />, 'Archive & Trash')}
        {item('/backup', <Database className="h-4 w-4" />, 'Data & Backup')}
      </nav>
      <div className={cn('border-t border-line px-4 py-2.5 text-[11px] text-muted', mini && 'lg:hidden')}>
        <Sparkles className="mr-1 inline h-3 w-3" /> Keywords &amp; maps update
      </div>
    </div>
  );
}

function CollectionNavItem({ c, mini, active }: { c: Collection; mini: boolean; active: boolean }) {
  const [open, setOpen] = useState(false);
  const { data: tabs = [] } = useTabs(open ? c.id : '');
  const visible = tabs.filter((t) => !t.is_hidden);
  return (
    <div>
      <div
        className={cn(
          'group flex h-9 items-center rounded-lg text-sm transition-colors',
          active ? 'bg-accent-soft font-medium text-accent' : 'text-ink hover:bg-surface-2',
        )}
      >
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className={cn('flex h-9 w-6 shrink-0 items-center justify-center text-muted', mini && 'lg:hidden')}
          aria-label={open ? `Collapse ${c.name}` : `Expand ${c.name}`}
          aria-expanded={open}
        >
          <ChevronRight className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-90')} />
        </button>
        <Link
          href={`/collections/${c.id}`}
          title={c.name}
          className={cn('flex min-w-0 flex-1 items-center gap-2 pr-2', mini && 'lg:justify-center lg:pr-0')}
        >
          <span className="relative shrink-0 text-base leading-none">
            {c.icon}
            <span className="absolute -bottom-0.5 -right-0.5 h-1.5 w-1.5 rounded-full" style={{ background: c.color }} />
          </span>
          <span className={cn('truncate', mini && 'lg:hidden')}>{c.name}</span>
        </Link>
      </div>
      {open && !mini && (
        <div className="mb-1 ml-6 border-l border-line pl-2">
          {visible.map((t) => (
            <Link
              key={t.id}
              href={`/collections/${c.id}?tab=${t.id}`}
              className="block truncate rounded-md px-2 py-1.5 text-[13px] text-muted hover:bg-surface-2 hover:text-ink"
            >
              {t.name}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
