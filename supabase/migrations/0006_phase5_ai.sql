-- =====================================================================
-- BioKnowledge — Migration 0006: Phase 5 (AI)
--
-- Run AFTER 0001–0005. Supabase → SQL Editor → New query → paste → Run.
-- Safe to run more than once.
--
-- Uses pgvector (built into Supabase) for semantic search. Nothing is
-- sent to an AI service by the database; that only happens in the app's
-- server routes, for the context you select.
-- =====================================================================

create extension if not exists vector with schema extensions;

-- AI output is always stored separately from the originals.
alter table public.articles add column if not exists ai_summary text not null default '';
alter table public.captured_items add column if not exists ai_suggestions jsonb;

-- Expose the new AI fields in the existing views (new columns go at the end).
create or replace view public.v_articles with (security_invoker = true) as
select ki.id, ki.user_id, ki.title, ki.sensitivity, ki.is_favorite, ki.last_opened_at,
       ki.archived_at, ki.deleted_at, ki.created_at, ki.updated_at,
       a.authors, a.journal, a.publisher, a.published_date, a.doi, a.url, a.abstract,
       a.source_type, a.reading_status, a.pdf_file_id,
       a.personal_notes, a.key_findings, a.limitations, a.open_questions,
       a.ai_summary
from public.knowledge_items ki
join public.articles a on a.id = ki.id;

create or replace view public.v_captures with (security_invoker = true) as
select ki.id, ki.user_id, ki.title, ki.sensitivity, ki.archived_at, ki.deleted_at, ki.created_at, ki.updated_at,
       c.source_type, c.source_url, c.original_text, c.personal_notes, c.status,
       c.file_id, c.destination_collection_id, c.result_item_id,
       c.ai_suggestions
from public.knowledge_items ki
join public.captured_items c on c.id = ki.id;

-- Saved AI conversations (knowledge items: searchable, linkable, taggable).
create table if not exists public.ai_conversations (
  id         uuid primary key references public.knowledge_items(id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  mode       text not null default 'knowledge' check (mode in ('knowledge','web','combined')),
  context    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_messages (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  role            text not null check (role in ('user','assistant')),
  content         text not null default '',
  citations       jsonb not null default '[]'::jsonb,
  created_at      timestamptz not null default now()
);
create index if not exists ai_messages_conversation_idx on public.ai_messages(conversation_id, created_at);

-- Searchable pieces of every item's text, with page numbers for PDFs.
create table if not exists public.document_chunks (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_id     uuid not null references public.knowledge_items(id) on delete cascade,
  chunk_index integer not null,
  page_number integer,
  content     text not null,
  embedding   extensions.vector(1536),
  created_at  timestamptz not null default now()
);
create index if not exists document_chunks_item_idx on public.document_chunks(item_id);
create index if not exists document_chunks_embedding_idx on public.document_chunks
  using hnsw (embedding extensions.vector_cosine_ops);

-- What has been indexed, and whether it changed since.
create table if not exists public.ai_index (
  item_id      uuid primary key references public.knowledge_items(id) on delete cascade,
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  content_hash text not null default '',
  chunk_count  integer not null default 0,
  status       text not null default 'indexed' check (status in ('indexed','failed','skipped')),
  error        text,
  indexed_at   timestamptz not null default now()
);

-- Token usage, for the cost overview in Settings.
create table if not exists public.ai_usage (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind          text not null,
  model         text not null,
  input_tokens  integer not null default 0,
  output_tokens integer not null default 0,
  created_at    timestamptz not null default now()
);
create index if not exists ai_usage_user_time_idx on public.ai_usage(user_id, created_at desc);

do $$
declare t text;
begin
  foreach t in array array['ai_conversations','ai_messages','document_chunks','ai_index','ai_usage'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists own_rows on public.%I', t);
    execute format('create policy own_rows on public.%I for all to authenticated
                    using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

drop trigger if exists bk_touch on public.ai_conversations;
create trigger bk_touch before update on public.ai_conversations for each row execute function public.bk_touch();
drop trigger if exists bk_touch_parent on public.ai_conversations;
create trigger bk_touch_parent after update on public.ai_conversations
  for each row execute function public.bk_touch_parent_item();

-- Files and captures now also bump their item's "last modified" (used to know what to re-index).
drop trigger if exists bk_touch_parent on public.files;
create trigger bk_touch_parent after update on public.files
  for each row execute function public.bk_touch_parent_item();
drop trigger if exists bk_touch_parent on public.captured_items;
create trigger bk_touch_parent after update on public.captured_items
  for each row execute function public.bk_touch_parent_item();

create or replace view public.v_ai_conversations with (security_invoker = true) as
select ki.id, ki.user_id, ki.title, ki.is_favorite, ki.archived_at, ki.deleted_at, ki.created_at, ki.updated_at,
       c.mode, c.context,
       (select count(*) from public.ai_messages m where m.conversation_id = c.id)::int as message_count
from public.knowledge_items ki
join public.ai_conversations c on c.id = ki.id;

-- Semantic search over YOUR chunks only (row-level security applies).
create or replace function public.match_chunks(p_embedding extensions.vector(1536), p_item_ids uuid[] default null, p_count int default 12)
returns table(item_id uuid, chunk_index int, page_number int, content text, similarity double precision)
language sql stable security invoker set search_path = public, extensions as $$
  select c.item_id, c.chunk_index, c.page_number, c.content, 1 - (c.embedding <=> p_embedding) as similarity
  from document_chunks c
  where c.embedding is not null
    and (p_item_ids is null or c.item_id = any(p_item_ids))
  order by c.embedding <=> p_embedding
  limit least(greatest(p_count, 1), 50)
$$;

-- Search now also covers AI conversation titles.
create or replace function public.search_all(p_q text, p_limit int default 50)
returns table(kind text, id uuid, title text, snippet text, icon text, collection_id uuid, updated_at timestamptz)
language sql stable security invoker set search_path = public as $$
  with q as (
    select '%' || replace(replace(replace(trim(p_q), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pat,
           lower(trim(p_q)) as lq
  )
  select * from (
    select 'collection'::text, c.id, c.name, left(c.description, 180), c.icon, c.id, c.updated_at
    from collections c, q
    where c.deleted_at is null and (c.name ilike q.pat or c.description ilike q.pat)
    union all
    select 'page'::text, v.id, v.title, left(v.description, 180), v.icon, null::uuid, v.updated_at
    from v_pages v, q
    where v.deleted_at is null and (v.title ilike q.pat or v.description ilike q.pat)
    union all
    select 'content'::text, b.page_id, v.title,
           substr(b.plain_text, greatest(position(q.lq in lower(b.plain_text)) - 60, 1), 200),
           v.icon, null::uuid, b.updated_at
    from content_blocks b join v_pages v on v.id = b.page_id, q
    where v.deleted_at is null and b.plain_text ilike q.pat
    union all
    select 'article'::text, a.id, a.title,
           left(coalesce(nullif(array_to_string(a.authors, ', '), ''), a.journal), 180), '📰', null::uuid, a.updated_at
    from v_articles a, q
    where a.deleted_at is null
      and (a.title ilike q.pat or a.abstract ilike q.pat or a.journal ilike q.pat or a.doi ilike q.pat
           or array_to_string(a.authors, ' ') ilike q.pat
           or a.personal_notes ilike q.pat or a.key_findings ilike q.pat)
    union all
    select 'file'::text, f.id, ki.title,
           case when f.extracted_text ilike q.pat
                then substr(f.extracted_text, greatest(position(q.lq in lower(f.extracted_text)) - 60, 1), 200)
                else f.file_name end,
           '📎', null::uuid, ki.updated_at
    from files f join knowledge_items ki on ki.id = f.id, q
    where ki.deleted_at is null
      and (ki.title ilike q.pat or f.file_name ilike q.pat or f.extracted_text ilike q.pat or f.notes ilike q.pat)
    union all
    select 'capture'::text, c.id, c.title,
           substr(c.original_text, greatest(position(q.lq in lower(c.original_text)) - 60, 1), 200),
           '📥', null::uuid, c.updated_at
    from v_captures c, q
    where c.deleted_at is null and (c.title ilike q.pat or c.original_text ilike q.pat or c.personal_notes ilike q.pat)
    union all
    select 'work'::text, w.id, w.title,
           left(coalesce(nullif(w.findings, ''), nullif(w.objective, ''), w.notes), 180), coalesce(w.type_icon, '🧰'), null::uuid, w.updated_at
    from v_work_entries w, q
    where w.deleted_at is null
      and (w.title ilike q.pat or w.objective ilike q.pat or w.notes ilike q.pat or w.progress ilike q.pat
           or w.observations ilike q.pat or w.findings ilike q.pat or w.decisions ilike q.pat
           or w.challenges ilike q.pat or w.open_questions ilike q.pat or w.next_steps ilike q.pat)
    union all
    select 'meeting'::text, m.id, m.title,
           left(coalesce(nullif(m.key_takeaways, ''), nullif(m.discussion, ''), m.objective), 180), '🗓️', null::uuid, m.updated_at
    from v_meetings m, q
    where m.deleted_at is null
      and (m.title ilike q.pat or m.objective ilike q.pat or m.discussion ilike q.pat or m.key_takeaways ilike q.pat
           or m.decisions ilike q.pat or m.transcript ilike q.pat or array_to_string(m.participants, ' ') ilike q.pat)
    union all
    select 'map'::text, k.id, k.title, left(k.description, 180), k.icon, null::uuid, k.updated_at
    from v_maps k, q
    where k.deleted_at is null and (k.title ilike q.pat or k.description ilike q.pat)
    union all
    select 'ai'::text, c.id, c.title, '', '💬', null::uuid, c.updated_at
    from v_ai_conversations c, q
    where c.deleted_at is null and c.title ilike q.pat
  ) s
  order by 7 desc
  limit greatest(least(p_limit, 200), 1)
$$;

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
do $$
declare f text;
begin
  foreach f in array array['match_chunks(extensions.vector,uuid[],int)', 'search_all(text,int)'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
