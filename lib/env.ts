// NEXT_PUBLIC_ values are inlined at build time, so they must be read literally.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const isConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);
