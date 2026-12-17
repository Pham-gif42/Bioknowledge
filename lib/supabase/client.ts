'use client';

import { createBrowserClient } from '@supabase/ssr';
import { SUPABASE_KEY, SUPABASE_URL } from '../env';

type Client = ReturnType<typeof createBrowserClient>;
let client: Client | null = null;

/** The browser Supabase client. All reads and writes go through row-level security. */
export function sb(): Client {
  if (!client) client = createBrowserClient(SUPABASE_URL, SUPABASE_KEY);
  return client;
}
