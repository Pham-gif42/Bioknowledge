'use client';

import { useState } from 'react';
import { Download, ShieldCheck } from 'lucide-react';
import { Button, PhaseBadge } from './ui';
import * as api from '@/lib/api';
import { toast } from '@/lib/store';
import { downloadJson, errorMessage } from '@/lib/utils';

export function BackupView() {
  const [busy, setBusy] = useState(false);

  async function exportAll() {
    setBusy(true);
    try {
      const data = await api.exportEverything();
      const stamp = new Date().toISOString().slice(0, 10);
      downloadJson(`bioknowledge-backup-${stamp}.json`, data);
      const counts = Object.entries(data.tables)
        .map(([t, rows]) => `${rows.length} ${t}`)
        .slice(0, 3)
        .join(', ');
      toast(`Backup downloaded (${counts}…)`);
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
      <h1 className="font-serif text-3xl text-ink">Data & Backup</h1>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
          <div className="text-sm text-muted">
            <p>
              Everything you write is saved to your private Supabase database as you type, and protected by row-level security —
              only your account can read it. If the connection drops, unsaved text is kept on this device and offered back to you.
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-serif text-lg text-ink">Export everything</h2>
        <p className="mt-1 text-sm text-muted">
          Downloads one JSON file with all your collections, tabs, folders, pages, content, tags and settings. Keep a copy
          somewhere safe from time to time.
        </p>
        <Button className="mt-4" variant="primary" onClick={exportAll} disabled={busy}>
          <Download className="h-4 w-4" /> {busy ? 'Preparing…' : 'Download backup'}
        </Button>
      </section>

      <section className="rounded-2xl border border-dashed border-line p-5 text-sm text-muted">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-lg text-ink">Restore, import & page export</h2>
          <PhaseBadge phase={6} />
        </div>
        <p className="mt-1">
          Restoring from a backup file, backups that include uploaded files, and exporting pages to PDF and Markdown arrive in
          Phase 6. Supabase also keeps its own daily database backups on paid plans.
        </p>
      </section>
    </div>
  );
}
