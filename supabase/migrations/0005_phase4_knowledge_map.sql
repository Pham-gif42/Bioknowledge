-- =====================================================================
-- BioKnowledge — Migration 0005: Phase 4 (Knowledge Map)
--
-- Run AFTER 0001–0004. Supabase → SQL Editor → New query → paste → Run.
-- Safe to run more than once.
-- =====================================================================

-- Editable relationship types. relationships.relation_type stores the key.
create table if not exists public.relationship_types (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key        text not null check (key ~ '^[a-z0-9_]{1,60}$'),
  label      text not null check (char_length(label) between 1 and 80),
  color      text not null default '#94A3B8',
  sort_order double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint relationship_types_unique unique (user_id, key)
);

-- Saved maps (a knowledge item, so maps can be tagged, linked and searched).
create table if not exists public.knowledge_maps (
  id          uuid primary key references public.knowledge_items(id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  description text not null default '',
  icon        text not null default '🕸️',
  color       text not null default '#115E59',
  layout      text not null default 'network' check (layout in ('network','mindmap','tree','cluster','workflow')),
  settings    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- The items shown on a map, with their positions. Removing a node only
-- deletes this row — never the original information.
create table if not exists public.map_nodes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  map_id     uuid not null references public.knowledge_maps(id) on delete cascade,
  item_id    uuid not null references public.knowledge_items(id) on delete cascade,
  x          double precision not null default 0,
  y          double precision not null default 0,
  color      text,
  size       text not null default 'md' check (size in ('sm','md','lg')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint map_nodes_unique unique (map_id, item_id)
);
create index if not exists map_nodes_map_idx on public.map_nodes(map_id);
create index if not exists map_nodes_item_idx on public.map_nodes(item_id);

do $$
declare t text;
begin
  foreach t in array array['relationship_types','knowledge_maps','map_nodes'] loop
    execute format('drop trigger if exists bk_touch on public.%I', t);
    execute format('create trigger bk_touch before update on public.%I for each row execute function public.bk_touch()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists own_rows on public.%I', t);
    execute format('create policy own_rows on public.%I for all to authenticated
                    using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

drop trigger if exists bk_touch_parent on public.knowledge_maps;
create trigger bk_touch_parent after update on public.knowledge_maps
  for each row execute function public.bk_touch_parent_item();

create or replace view public.v_maps with (security_invoker = true) as
select ki.id, ki.user_id, ki.title, ki.sensitivity, ki.is_favorite, ki.archived_at, ki.deleted_at, ki.created_at, ki.updated_at,
       km.description, km.icon, km.color, km.layout, km.settings,
       (select count(*) from public.map_nodes n where n.map_id = km.id)::int as node_count
from public.knowledge_items ki
join public.knowledge_maps km on km.id = ki.id;

-- Default relationship types (editable afterwards).
create or replace function public.ensure_relationship_types() returns void
language plpgsql security invoker set search_path = public as $$
begin
  insert into relationship_types(key, label, color, sort_order) values
    ('related_to',   'Related to',   '#94A3B8', 1),
    ('supports',     'Supports',     '#16A34A', 2),
    ('contradicts',  'Contradicts',  '#DC2626', 3),
    ('derived_from', 'Derived from', '#7C3AED', 4),
    ('references',   'References',   '#2563EB', 5),
    ('discussed_in', 'Discussed in', '#B45309', 6),
    ('applied_to',   'Applied to',   '#0891B2', 7),
    ('depends_on',   'Depends on',   '#DB2777', 8),
    ('part_of',      'Part of',      '#4D7C0F', 9),
    ('follow_up_to', 'Follow-up to', '#EA580C', 10),
    ('attachment',   'Attachment',   '#64748B', 11)
  on conflict (user_id, key) do nothing;
end $$;

-- Remove a relationship type: its links become "Related to" (duplicates merged).
create or replace function public.delete_relationship_type(p_key text) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if p_key = 'related_to' then raise exception 'The basic “Related to” type cannot be removed.'; end if;
  delete from relationships r
   where r.relation_type = p_key
     and exists (select 1 from relationships x
                 where x.source_id = r.source_id and x.target_id = r.target_id and x.relation_type = 'related_to');
  update relationships set relation_type = 'related_to' where relation_type = p_key;
  delete from relationship_types where key = p_key;
end $$;

-- Search now also covers maps.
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
  ) s
  order by 7 desc
  limit greatest(least(p_limit, 200), 1)
$$;

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
do $$
declare f text;
begin
  foreach f in array array['ensure_relationship_types()', 'delete_relationship_type(text)', 'search_all(text,int)'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
