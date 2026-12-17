-- =====================================================================
-- BioKnowledge — Migration 0002: Phase 2 (capture & documents)
--
-- Run AFTER 0001. Supabase Dashboard → SQL Editor → New query → paste
-- this whole file → Run. Safe to run more than once.
--
-- Adds: files, articles, annotations, captured_items, a private storage
-- bucket "files", and updates search + collection deletion.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Files (original uploads are stored once in Storage; this is metadata)
-- ---------------------------------------------------------------------
create table if not exists public.files (
  id             uuid primary key references public.knowledge_items(id) on delete cascade,
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  storage_path   text not null unique,
  file_name      text not null,
  extension      text not null default '',
  mime_type      text not null default 'application/octet-stream',
  size_bytes     bigint not null default 0,
  page_count     integer,
  text_status    text not null default 'pending'
                 check (text_status in ('pending','done','needs_ocr','failed','not_applicable')),
  extracted_text text not null default '',
  notes          text not null default '',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists files_user_idx on public.files(user_id);

-- ---------------------------------------------------------------------
-- Articles (scientific publications and online articles)
-- ---------------------------------------------------------------------
create table if not exists public.articles (
  id             uuid primary key references public.knowledge_items(id) on delete cascade,
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  authors        text[] not null default '{}',
  journal        text not null default '',
  publisher      text not null default '',
  published_date text not null default '',
  doi            text not null default '',
  url            text not null default '',
  abstract       text not null default '',
  source_type    text not null default 'manual' check (source_type in ('doi','url','pdf','manual','capture')),
  reading_status text not null default 'to_read'
                 check (reading_status in ('to_read','reading','reviewed','important','archived')),
  pdf_file_id    uuid references public.files(id) on delete set null,
  personal_notes text not null default '',
  key_findings   text not null default '',
  limitations    text not null default '',
  open_questions text not null default '',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists articles_user_idx on public.articles(user_id);
-- The same DOI is saved only once per user.
create unique index if not exists articles_user_doi_idx on public.articles(user_id, lower(doi)) where doi <> '';

-- ---------------------------------------------------------------------
-- PDF highlights and notes (page-linked)
-- ---------------------------------------------------------------------
create table if not exists public.annotations (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  file_id     uuid not null references public.files(id) on delete cascade,
  page_number integer not null check (page_number >= 1),
  quote       text not null default '',
  note        text not null default '',
  color       text not null default '#FDE68A',
  rects       jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists annotations_file_idx on public.annotations(file_id);

-- ---------------------------------------------------------------------
-- Captured items: the ORIGINAL captured information, kept separately
-- from whatever it is later organised into.
-- ---------------------------------------------------------------------
create table if not exists public.captured_items (
  id                        uuid primary key references public.knowledge_items(id) on delete cascade,
  user_id                   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source_type               text not null default 'note'
                            check (source_type in ('note','ai_chatgpt','ai_claude','website','article','file','image',
                                                   'meeting','work_update','video','html','other')),
  source_url                text not null default '',
  original_text             text not null default '',
  personal_notes            text not null default '',
  status                    text not null default 'unprocessed'
                            check (status in ('unprocessed','under_review','organized','archived')),
  file_id                   uuid references public.files(id) on delete set null,
  destination_collection_id uuid references public.collections(id) on delete set null,
  result_item_id            uuid references public.knowledge_items(id) on delete set null,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);
create index if not exists captured_items_user_idx on public.captured_items(user_id, status);

-- ---------------------------------------------------------------------
-- Triggers: updated_at, and bump the shared item's "last modified"
-- ---------------------------------------------------------------------
create or replace function public.bk_touch_parent_item() returns trigger
language plpgsql as $$
declare v_id uuid;
begin
  -- (Separate branches: PL/pgSQL checks every field named in one expression.)
  if tg_table_name = 'content_blocks' then
    v_id := new.page_id;
  elsif tg_table_name = 'annotations' then
    v_id := new.file_id;
  else
    v_id := new.id;
  end if;
  update public.knowledge_items set updated_at = now() where id = v_id;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['files','articles','annotations','captured_items'] loop
    execute format('drop trigger if exists bk_touch on public.%I', t);
    execute format('create trigger bk_touch before update on public.%I for each row execute function public.bk_touch()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists own_rows on public.%I', t);
    execute format('create policy own_rows on public.%I for all to authenticated
                    using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

drop trigger if exists bk_touch_parent on public.articles;
create trigger bk_touch_parent after update on public.articles
  for each row execute function public.bk_touch_parent_item();
drop trigger if exists bk_touch_parent on public.annotations;
create trigger bk_touch_parent after insert or update on public.annotations
  for each row execute function public.bk_touch_parent_item();

-- ---------------------------------------------------------------------
-- Views
-- ---------------------------------------------------------------------
create or replace view public.v_articles with (security_invoker = true) as
select ki.id, ki.user_id, ki.title, ki.sensitivity, ki.is_favorite, ki.last_opened_at,
       ki.archived_at, ki.deleted_at, ki.created_at, ki.updated_at,
       a.authors, a.journal, a.publisher, a.published_date, a.doi, a.url, a.abstract,
       a.source_type, a.reading_status, a.pdf_file_id,
       a.personal_notes, a.key_findings, a.limitations, a.open_questions
from public.knowledge_items ki
join public.articles a on a.id = ki.id;

create or replace view public.v_files with (security_invoker = true) as
select ki.id, ki.user_id, ki.title, ki.sensitivity, ki.is_favorite, ki.last_opened_at,
       ki.archived_at, ki.deleted_at, ki.created_at, ki.updated_at,
       f.storage_path, f.file_name, f.extension, f.mime_type, f.size_bytes, f.page_count,
       f.text_status, length(f.extracted_text) as text_length, f.notes
from public.knowledge_items ki
join public.files f on f.id = ki.id;

create or replace view public.v_captures with (security_invoker = true) as
select ki.id, ki.user_id, ki.title, ki.sensitivity, ki.archived_at, ki.deleted_at, ki.created_at, ki.updated_at,
       c.source_type, c.source_url, c.original_text, c.personal_notes, c.status,
       c.file_id, c.destination_collection_id, c.result_item_id
from public.knowledge_items ki
join public.captured_items c on c.id = ki.id;

-- ---------------------------------------------------------------------
-- Collections: permanently deleting one only deletes PAGES that live
-- nowhere else. Articles and files always stay in the central library.
-- ---------------------------------------------------------------------
create or replace function public.purge_collection(p_id uuid) returns void
language plpgsql security invoker set search_path = public as $$
begin
  with recursive roots as (
    select m.item_id as id
    from collection_memberships m
    join knowledge_items ki on ki.id = m.item_id and ki.item_type = 'page'
    where m.collection_id = p_id
      and not exists (select 1 from collection_memberships m2
                      where m2.item_id = m.item_id and m2.collection_id <> p_id)
  ), d(id) as (
    select id from roots
    union
    select p.id from pages p join d on p.parent_page_id = d.id
    where not exists (select 1 from collection_memberships m3
                      where m3.item_id = p.id and m3.collection_id <> p_id)
  )
  delete from knowledge_items where id in (select id from d);
  delete from collections where id = p_id;
end $$;

-- ---------------------------------------------------------------------
-- Search now also covers articles, files (incl. extracted PDF text) and
-- captured items.
-- ---------------------------------------------------------------------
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
  ) s
  order by 7 desc
  limit greatest(least(p_limit, 200), 1)
$$;

revoke all on function public.search_all(text, int) from public;
grant execute on function public.search_all(text, int) to authenticated;
revoke all on function public.purge_collection(uuid) from public;
grant execute on function public.purge_collection(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Private file storage: bucket "files", each user only reaches their own
-- folder (files are stored as  <user id>/<item id>/<file name>).
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('files', 'files', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

drop policy if exists "bk files read own" on storage.objects;
create policy "bk files read own" on storage.objects for select to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "bk files insert own" on storage.objects;
create policy "bk files insert own" on storage.objects for insert to authenticated
  with check (bucket_id = 'files' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "bk files update own" on storage.objects;
create policy "bk files update own" on storage.objects for update to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'files' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "bk files delete own" on storage.objects;
create policy "bk files delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = auth.uid()::text);

-- API access for signed-in users (row-level security still applies).
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
