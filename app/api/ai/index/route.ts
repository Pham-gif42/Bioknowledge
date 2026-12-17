import { NextResponse, type NextRequest } from 'next/server';
import { ensureIndexed, resolveContext, type AiContext } from '@/lib/ai/server';
import { aiRoute, errorResponse } from '@/lib/ai/route-helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Index a batch of items for semantic search. The client calls this
 * repeatedly while `pending` > 0. Restricted items are never sent.
 */
export async function POST(req: NextRequest) {
  const r = await aiRoute();
  if ('error' in r) return r.error;
  try {
    const body = (await req.json().catch(() => ({}))) as { context?: AiContext; batch?: number };
    const ctx: AiContext = { ...(body.context ?? { all: true }), allowRestricted: false };
    const { ids, restrictedSkipped } = await resolveContext(r.sb, ctx);
    const result = await ensureIndexed(r.sb, ids, Math.min(Math.max(body.batch ?? 12, 1), 25));
    return NextResponse.json({ ...result, total: ids.length, restrictedSkipped });
  } catch (e) {
    return errorResponse(e);
  }
}
