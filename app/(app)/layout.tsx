import type { ReactNode } from 'react';
import { AppShell } from '@/components/shell/AppShell';
import { SetupNotice } from '@/components/SetupNotice';
import { isConfigured } from '@/lib/env';

export const dynamic = 'force-dynamic';

export default function AppLayout({ children }: { children: ReactNode }) {
  if (!isConfigured) return <SetupNotice />;
  return <AppShell>{children}</AppShell>;
}
