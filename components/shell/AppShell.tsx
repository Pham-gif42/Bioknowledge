'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DatabaseZap } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { DialogHost, ToastHost } from '../DialogHost';
import { ArticleWindowHost } from '../library/ArticleWindow';
import { EmptyState, Loading } from '../ui';
import * as api from '@/lib/api';
import { useSettings } from '@/lib/hooks';
import { setSaveState } from '@/lib/store';
import { errorMessage } from '@/lib/utils';

const COLLAPSE_KEY = 'bk-sidebar-collapsed';

export function AppShell({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSE_KEY) === '1');
    } catch {}
  }, []);
  const toggleCollapsed = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1');
      } catch {}
      return !c;
    });

  // First visit: create settings and the four starter collections (server-side, idempotent).
  const boot = useQuery({ queryKey: ['bootstrap'], queryFn: api.bootstrap, staleTime: Infinity, retry: 1 });
  useEffect(() => {
    if (boot.isSuccess) qc.invalidateQueries({ queryKey: ['collections'] });
  }, [boot.isSuccess, qc]);

  // Online / offline indicator.
  useEffect(() => {
    const off = () => setSaveState('offline');
    const on = () => setSaveState('saved');
    window.addEventListener('offline', off);
    window.addEventListener('online', on);
    if (!navigator.onLine) off();
    return () => {
      window.removeEventListener('offline', off);
      window.removeEventListener('online', on);
    };
  }, []);

  return (
    <div className="flex h-dvh overflow-hidden bg-bg text-ink">
      <ThemeSync />
      <Sidebar collapsed={collapsed} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onToggleCollapsed={toggleCollapsed} collapsed={collapsed} />
        <main className="min-h-0 flex-1 overflow-y-auto">
          {boot.isPending ? (
            <Loading label="Opening your workspace…" />
          ) : boot.isError ? (
            <div className="mx-auto max-w-xl p-6">
              <EmptyState icon={<DatabaseZap />} title="The database isn’t ready yet">
                <p>
                  BioKnowledge could not reach its tables. If this is a new Supabase project, run{' '}
                  <code>supabase/migrations/0001_phase1_foundation.sql</code> in the Supabase SQL Editor, then reload.
                </p>
                <p className="mt-2 text-xs">Details: {errorMessage(boot.error)}</p>
              </EmptyState>
            </div>
          ) : (
            children
          )}
        </main>
      </div>
      <ArticleWindowHost />
      <DialogHost />
      <ToastHost />
    </div>
  );
}

/** Keeps the <html class="dark"> in step with the saved theme. */
function ThemeSync() {
  const { data } = useSettings();
  const theme = data?.theme ?? 'system';
  useEffect(() => {
    try {
      localStorage.setItem('bk-theme', theme);
    } catch {}
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () =>
      document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && mq.matches));
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
  return null;
}
