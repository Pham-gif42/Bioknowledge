import { NextResponse, type NextRequest } from 'next/server';
import type { serverSupabase } from '@/lib/supabase/server';
import {
  AiError,
  CHAT_MODEL,
  INTEGRITY_RULES,
  embed,
  ensureIndexed,
  itemText,
  logUsage,
  resolveContext,
  respond,
  respondJson,
} from '@/lib/ai/server';
import { aiRoute, errorResponse } from '@/lib/ai/route-helpers';

type SupabaseClient = Awaited<ReturnType<typeof serverSupabase>>;

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Body =
  | { task: 'capture'; captureId: string; allowRestricted?: boolean }
  | { task: 'meeting'; meetingId: string; allowRestricted?: boolean }
  | { task: 'period'; from: string; to: string; allowRestricted?: boolean }
  | { task: 'article_summary'; articleId: string; allowRestricted?: boolean }
  | { task: 'suggest_links'; itemId: string; allowRestricted?: boolean };

const str = { type: 'string' } as const;
const strArr = { type: 'array', items: str } as const;
const obj = (props: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, properties: props, required: Object.keys(props) });

/** Refuse restricted items unless the user explicitly allowed it for this request. */
async function guard(sb: SupabaseClient, id: string, allow?: boolean) {
  const { data } = await sb.from('knowledge_items').select('sensitivity, deleted_at').eq('id', id).maybeSingle();
  if (!data) throw new AiError('Item not found.', 404);
  if (data.sensitivity === 'restricted' && !allow) {
    throw Object.assign(new AiError('This item is marked Restricted. Confirm that you want to send it to the AI service.', 403), { code: 'restricted' });
  }
}

/** Items most similar to a text, among the user's permitted items. */
async function similarItems(sb: SupabaseClient, text: string, excludeId: string, count = 8) {
  const { ids } = await resolveContext(sb, { all: true, allowRestricted: false });
  const pool = ids.filter((i) => i !== excludeId);
  if (!pool.length) return [];
  await ensureIndexed(sb, pool, 15);
  const { vectors } = await embed([text.slice(0, 6000)]);
  const { data } = await sb.rpc('match_chunks', { p_embedding: JSON.stringify(vectors[0]), p_item_ids: pool, p_count: 30 });
  const best = new Map<string, number>();
  for (const r of (data ?? []) as { item_id: string; similarity: number }[]) if (!best.has(r.item_id)) best.set(r.item_id, r.similarity);
  const top = [...best.entries()].sort((a, b) => b[1] - a[1]).slice(0, count);
  if (!top.length) return [];
  const { data: items } = await sb.from('knowledge_items').select('id, item_type, title').in('id', top.map(([id]) => id));
  return top
    .map(([id, sim]) => ({ ...(items ?? []).find((i) => i.id === id), similarity: sim }))
    .filter((i): i is { id: string; item_type: string; title: string; similarity: number } => Boolean(i.id));
}

export async function POST(req: NextRequest) {
  const r = await aiRoute();
  if ('error' in r) return r.error;
  const { sb } = r;
  let body: Body;
  try {
    body = await req.json();
  } catch {
    return errorResponse(new Error('Invalid request'));
  }

  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  const idOk = (v: unknown) => typeof v === 'string' && UUID.test(v);
  const b = body as Record<string, unknown>;
  for (const k of ['captureId', 'meetingId', 'articleId', 'itemId']) if (k in b && !idOk(b[k])) return errorResponse(new AiError('Invalid id', 400));
  if (body.task === 'period' && (!DAY.test(String(body.from)) || !DAY.test(String(body.to)))) return errorResponse(new AiError('Invalid dates', 400));

  try {
    switch (body.task) {
      // -------------------------------------------------------------
      case 'capture': {
        await guard(sb, body.captureId, body.allowRestricted);
        const t = await itemText(sb, body.captureId);
        if (!t) throw new AiError('Capture not found.', 404);
        const [{ data: collections }, { data: tags }] = await Promise.all([
          sb.from('collections').select('id, name, description').is('deleted_at', null).is('archived_at', null),
          sb.from('tags').select('name').limit(200),
        ]);
        let related: { id: string; item_type: string; title: string; similarity: number }[] = [];
        try {
          related = await similarItems(sb, t.segments.map((s) => s.text).join('\n'), body.captureId, 8);
        } catch {
          related = [];
        }
        const schema = obj({
          title: str,
          summary: str,
          key_information: strArr,
          scientific_findings: strArr,
          learning_points: strArr,
          decisions_and_actions: strArr,
          suggested_tags: strArr,
          suggested_collection_ids: strArr,
          related_item_ids: strArr,
        });
        const { data, usage } = await respondJson<Record<string, unknown>>({
          instructions: `You help organise captured information in a scientist's knowledge workspace. Suggest; never invent facts. Use only the captured text. If a section has nothing, return an empty list.
- suggested_collection_ids: choose only from the collection ids listed.
- related_item_ids: choose only from the candidate ids listed, and only if genuinely related.
- suggested_tags: short lowercase tags; prefer existing tags when they fit.
${INTEGRITY_RULES}`,
          input: [
            {
              role: 'user',
              content: `Collections:\n${(collections ?? []).map((c) => `- ${c.id}: ${c.name}${c.description ? ` — ${c.description}` : ''}`).join('\n')}\n\nExisting tags: ${(tags ?? []).map((x) => x.name).join(', ') || 'none'}\n\nCandidate related items:\n${related.map((x) => `- ${x.id}: [${x.item_type}] ${x.title}`).join('\n') || 'none'}\n\n<source id="capture" title="${t.title.replace(/"/g, "'")}">\n${t.segments.map((s) => s.text).join('\n').slice(0, 30000)}\n</source>`,
            },
          ],
          schema: { name: 'capture_suggestions', schema },
        });
        await logUsage(sb, 'capture', CHAT_MODEL, usage);
        const valid = new Set((collections ?? []).map((c) => c.id));
        const relatedIds = new Set(related.map((x) => x.id));
        const suggestions = {
          ...data,
          suggested_collection_ids: ((data.suggested_collection_ids as string[]) ?? []).filter((id) => valid.has(id)),
          related_item_ids: ((data.related_item_ids as string[]) ?? []).filter((id) => relatedIds.has(id)),
          generated_at: new Date().toISOString(),
          model: CHAT_MODEL,
        };
        // Stored separately from the original capture.
        await sb.from('captured_items').update({ ai_suggestions: suggestions }).eq('id', body.captureId);
        return NextResponse.json({ suggestions, related: related.filter((x) => suggestions.related_item_ids.includes(x.id)) });
      }

      // -------------------------------------------------------------
      case 'meeting': {
        await guard(sb, body.meetingId, body.allowRestricted);
        const { data: m } = await sb.from('v_meetings').select('title, meeting_date, participants, transcript, objective').eq('id', body.meetingId).maybeSingle();
        if (!m) throw new AiError('Meeting not found.', 404);
        if (!String(m.transcript ?? '').trim()) throw new AiError('Paste the transcript first.', 400);
        const schema = obj({
          objective: str,
          discussion: str,
          key_takeaways: strArr,
          decisions: strArr,
          open_questions: strArr,
          action_items: { type: 'array', items: obj({ description: str, owner: str, due_date: str }) },
          participants_mentioned: strArr,
        });
        const { data, usage } = await respondJson<Record<string, unknown>>({
          instructions: `Turn an authorised meeting transcript into structured notes.
STRICT: use only what is said in the transcript.
- decisions: only decisions explicitly agreed in the transcript; otherwise an empty list.
- action_items: owner and due_date ONLY if explicitly stated (due_date as YYYY-MM-DD if a full date is stated); otherwise empty strings. Never guess.
- participants_mentioned: only people who clearly took part.
- discussion: a faithful, neutral summary (a few short paragraphs).
${INTEGRITY_RULES}`,
          input: [{ role: 'user', content: `Meeting: ${m.title} (${m.meeting_date})\n<source id="transcript">\n${String(m.transcript).slice(0, 60000)}\n</source>` }],
          schema: { name: 'meeting_notes', schema },
        });
        await logUsage(sb, 'meeting', CHAT_MODEL, usage);
        return NextResponse.json({ notes: data });
      }

      // -------------------------------------------------------------
      case 'period': {
        const [{ data: entries }, { data: meetings }] = await Promise.all([
          sb.from('v_work_entries').select('id, title, entry_date, sensitivity, status, objective, progress, findings, decisions, challenges, open_questions, next_steps').is('deleted_at', null).gte('entry_date', body.from).lte('entry_date', body.to),
          sb.from('v_meetings').select('id, title, meeting_date, sensitivity, key_takeaways, decisions, open_questions').is('deleted_at', null).gte('meeting_date', body.from).lte('meeting_date', body.to),
        ]);
        const ok = (x: { sensitivity: string }) => body.allowRestricted || x.sensitivity !== 'restricted';
        const e = (entries ?? []).filter(ok);
        const mt = (meetings ?? []).filter(ok);
        const { data: actions } = await sb.from('action_items').select('description, due_date, status, responsible').in('status', ['open', 'in_progress']);
        if (!e.length && !mt.length) return NextResponse.json({ markdown: 'Nothing was recorded in this period.' });
        const material = [
          ...e.map((x) => `<source id="entry:${x.id}" title="${x.title.replace(/"/g, "'")}" date="${x.entry_date}">\nstatus: ${x.status}\nobjective: ${x.objective}\nprogress: ${x.progress}\nfindings: ${x.findings}\ndecisions: ${x.decisions}\nchallenges: ${x.challenges}\nopen questions: ${x.open_questions}\nnext steps: ${x.next_steps}\n</source>`),
          ...mt.map((x) => `<source id="meeting:${x.id}" title="${x.title.replace(/"/g, "'")}" date="${x.meeting_date}">\ntakeaways: ${x.key_takeaways}\ndecisions: ${x.decisions}\nopen questions: ${x.open_questions}\n</source>`),
          `<source id="actions">\n${(actions ?? []).map((a) => `- ${a.description}${a.due_date ? ` (due ${a.due_date})` : ''}${a.responsible ? ` — ${a.responsible}` : ''}`).join('\n')}\n</source>`,
        ].join('\n\n');
        const res = await respond({
          instructions: `Write a concise professional work summary for ${body.from} to ${body.to} in Markdown with these sections: Summary, Important achievements, Findings & knowledge gained, Decisions, Outstanding questions, Follow-up actions. Mention the entry or meeting title in brackets after each point, e.g. (Calibration run). Do not invent anything; leave a section out if empty.\n${INTEGRITY_RULES}`,
          input: [{ role: 'user', content: material.slice(0, 80000) }],
        });
        await logUsage(sb, 'period', CHAT_MODEL, res.usage);
        return NextResponse.json({ markdown: res.text });
      }

      // -------------------------------------------------------------
      case 'article_summary': {
        await guard(sb, body.articleId, body.allowRestricted);
        const t = await itemText(sb, body.articleId);
        if (!t) throw new AiError('Article not found.', 404);
        const { data: a } = await sb.from('articles').select('pdf_file_id').eq('id', body.articleId).maybeSingle();
        let pdf = '';
        if (a?.pdf_file_id) {
          const { data: f } = await sb.from('files').select('extracted_text').eq('id', a.pdf_file_id).maybeSingle();
          pdf = String(f?.extracted_text ?? '').slice(0, 60000);
        }
        const res = await respond({
          instructions: `Summarise a scientific article for a researcher in Markdown with sections: Research question, Approach, Key findings, Limitations, Relevance (only if the user's notes indicate their interest). Base it on the abstract${pdf ? ' and the full text' : ''}. Mark anything that is your interpretation with "Interpretation:". If only an abstract is available, say so in one line at the start.\n${INTEGRITY_RULES}`,
          input: [{ role: 'user', content: `<source id="metadata">\n${t.segments.map((s) => s.text).join('\n')}\n</source>${pdf ? `\n\n<source id="full_text">\n${pdf}\n</source>` : ''}` }],
        });
        await logUsage(sb, 'article_summary', CHAT_MODEL, res.usage);
        return NextResponse.json({ markdown: res.text, usedFullText: Boolean(pdf) });
      }

      // -------------------------------------------------------------
      case 'suggest_links': {
        await guard(sb, body.itemId, body.allowRestricted);
        const t = await itemText(sb, body.itemId);
        if (!t) throw new AiError('Item not found.', 404);
        const text = t.segments.map((s) => s.text).join('\n');
        if (text.trim().length < 40) throw new AiError('There is not enough text in this item to suggest connections yet.', 400);
        const candidates = await similarItems(sb, `${t.title}\n${text}`, body.itemId, 10);
        if (!candidates.length) return NextResponse.json({ created: 0 });
        const { data: types } = await sb.from('relationship_types').select('key, label');
        const keys = (types ?? []).filter((x) => x.key !== 'attachment').map((x) => x.key as string);
        const { data: existing } = await sb.from('relationships').select('source_id, target_id').or(`source_id.eq.${body.itemId},target_id.eq.${body.itemId}`);
        const linked = new Set((existing ?? []).flatMap((x) => [x.source_id as string, x.target_id as string]));
        const pool = candidates.filter((c) => !linked.has(c.id));
        if (!pool.length) return NextResponse.json({ created: 0 });
        const texts = await Promise.all(pool.map(async (c) => ({ c, t: await itemText(sb, c.id) })));
        const schema = obj({ links: { type: 'array', items: obj({ item_id: str, relation: { type: 'string', enum: keys.length ? keys : ['related_to'] }, reason: str }) } });
        const { data, usage } = await respondJson<{ links: { item_id: string; relation: string; reason: string }[] }>({
          instructions: `Suggest meaningful connections between the main item and candidate items in a scientist's knowledge base. Only suggest a link if the texts clearly support it (at most 5). "reason" is a short label (max 8 words) shown on the link. Use "contradicts" or "supports" only when the content clearly does so.\n${INTEGRITY_RULES}`,
          input: [
            {
              role: 'user',
              content: `<source id="main" title="${t.title.replace(/"/g, "'")}">\n${text.slice(0, 8000)}\n</source>\n\n${texts
                .map(({ c, t: ct }) => `<source id="${c.id}" type="${c.item_type}" title="${c.title.replace(/"/g, "'")}">\n${(ct?.segments.map((s) => s.text).join('\n') ?? '').slice(0, 2500)}\n</source>`)
                .join('\n\n')}`,
            },
          ],
          schema: { name: 'link_suggestions', schema },
        });
        await logUsage(sb, 'suggest_links', CHAT_MODEL, usage);
        const poolIds = new Set(pool.map((c) => c.id));
        let created = 0;
        for (const l of (data.links ?? []).slice(0, 5)) {
          if (!poolIds.has(l.item_id)) continue;
          const ins = await sb
            .from('relationships')
            .insert({ source_id: body.itemId, target_id: l.item_id, relation_type: keys.includes(l.relation) ? l.relation : 'related_to', label: l.reason.slice(0, 80), origin: 'ai', status: 'suggested' });
          if (!ins.error) created++;
        }
        return NextResponse.json({ created });
      }
    }
    return errorResponse(new AiError('Unknown task', 400));
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === 'restricted') return NextResponse.json({ error: (e as Error).message, code }, { status: 403 });
    return errorResponse(e);
  }
}
