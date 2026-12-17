import { NextResponse } from 'next/server';
import { serverSupabase } from '../supabase/server';
import { AiError, aiConfigured } from './server';

/** Signed-in Supabase client for an AI route, or an error response. */
export async function aiRoute() {
  const sb = await serverSupabase();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: 'Please sign in again.' }, { status: 401 }) } as const;
  if (!aiConfigured())
    return {
      error: NextResponse.json(
        { error: 'AI is not set up yet. Add OPENAI_API_KEY in Vercel → Settings → Environment Variables, then redeploy.', code: 'not_configured' },
        { status: 503 },
      ),
    } as const;
  return { sb, user } as const;
}

export function errorResponse(e: unknown) {
  const status = e instanceof AiError ? e.status : 500;
  const message = e instanceof Error ? e.message : 'Something went wrong';
  return NextResponse.json({ error: message }, { status: status >= 400 && status < 600 ? status : 500 });
}
