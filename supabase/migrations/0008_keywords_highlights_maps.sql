-- =====================================================================
-- BioKnowledge — 0008: keywords, Knowledge Highlights, keyword maps
-- ---------------------------------------------------------------------
-- * A personal keyword dictionary with synonyms.
-- * Keywords on any item (important / shown on maps).
-- * A small local text index per item (for free TF-IDF suggestions).
-- * Knowledge Highlights: selected passages, figures or tables saved as
--   their own items, pointing back to the original source.
-- * Maps can hold keyword nodes, custom nodes and map-only connections;
--   nodes can be pinned or hidden.
-- * Rejected automatic connections are remembered.
-- Nothing here deletes or rewrites existing data. Safe to run twice.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Knowledge items: new "highlight" type + per-item map visibility
-- ---------------------------------------------------------------------
alter table public.knowledge_items drop constraint if exists knowledge_items_item_type_check;
alter table public.knowledge_items add constraint knowledge_items_item_type_check
  check (item_type in ('page','article','file','capture','work_entry','meeting','ai_conversation','map','highlight'));
alter table public.knowledge_items add column if not exists map_hidden boolean not null default false;

-- ---------------------------------------------------------------------
-- Keyword dictionary
-- ---------------------------------------------------------------------
create table if not exists public.keywords (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null check (length(trim(name)) between 1 and 120),
  norm        text not null,
  color       text not null default '#7C6A9E',
  description text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint keywords_unique unique (user_id, norm)
);

create table if not exists public.keyword_synonyms (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  keyword_id uuid not null references public.keywords(id) on delete cascade,
  name       text not null check (length(trim(name)) between 1 and 120),
  norm       text not null,
  created_at timestamptz not null default now(),
  constraint keyword_synonyms_unique unique (user_id, norm)
);
create index if not exists keyword_synonyms_kw_idx on public.keyword_synonyms(keyword_id);

-- Approved keywords on an item (suggestions live in item_text_index).
create table if not exists public.item_keywords (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_id     uuid not null references public.knowledge_items(id) on delete cascade,
  keyword_id  uuid not null references public.keywords(id) on delete cascade,
  source      text not null default 'manual' check (source in ('manual','suggested')),
  important   boolean not null default false,
  show_on_map boolean not null default true,
  created_at  timestamptz not null default now(),
  constraint item_keywords_unique unique (item_id, keyword_id)
);
create index if not exists item_keywords_item_idx on public.item_keywords(item_id);
create index if not exists item_keywords_kw_idx on public.item_keywords(keyword_id);

-- Local text index: top terms per item, plus pending keyword suggestions.
create table if not exists public.item_text_index (
  item_id     uuid primary key references public.knowledge_items(id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  text_hash   text not null default '',
  word_count  integer not null default 0,
  terms       jsonb not null default '{}'::jsonb,   -- term -> count (top terms only)
  suggestions jsonb not null default '[]'::jsonb,   -- [{term, score, reasons[]}]
  rejected    text[] not null default '{}',         -- normalised terms you said no to
  indexed_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Knowledge Highlights (each one is also a knowledge item)
-- ---------------------------------------------------------------------
create table if not exists public.knowledge_highlights (
  id            uuid primary key references public.knowledge_items(id) on delete cascade,
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source_id     uuid references public.knowledge_items(id) on delete set null,
  kind          text not null default 'text' check (kind in ('text','figure','table','image')),
  content       text not null default '',   -- the original selected words, kept unchanged
  note          text not null default '',
  importance    smallint not null default 2 check (importance between 1 and 3),
  page_number   integer check (page_number is null or page_number >= 1),
  location      text not null default '',   -- e.g. "Abstract", "Discussion", "Figure 3B"
  anchor        jsonb not null default '{}'::jsonb,
  annotation_id uuid references public.annotations(id) on delete set null,
  color         text not null default '#FDE68A',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists knowledge_highlights_source_idx on public.knowledge_highlights(source_id);

-- ---------------------------------------------------------------------
-- Relationships: keyword-based origin and a stored reason
-- ---------------------------------------------------------------------
alter table public.relationships drop constraint if exists relationships_origin_check;
alter table public.relationships add constraint relationships_origin_check check (origin in ('manual','ai','keyword'));
alter table public.relationships add column if not exists reason text not null default '';

-- Automatic connections you rejected (item pair, stored smaller id first).
create table if not exists public.connection_decisions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_a     uuid not null references public.knowledge_items(id) on delete cascade,
  item_b     uuid not null references public.knowledge_items(id) on delete cascade,
  decision   text not null default 'rejected' check (decision in ('rejected')),
  created_at timestamptz not null default now(),
  constraint connection_decisions_unique unique (item_a, item_b)
);

-- ---------------------------------------------------------------------
-- Maps: keyword and custom nodes, pin / hide, map-only connections
-- ---------------------------------------------------------------------
alter table public.map_nodes alter column item_id drop not null;
alter table public.map_nodes add column if not exists kind text not null default 'item';
alter table public.map_nodes add column if not exists keyword_id uuid references public.keywords(id) on delete cascade;
alter table public.map_nodes add column if not exists label text not null default '';
alter table public.map_nodes add column if not exists note text not null default '';
alter table public.map_nodes add column if not exists pinned boolean not null default false;
alter table public.map_nodes add column if not exists hidden boolean not null default false;
alter table public.map_nodes add column if not exists origin text not null default 'manual';
alter table public.map_nodes drop constraint if exists map_nodes_kind_chk;
alter table public.map_nodes add constraint map_nodes_kind_chk check (
  (kind = 'item' and item_id is not null) or
  (kind = 'keyword' and keyword_id is not null) or
  (kind = 'custom')
);
alter table public.map_nodes drop constraint if exists map_nodes_origin_chk;
alter table public.map_nodes add constraint map_nodes_origin_chk check (origin in ('manual','derived','dynamic'));
create unique index if not exists map_nodes_keyword_unique on public.map_nodes(map_id, keyword_id) where keyword_id is not null;

create table if not exists public.map_edges (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  map_id      uuid not null references public.knowledge_maps(id) on delete cascade,
  source_node uuid not null references public.map_nodes(id) on delete cascade,
  target_node uuid not null references public.map_nodes(id) on delete cascade,
  label       text not null default '',
  created_at  timestamptz not null default now(),
  constraint map_edges_not_self check (source_node <> target_node)
);
create index if not exists map_edges_map_idx on public.map_edges(map_id);

-- ---------------------------------------------------------------------
-- Timestamps, RLS, grants
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['keywords','knowledge_highlights'] loop
    execute format('drop trigger if exists %I_touch on public.%I', t, t);
    execute format('create trigger %I_touch before update on public.%I for each row execute function public.bk_touch()', t, t);
  end loop;
  foreach t in array array['keywords','keyword_synonyms','item_keywords','item_text_index','knowledge_highlights','connection_decisions','map_edges'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists own_rows on public.%I', t);
    execute format('create policy own_rows on public.%I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

drop trigger if exists knowledge_highlights_touch_parent on public.knowledge_highlights;
create trigger knowledge_highlights_touch_parent after update on public.knowledge_highlights
  for each row execute function public.bk_touch_parent_item();

-- Highlights joined with their item row and source title.
create or replace view public.v_highlights with (security_invoker = true) as
select h.id, ki.title, ki.is_favorite, ki.map_hidden, ki.archived_at, ki.deleted_at, ki.created_at, ki.updated_at, ki.sensitivity,
       h.source_id, src.title as source_title, src.item_type as source_type,
       h.kind, h.content, h.note, h.importance, h.page_number, h.location, h.anchor, h.annotation_id, h.color
from public.knowledge_highlights h
join public.knowledge_items ki on ki.id = h.id
left join public.knowledge_items src on src.id = h.source_id;

-- Keyword list with how many items use each one.
create or replace view public.v_keywords with (security_invoker = true) as
select k.id, k.name, k.norm, k.color, k.description, k.created_at, k.updated_at,
       (select count(*) from public.item_keywords ik join public.knowledge_items ki on ki.id = ik.item_id
         where ik.keyword_id = k.id and ki.deleted_at is null)::int as item_count,
       coalesce((select array_agg(s.name order by s.name) from public.keyword_synonyms s where s.keyword_id = k.id), '{}') as synonyms
from public.keywords k;

-- Merge one keyword into another: items, synonyms and map nodes move over;
-- the old name becomes a synonym. Nothing else is deleted.
create or replace function public.merge_keywords(p_from uuid, p_into uuid) returns void
language plpgsql security invoker set search_path = public as $$
declare v_name text;
begin
  if p_from = p_into then return; end if;
  select name into v_name from keywords where id = p_from;
  if v_name is null or not exists (select 1 from keywords where id = p_into) then
    raise exception 'Keyword not found';
  end if;
  insert into item_keywords(item_id, keyword_id, source, important, show_on_map)
    select item_id, p_into, source, important, show_on_map from item_keywords where keyword_id = p_from
    on conflict (item_id, keyword_id) do nothing;
  update keyword_synonyms set keyword_id = p_into where keyword_id = p_from;
  delete from map_nodes m where m.keyword_id = p_from
    and exists (select 1 from map_nodes o where o.map_id = m.map_id and o.keyword_id = p_into);
  update map_nodes set keyword_id = p_into where keyword_id = p_from;
  delete from keywords where id = p_from;
  insert into keyword_synonyms(keyword_id, name, norm)
    values (p_into, v_name, lower(trim(v_name)))
    on conflict (user_id, norm) do nothing;
end $$;

-- Search now also finds highlights and keywords.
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
    union all
    select 'highlight'::text, h.id, h.title, left(coalesce(nullif(h.content, ''), h.note), 180), '✨', null::uuid, h.updated_at
    from v_highlights h, q
    where h.deleted_at is null and (h.title ilike q.pat or h.content ilike q.pat or h.note ilike q.pat or h.location ilike q.pat)
    union all
    select 'keyword'::text, k.id, k.name, k.item_count || ' item' || case when k.item_count = 1 then '' else 's' end, '🔑', null::uuid, k.updated_at
    from v_keywords k, q
    where k.name ilike q.pat or array_to_string(k.synonyms, ' ') ilike q.pat
  ) s
  order by 7 desc
  limit greatest(least(p_limit, 200), 1)
$$;

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
do $$
declare f text;
begin
  foreach f in array array['search_all(text,int)', 'merge_keywords(uuid,uuid)'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
