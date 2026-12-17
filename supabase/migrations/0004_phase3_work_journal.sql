-- =====================================================================
-- BioKnowledge — Migration 0004: Phase 3 (Work Journal & meetings)
--
-- Run AFTER 0001–0003. Supabase → SQL Editor → New query → paste → Run.
-- Safe to run more than once.
-- =====================================================================

-- Editable activity types (each user gets the defaults on first use).
create table if not exists public.activity_types (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 80),
  icon       text not null default '📌',
  color      text not null default '#A7BBA8',
  sort_order double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists activity_types_user_name_idx on public.activity_types(user_id, lower(name));

-- Daily work entries (a knowledge item, so they link to everything else).
create table if not exists public.work_entries (
  id               uuid primary key references public.knowledge_items(id) on delete cascade,
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  entry_date       date not null default current_date,
  activity_type_id uuid references public.activity_types(id) on delete set null,
  status           text not null default 'ongoing' check (status in ('planned','ongoing','completed','on_hold')),
  objective        text not null default '',
  notes            text not null default '',
  progress         text not null default '',
  observations     text not null default '',
  findings         text not null default '',
  decisions        text not null default '',
  challenges       text not null default '',
  open_questions   text not null default '',
  next_steps       text not null default '',
  custom_fields    jsonb not null default '[]'::jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists work_entries_user_date_idx on public.work_entries(user_id, entry_date desc);

-- Meeting records. Nothing here is ever filled in automatically.
create table if not exists public.meeting_records (
  id             uuid primary key references public.knowledge_items(id) on delete cascade,
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  meeting_date   date not null default current_date,
  start_time     text not null default '',
  participants   text[] not null default '{}',
  objective      text not null default '',
  transcript     text not null default '',
  discussion     text not null default '',
  key_takeaways  text not null default '',
  decisions      text not null default '',
  open_questions text not null default '',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists meeting_records_user_date_idx on public.meeting_records(user_id, meeting_date desc);

-- Lightweight follow-up actions.
create table if not exists public.action_items (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  description    text not null check (char_length(description) between 1 and 1000),
  due_date       date,
  status         text not null default 'open' check (status in ('open','in_progress','done','cancelled')),
  priority       text not null default 'normal' check (priority in ('low','normal','high')),
  responsible    text not null default '',
  source_item_id uuid references public.knowledge_items(id) on delete set null,
  completed_at   timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists action_items_user_status_idx on public.action_items(user_id, status, due_date);
create index if not exists action_items_source_idx on public.action_items(source_item_id);

create or replace function public.bk_action_done() returns trigger
language plpgsql as $$
begin
  if new.status = 'done' and (tg_op = 'INSERT' or old.status is distinct from 'done') then
    new.completed_at := now();
  elsif new.status <> 'done' then
    new.completed_at := null;
  end if;
  return new;
end $$;
drop trigger if exists bk_action_done on public.action_items;
create trigger bk_action_done before insert or update on public.action_items
  for each row execute function public.bk_action_done();

-- Reusable templates for entries and meetings.
create table if not exists public.work_templates (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 120),
  kind       text not null check (kind in ('work_entry','meeting')),
  data       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Triggers and row-level security.
do $$
declare t text;
begin
  foreach t in array array['activity_types','work_entries','meeting_records','action_items','work_templates'] loop
    execute format('drop trigger if exists bk_touch on public.%I', t);
    execute format('create trigger bk_touch before update on public.%I for each row execute function public.bk_touch()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists own_rows on public.%I', t);
    execute format('create policy own_rows on public.%I for all to authenticated
                    using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

drop trigger if exists bk_touch_parent on public.work_entries;
create trigger bk_touch_parent after update on public.work_entries
  for each row execute function public.bk_touch_parent_item();
drop trigger if exists bk_touch_parent on public.meeting_records;
create trigger bk_touch_parent after update on public.meeting_records
  for each row execute function public.bk_touch_parent_item();

-- Views
create or replace view public.v_work_entries with (security_invoker = true) as
select ki.id, ki.user_id, ki.title, ki.sensitivity, ki.is_favorite, ki.archived_at, ki.deleted_at, ki.created_at, ki.updated_at,
       w.entry_date, w.activity_type_id, w.status, w.objective, w.notes, w.progress, w.observations, w.findings,
       w.decisions, w.challenges, w.open_questions, w.next_steps, w.custom_fields,
       t.name as type_name, t.icon as type_icon, t.color as type_color
from public.knowledge_items ki
join public.work_entries w on w.id = ki.id
left join public.activity_types t on t.id = w.activity_type_id;

create or replace view public.v_meetings with (security_invoker = true) as
select ki.id, ki.user_id, ki.title, ki.sensitivity, ki.is_favorite, ki.archived_at, ki.deleted_at, ki.created_at, ki.updated_at,
       m.meeting_date, m.start_time, m.participants, m.objective, m.transcript, m.discussion, m.key_takeaways,
       m.decisions, m.open_questions
from public.knowledge_items ki
join public.meeting_records m on m.id = ki.id;

-- Default activity types (editable afterwards).
create or replace function public.ensure_activity_types() returns void
language plpgsql security invoker set search_path = public as $$
begin
  if exists (select 1 from activity_types) then return; end if;
  insert into activity_types(name, icon, color, sort_order) values
    ('Scientific research', '🔬', '#0F766E', 1),
    ('Technical work',      '🛠️', '#2563EB', 2),
    ('Meeting',             '🗓️', '#B45309', 3),
    ('Project activity',    '📁', '#7C6A9E', 4),
    ('Literature review',   '📚', '#4D7C0F', 5),
    ('Learning',            '🎓', '#0369A1', 6),
    ('Planning',            '🧭', '#BE123C', 7),
    ('Other',               '📌', '#475569', 8)
  on conflict do nothing;
end $$;

-- Search now also covers work entries and meetings.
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
  ) s
  order by 7 desc
  limit greatest(least(p_limit, 200), 1)
$$;

-- Access for signed-in users (row-level security still applies).
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on function public.ensure_activity_types() from public;
grant execute on function public.ensure_activity_types() to authenticated;
revoke all on function public.search_all(text, int) from public;
grant execute on function public.search_all(text, int) to authenticated;
