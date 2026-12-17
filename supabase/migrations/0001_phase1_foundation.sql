-- =====================================================================
-- BioKnowledge — Migration 0001: Phase 1 foundation
--
-- How to run: Supabase Dashboard → SQL Editor → New query → paste this
-- whole file → Run. It is safe to run more than once.
--
-- What it creates:
--   * collections, collection_tabs, folders            (organisation)
--   * knowledge_items  — ONE shared id for every piece of information
--   * pages, page_tabs, content_blocks                 (writing)
--   * collection_memberships — puts an item in one or many collections
--   * tags, item_tags, relationships                   (connections)
--   * user_settings
--   * row-level security so every user only ever sees their own rows
--   * helper functions the app calls (create_collection, create_page, ...)
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Shared helpers
-- ---------------------------------------------------------------------
create or replace function public.bk_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Collections and their tabs / folders
-- ---------------------------------------------------------------------
create table if not exists public.collections (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name         text not null default 'Untitled collection' check (char_length(name) between 1 and 200),
  description  text not null default '',
  icon         text not null default '📁',
  color        text not null default '#115E59',
  cover_url    text,
  sort_order   double precision not null default 0,
  default_view text not null default 'list'
               check (default_view in ('list','cards','table','folders','timeline','gallery')),
  archived_at  timestamptz,
  deleted_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists collections_user_idx on public.collections(user_id);

create table if not exists public.collection_tabs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  collection_id uuid not null references public.collections(id) on delete cascade,
  name          text not null default 'New tab' check (char_length(name) between 1 and 120),
  kind          text not null default 'custom'
                check (kind in ('overview','pages','articles','files','activities','connections','custom')),
  icon          text,
  sort_order    double precision not null default 0,
  is_hidden     boolean not null default false,
  view_mode     text check (view_mode in ('list','cards','table','folders','timeline','gallery')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists collection_tabs_collection_idx on public.collection_tabs(collection_id);
create index if not exists collection_tabs_user_idx on public.collection_tabs(user_id);

create table if not exists public.folders (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  collection_id uuid not null references public.collections(id) on delete cascade,
  tab_id        uuid references public.collection_tabs(id) on delete cascade,
  parent_id     uuid references public.folders(id) on delete set null,
  name          text not null default 'New folder' check (char_length(name) between 1 and 200),
  sort_order    double precision not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint folders_not_own_parent check (parent_id is null or parent_id <> id)
);
create index if not exists folders_collection_idx on public.folders(collection_id);
create index if not exists folders_user_idx on public.folders(user_id);

-- ---------------------------------------------------------------------
-- Knowledge items: the shared identity of every connectable thing.
-- Pages now; articles, files, captures, work entries, meetings, AI
-- conversations and maps in later phases — all reuse this id.
-- ---------------------------------------------------------------------
create table if not exists public.knowledge_items (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_type      text not null default 'page'
                 check (item_type in ('page','article','file','capture','work_entry','meeting','ai_conversation','map')),
  title          text not null default 'Untitled',
  sensitivity    text not null default 'personal'
                 check (sensitivity in ('public','personal','confidential','restricted')),
  is_favorite    boolean not null default false,
  last_opened_at timestamptz,
  archived_at    timestamptz,
  deleted_at     timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists knowledge_items_user_idx on public.knowledge_items(user_id);
create index if not exists knowledge_items_type_idx on public.knowledge_items(user_id, item_type);

-- "Last modified" should change when content changes, not when you
-- merely open or favourite something.
create or replace function public.bk_touch_item() returns trigger
language plpgsql as $$
begin
  if (new.title, new.sensitivity, new.archived_at, new.deleted_at)
     is distinct from (old.title, old.sensitivity, old.archived_at, old.deleted_at) then
    new.updated_at := now();
  end if;
  return new;
end $$;

create table if not exists public.pages (
  id             uuid primary key references public.knowledge_items(id) on delete cascade,
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  description    text not null default '',
  icon           text not null default '📄',
  cover_url      text,
  parent_page_id uuid references public.pages(id) on delete set null,
  sort_order     double precision not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint pages_not_own_parent check (parent_page_id is null or parent_page_id <> id)
);
create index if not exists pages_parent_idx on public.pages(parent_page_id);
create index if not exists pages_user_idx on public.pages(user_id);

create table if not exists public.page_tabs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  page_id    uuid not null references public.pages(id) on delete cascade,
  name       text not null default 'Notes' check (char_length(name) between 1 and 120),
  sort_order double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists page_tabs_page_idx on public.page_tabs(page_id);

create table if not exists public.content_blocks (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  page_id     uuid not null references public.pages(id) on delete cascade,
  page_tab_id uuid not null references public.page_tabs(id) on delete cascade,
  block_type  text not null default 'rich_text',
  content     jsonb not null default '{}'::jsonb,
  plain_text  text not null default '',
  sort_order  double precision not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists content_blocks_tab_idx on public.content_blocks(page_tab_id);
create index if not exists content_blocks_page_idx on public.content_blocks(page_id);

-- Editing a page's content or details bumps the page's "last modified".
create or replace function public.bk_touch_parent_item() returns trigger
language plpgsql as $$
declare v_id uuid;
begin
  -- (Separate branches: PL/pgSQL checks every field named in one expression.)
  if tg_table_name = 'content_blocks' then
    v_id := new.page_id;
  else
    v_id := new.id;
  end if;
  update public.knowledge_items set updated_at = now() where id = v_id;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Memberships: "save once, access everywhere"
-- ---------------------------------------------------------------------
create table if not exists public.collection_memberships (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_id       uuid not null references public.knowledge_items(id) on delete cascade,
  collection_id uuid not null references public.collections(id) on delete cascade,
  tab_id        uuid references public.collection_tabs(id) on delete set null,
  folder_id     uuid references public.folders(id) on delete set null,
  sort_order    double precision not null default 0,
  created_at    timestamptz not null default now(),
  constraint collection_memberships_unique unique (item_id, collection_id)
);
create index if not exists memberships_collection_idx on public.collection_memberships(collection_id);
create index if not exists memberships_item_idx on public.collection_memberships(item_id);

-- ---------------------------------------------------------------------
-- Tags and relationships
-- ---------------------------------------------------------------------
create table if not exists public.tags (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 80),
  color      text not null default '#A7BBA8',
  created_at timestamptz not null default now()
);
create unique index if not exists tags_user_name_idx on public.tags(user_id, lower(name));

create table if not exists public.item_tags (
  item_id    uuid not null references public.knowledge_items(id) on delete cascade,
  tag_id     uuid not null references public.tags(id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (item_id, tag_id)
);
create index if not exists item_tags_tag_idx on public.item_tags(tag_id);

create table if not exists public.relationships (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source_id     uuid not null references public.knowledge_items(id) on delete cascade,
  target_id     uuid not null references public.knowledge_items(id) on delete cascade,
  relation_type text not null default 'related_to',
  label         text,
  origin        text not null default 'manual' check (origin in ('manual','ai')),
  status        text not null default 'approved' check (status in ('approved','suggested')),
  created_at    timestamptz not null default now(),
  constraint relationships_not_self check (source_id <> target_id),
  constraint relationships_unique unique (source_id, target_id, relation_type)
);
create index if not exists relationships_source_idx on public.relationships(source_id);
create index if not exists relationships_target_idx on public.relationships(target_id);

-- ---------------------------------------------------------------------
-- User settings
-- ---------------------------------------------------------------------
create table if not exists public.user_settings (
  user_id          uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  display_name     text not null default '',
  theme            text not null default 'system' check (theme in ('light','dark','system')),
  collections_view text not null default 'cards' check (collections_view in ('cards','list')),
  dashboard        jsonb not null default '{}'::jsonb,
  bootstrapped_at  timestamptz,
  updated_at       timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['collections','collection_tabs','folders','pages','page_tabs','content_blocks','user_settings'] loop
    execute format('drop trigger if exists bk_touch on public.%I', t);
    execute format('create trigger bk_touch before update on public.%I for each row execute function public.bk_touch()', t);
  end loop;
end $$;

drop trigger if exists bk_touch on public.knowledge_items;
create trigger bk_touch before update on public.knowledge_items
  for each row execute function public.bk_touch_item();

drop trigger if exists bk_touch_parent on public.content_blocks;
create trigger bk_touch_parent after insert or update on public.content_blocks
  for each row execute function public.bk_touch_parent_item();

drop trigger if exists bk_touch_parent on public.pages;
create trigger bk_touch_parent after update on public.pages
  for each row execute function public.bk_touch_parent_item();

-- ---------------------------------------------------------------------
-- Row-level security: every table, only your own rows
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['collections','collection_tabs','folders','knowledge_items','pages','page_tabs',
                           'content_blocks','collection_memberships','tags','item_tags','relationships','user_settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists own_rows on public.%I', t);
    execute format('create policy own_rows on public.%I for all to authenticated
                    using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Views (security_invoker = the caller's row-level security applies)
-- ---------------------------------------------------------------------
create or replace view public.v_pages with (security_invoker = true) as
select ki.id, ki.user_id, ki.title, ki.sensitivity, ki.is_favorite, ki.last_opened_at,
       ki.archived_at, ki.deleted_at, ki.created_at, ki.updated_at,
       p.description, p.icon, p.cover_url, p.parent_page_id, p.sort_order
from public.knowledge_items ki
join public.pages p on p.id = ki.id;

create or replace view public.v_placements with (security_invoker = true) as
select m.id as placement_id, m.collection_id, m.tab_id, m.folder_id,
       m.sort_order as placement_order, m.created_at as placed_at,
       v.*
from public.collection_memberships m
join public.v_pages v on v.id = m.item_id;

-- ---------------------------------------------------------------------
-- App functions (all run with the caller's permissions)
-- ---------------------------------------------------------------------

-- Create a collection with the six default tabs.
create or replace function public.create_collection(
  p_name text, p_icon text default '📁', p_color text default '#115E59', p_description text default ''
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare v_id uuid; v_order double precision;
begin
  select coalesce(max(sort_order), 0) + 1 into v_order from collections;
  insert into collections(name, icon, color, description, sort_order)
  values (coalesce(nullif(trim(p_name), ''), 'Untitled collection'),
          coalesce(nullif(p_icon, ''), '📁'), coalesce(nullif(p_color, ''), '#115E59'),
          coalesce(p_description, ''), v_order)
  returning id into v_id;

  insert into collection_tabs(collection_id, name, kind, sort_order) values
    (v_id, 'Overview',      'overview',    0),
    (v_id, 'Notes & Pages', 'pages',       1),
    (v_id, 'Articles',      'articles',    2),
    (v_id, 'Files',         'files',       3),
    (v_id, 'Activities',    'activities',  4),
    (v_id, 'Connections',   'connections', 5);
  return v_id;
end $$;

-- First sign-in: create settings and the four empty starter collections.
create or replace function public.bootstrap_workspace() returns void
language plpgsql security invoker set search_path = public as $$
declare v_done timestamptz;
begin
  insert into user_settings(user_id) values (auth.uid()) on conflict (user_id) do nothing;
  select bootstrapped_at into v_done from user_settings where user_id = auth.uid() for update;
  if v_done is not null then return; end if;

  if not exists (select 1 from collections) then
    perform create_collection('Gene Therapy',   '🧬', '#0F766E', '');
    perform create_collection('Lab Automation', '🤖', '#2563EB', '');
    perform create_collection('Meeting Notes',  '🗓️', '#B45309', '');
    perform create_collection('Knowledge Hub',  '💡', '#7C6A9E', '');
  end if;
  update user_settings set bootstrapped_at = now() where user_id = auth.uid();
end $$;

-- Duplicate a collection's structure (settings, tabs, folders). Pages
-- are not copied: they stay saved once.
create or replace function public.duplicate_collection(p_id uuid) returns uuid
language plpgsql security invoker set search_path = public as $$
declare v_new uuid; v_id uuid; v_tabs jsonb := '{}'; v_folders jsonb := '{}'; r record;
begin
  insert into collections(name, description, icon, color, cover_url, default_view, sort_order)
  select left(name || ' (copy)', 200), description, icon, color, cover_url, default_view, sort_order + 0.5
  from collections where id = p_id
  returning id into v_new;
  if v_new is null then raise exception 'Collection not found'; end if;

  for r in select * from collection_tabs where collection_id = p_id order by sort_order loop
    insert into collection_tabs(collection_id, name, kind, icon, sort_order, is_hidden, view_mode)
    values (v_new, r.name, r.kind, r.icon, r.sort_order, r.is_hidden, r.view_mode)
    returning id into v_id;
    v_tabs := v_tabs || jsonb_build_object(r.id::text, v_id::text);
  end loop;

  for r in select * from folders where collection_id = p_id loop
    insert into folders(collection_id, tab_id, name, sort_order)
    values (v_new, (v_tabs ->> r.tab_id::text)::uuid, r.name, r.sort_order)
    returning id into v_id;
    v_folders := v_folders || jsonb_build_object(r.id::text, v_id::text);
  end loop;

  for r in select * from folders where collection_id = p_id and parent_id is not null loop
    update folders set parent_id = (v_folders ->> r.parent_id::text)::uuid
    where id = (v_folders ->> r.id::text)::uuid;
  end loop;
  return v_new;
end $$;

-- Delete a tab without losing anything: its pages and folders move to
-- another pages tab in the same collection.
create or replace function public.delete_collection_tab(p_tab uuid) returns void
language plpgsql security invoker set search_path = public as $$
declare v_col uuid; v_fallback uuid; v_has boolean;
begin
  select collection_id into v_col from collection_tabs where id = p_tab;
  if v_col is null then raise exception 'Tab not found'; end if;

  select id into v_fallback from collection_tabs
  where collection_id = v_col and id <> p_tab and kind in ('pages','custom')
  order by (kind = 'pages') desc, is_hidden, sort_order
  limit 1;

  v_has := exists (select 1 from collection_memberships where tab_id = p_tab)
        or exists (select 1 from folders where tab_id = p_tab);
  if v_has and v_fallback is null then
    raise exception 'This tab still holds pages and there is no other pages tab to move them to. Move them first, or hide the tab instead.';
  end if;
  if v_has then
    update collection_memberships set tab_id = v_fallback where tab_id = p_tab;
    update folders set tab_id = v_fallback where tab_id = p_tab;
  end if;
  delete from collection_tabs where id = p_tab;
end $$;

-- Pick the tab a page lands in when none is given.
create or replace function public.bk_default_tab(p_collection uuid) returns uuid
language sql stable security invoker set search_path = public as $$
  select id from collection_tabs
  where collection_id = p_collection and kind in ('pages','custom')
  order by (kind = 'pages') desc, is_hidden, sort_order
  limit 1
$$;

-- Create a page (with one "Notes" tab) and optionally place it.
create or replace function public.create_page(
  p_title text default 'Untitled', p_collection uuid default null, p_tab uuid default null,
  p_folder uuid default null, p_parent uuid default null,
  p_content jsonb default null, p_plain text default ''
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare v_id uuid; v_ptab uuid; v_order double precision;
begin
  insert into knowledge_items(item_type, title)
  values ('page', coalesce(nullif(trim(p_title), ''), 'Untitled'))
  returning id into v_id;

  if p_parent is not null then
    select coalesce(max(sort_order), 0) + 1 into v_order from pages where parent_page_id = p_parent;
  end if;
  insert into pages(id, parent_page_id, sort_order) values (v_id, p_parent, coalesce(v_order, 0));

  insert into page_tabs(page_id, name, sort_order) values (v_id, 'Notes', 0) returning id into v_ptab;
  if p_content is not null then
    insert into content_blocks(page_id, page_tab_id, content, plain_text)
    values (v_id, v_ptab, p_content, coalesce(p_plain, ''));
  end if;

  if p_collection is not null then
    perform place_item(v_id, p_collection, p_tab, p_folder);
  end if;
  return v_id;
end $$;

-- Put an item into a collection (or update where it sits there).
create or replace function public.place_item(
  p_item uuid, p_collection uuid, p_tab uuid default null, p_folder uuid default null
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare v_id uuid; v_order double precision;
begin
  select coalesce(max(sort_order), 0) + 1 into v_order
  from collection_memberships where collection_id = p_collection;

  insert into collection_memberships(item_id, collection_id, tab_id, folder_id, sort_order)
  values (p_item, p_collection, coalesce(p_tab, bk_default_tab(p_collection)), p_folder, v_order)
  on conflict (item_id, collection_id)
  do update set tab_id = excluded.tab_id, folder_id = excluded.folder_id
  returning id into v_id;
  return v_id;
end $$;

-- Move one placement to another collection / tab / folder.
create or replace function public.move_placement(
  p_placement uuid, p_collection uuid, p_tab uuid default null, p_folder uuid default null
) returns void
language plpgsql security invoker set search_path = public as $$
declare v_item uuid; v_from uuid;
begin
  select item_id, collection_id into v_item, v_from from collection_memberships where id = p_placement;
  if v_item is null then raise exception 'Placement not found'; end if;

  if p_collection <> v_from
     and exists (select 1 from collection_memberships where item_id = v_item and collection_id = p_collection) then
    -- Already in the target collection: just reposition it there.
    update collection_memberships
       set tab_id = coalesce(p_tab, bk_default_tab(p_collection)), folder_id = p_folder
     where item_id = v_item and collection_id = p_collection;
    delete from collection_memberships where id = p_placement;
  else
    update collection_memberships
       set collection_id = p_collection,
           tab_id = coalesce(p_tab, bk_default_tab(p_collection)),
           folder_id = p_folder,
           sort_order = case when p_collection = v_from then sort_order
                        else (select coalesce(max(sort_order), 0) + 1 from collection_memberships where collection_id = p_collection) end
     where id = p_placement;
  end if;
end $$;

-- Trash a page together with its sub-pages (one shared timestamp so
-- they can be restored together).
create or replace function public.trash_page(p_id uuid) returns void
language plpgsql security invoker set search_path = public as $$
declare v_ts timestamptz := now();
begin
  with recursive d(id) as (
    select p_id
    union
    select p.id from pages p join d on p.parent_page_id = d.id
  )
  update knowledge_items set deleted_at = v_ts
  where id in (select id from d) and deleted_at is null;
end $$;

create or replace function public.restore_page(p_id uuid) returns void
language plpgsql security invoker set search_path = public as $$
declare v_ts timestamptz; v_parent uuid;
begin
  select deleted_at into v_ts from knowledge_items where id = p_id;
  if v_ts is null then return; end if;

  with recursive d(id) as (
    select p_id
    union
    select p.id from pages p join d on p.parent_page_id = d.id
  )
  update knowledge_items set deleted_at = null
  where id in (select id from d) and deleted_at = v_ts;

  -- If its parent page is still in the trash, bring it back at top level.
  select parent_page_id into v_parent from pages where id = p_id;
  if v_parent is not null
     and exists (select 1 from knowledge_items where id = v_parent and deleted_at is not null) then
    update pages set parent_page_id = null where id = p_id;
  end if;
end $$;

-- Permanently delete a page and its sub-pages.
create or replace function public.purge_page(p_id uuid) returns void
language plpgsql security invoker set search_path = public as $$
begin
  with recursive d(id) as (
    select p_id
    union
    select p.id from pages p join d on p.parent_page_id = d.id
  )
  delete from knowledge_items where id in (select id from d);
end $$;

-- Permanently delete a collection. Pages that live ONLY in this
-- collection are deleted too; pages also saved elsewhere are kept.
create or replace function public.purge_collection(p_id uuid) returns void
language plpgsql security invoker set search_path = public as $$
begin
  with recursive roots as (
    select m.item_id as id from collection_memberships m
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

-- Keyword search across collections, page titles and page content.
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
  ) s
  order by 7 desc
  limit greatest(least(p_limit, 200), 1)
$$;

-- Only signed-in users may call the app functions.
do $$
declare f text;
begin
  foreach f in array array[
    'create_collection(text,text,text,text)', 'bootstrap_workspace()', 'duplicate_collection(uuid)',
    'delete_collection_tab(uuid)', 'bk_default_tab(uuid)',
    'create_page(text,uuid,uuid,uuid,uuid,jsonb,text)', 'place_item(uuid,uuid,uuid,uuid)',
    'move_placement(uuid,uuid,uuid,uuid)', 'trash_page(uuid)', 'restore_page(uuid)',
    'purge_page(uuid)', 'purge_collection(uuid)', 'search_all(text,int)'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- API access for signed-in users (row-level security still applies).
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
