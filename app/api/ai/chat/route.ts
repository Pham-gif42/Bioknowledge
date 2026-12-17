import { type NextRequest } from 'next/server';
import {
  CHAT_MODEL,
  INTEGRITY_RULES,
  ensureIndexed,
  logUsage,
  resolveContext,
  respondStream,
  retrieve,
  sourcesBlock,
  type AiContext,
  type Source,
} from '@/lib/ai/server';
import { aiRoute, errorResponse } from '@/lib/ai/route-helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Mode = 'knowledge' | 'web' | 'combined';

const MODE_NOTE: Record<Mode, string> = {
  knowledge: 'Mode: My Knowledge. Use ONLY the selected sources from the user’s library. If they do not answer the question, say so.',
  web: 'Mode: Web Research. Use the web search tool to find current, reputable information (prefer peer-reviewed and primary sources). Cite web pages by name in the text; the links are attached automatically. Do not claim anything about the user’s library.',
  combined:
    'Mode: Combined Research. First use the selected library sources (cite as [S1]…), then use web search to complement them. Keep the two clearly apart, e.g. sections “From your library” and “From the web”.',
};

/**
 * Chat with streaming. Response is newline-delimited JSON events:
 *   {"t":"meta", conversationId, sources, restrictedSkipped, pending}
 *   {"t":"delta","v":"text"} …
 *   {"t":"done", messageId, web}
 *   {"t":"error", message}
 */
export async function POST(req: NextRequest) {
  const r = await aiRoute();
  if ('error' in r) return r.error;
  const { sb } = r;

  let body: { conversationId?: string; message?: string; mode?: Mode; context?: AiContext };
  try {
    body = await req.json();
  } catch {
    return errorResponse(new Error('Invalid request'));
  }
  const message = (body.message ?? '').trim().slice(0, 8000);
  const mode: Mode = body.mode === 'web' || body.mode === 'combined' ? body.mode : 'knowledge';
  const context: AiContext = body.context ?? {};
  if (!message) return errorResponse(new Error('Please type a question.'));
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (body.conversationId && !UUID.test(body.conversationId)) return errorResponse(new Error('Invalid conversation'));
  context.itemIds = (context.itemIds ?? []).filter((x) => UUID.test(String(x))).slice(0, 2000);
  context.collectionIds = (context.collectionIds ?? []).filter((x) => UUID.test(String(x))).slice(0, 200);

  try {
    // Conversation (create on first message).
    let conversationId = body.conversationId ?? null;
    if (conversationId) {
      await sb.from('ai_conversations').update({ mode, context }).eq('id', conversationId);
    } else {
      conversationId = crypto.randomUUID();
      const title = message.replace(/\s+/g, ' ').slice(0, 80);
      const a = await sb.from('knowledge_items').insert({ id: conversationId, item_type: 'ai_conversation', title });
      if (a.error) throw new Error(a.error.message);
      const b = await sb.from('ai_conversations').insert({ id: conversationId, mode, context });
      if (b.error) throw new Error(b.error.message);
    }
    const { data: history } = await sb
      .from('ai_messages')
      .select('role, content')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .limit(10);
    await sb.from('ai_messages').insert({ conversation_id: conversationId, role: 'user', content: message });

    // Context → passages.
    let sources: Source[] = [];
    let restrictedSkipped = 0;
    let pending = 0;
    let contextSize = 0;
    if (mode !== 'web') {
      const resolved = await resolveContext(sb, context);
      restrictedSkipped = resolved.restrictedSkipped;
      contextSize = resolved.ids.length;
      if (resolved.ids.length) {
        const idx = await ensureIndexed(sb, resolved.ids, 20);
        pending = idx.pending;
        sources = await retrieve(sb, message, resolved.ids, 12);
      }
    }

    const encoder = new TextEncoder();
    const convId = conversationId;
    const stream = new ReadableStream({
      async start(controller) {
        const send = (o: unknown) => controller.enqueue(encoder.encode(`${JSON.stringify(o)}\n`));
        const publicSources = sources.map((s) => ({ n: s.n, itemId: s.itemId, type: s.type, title: s.title, page: s.page, excerpt: s.excerpt.slice(0, 400) }));
        send({ t: 'meta', conversationId: convId, sources: publicSources, restrictedSkipped, pending });

        try {
          let text: string;
          let web: { url: string; title: string }[] = [];
          if (mode === 'knowledge' && contextSize === 0) {
            text =
              'I can only answer from information you choose. Select a page, collection, articles or “Entire library” above, then ask again — or switch to **Web Research**.';
            send({ t: 'delta', v: text });
          } else {
            const material =
              mode === 'web'
                ? ''
                : sources.length
                  ? `Selected information from the user's library:\n\n${sourcesBlock(sources)}\n\n`
                  : 'No passages in the selected information matched this question.\n\n';
            const input = [
              ...(history ?? []).reverse().map((h) => ({ role: h.role as 'user' | 'assistant', content: String(h.content).slice(0, 6000) })),
              { role: 'user' as const, content: `${material}Question: ${message}` },
            ];
            const res = await respondStream(
              {
                instructions: `You are the research assistant inside BioKnowledge, a scientist's personal knowledge workspace.\n${MODE_NOTE[mode]}\n${INTEGRITY_RULES}`,
                input,
                web: mode !== 'knowledge',
              },
              (d) => send({ t: 'delta', v: d }),
            );
            text = res.text;
            web = res.web;
            await logUsage(sb, 'chat', CHAT_MODEL, res.usage);
          }
          const citations = [...publicSources.map((s) => ({ kind: 'item', ...s })), ...web.map((w) => ({ kind: 'web', ...w }))];
          const { data: saved } = await sb.from('ai_messages').insert({ conversation_id: convId, role: 'assistant', content: text, citations }).select('id').single();
          await sb.from('ai_conversations').update({ mode }).eq('id', convId);
          send({ t: 'done', messageId: saved?.id ?? null, web });
        } catch (e) {
          send({ t: 'error', message: e instanceof Error ? e.message : 'The AI request failed.' });
        } finally {
          controller.close();
        }
      },
    });
    return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' } });
  } catch (e) {
    return errorResponse(e);
  }
}
