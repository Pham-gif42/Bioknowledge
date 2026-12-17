import { NextResponse } from 'next/server';
import { serverSupabase } from '@/lib/supabase/server';
import { aiConfigured, CHAT_MODEL, EMBED_MODEL, INDEXABLE } from '@/lib/ai/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Is AI configured, which models, how much has been used this month, how much is indexed. */
export async function GET() {
  const sb = await serverSupabase();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const [{ data: usage }, { count: indexed }, { count: total }] = await Promise.all([
    sb.from('ai_usage').select('kind, model, input_tokens, output_tokens').gte('created_at', monthStart.toISOString()),
    sb.from('ai_index').select('item_id', { count: 'exact', head: true }),
    sb.from('knowledge_items').select('id', { count: 'exact', head: true }).is('deleted_at', null).in('item_type', [...INDEXABLE]),
  ]);
  const byModel: Record<string, { input: number; output: number; requests: number }> = {};
  for (const u of usage ?? []) {
    const m = (byModel[u.model as string] ??= { input: 0, output: 0, requests: 0 });
    m.input += (u.input_tokens as number) ?? 0;
    m.output += (u.output_tokens as number) ?? 0;
    m.requests += 1;
  }
  return NextResponse.json({
    configured: aiConfigured(),
    chatModel: CHAT_MODEL,
    embedModel: EMBED_MODEL,
    usage: byModel,
    indexed: indexed ?? 0,
    total: total ?? 0,
  });
}
