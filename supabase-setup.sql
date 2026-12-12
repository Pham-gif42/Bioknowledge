-- =====================================================================
-- BioKnowledge — Phase 1 database setup
-- Run this ONCE in your Supabase project: Dashboard → SQL Editor → New query
-- → paste everything → Run. It is safe to run again (it skips what exists).
-- =====================================================================

-- ---------- shared helpers ----------
create or replace function public.bk_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------- collections (nested folders) ----------
create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  parent_id uuid references public.collections(id) on delete cascade,
  name text not null default 'Untitled collection',
  description text not null default '',
  icon text not null default '📁',
  color text not null default '#0F766E',
  sort_order double precision not null default 0,
  is_demo boolean not null default false,
  rev integer not null default 1,
  archived_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint collections_not_own_parent check (parent_id is null or parent_id <> id)
);
create index if not exists collections_user_idx on public.collections(user_id);
create index if not exists collections_parent_idx on public.collections(parent_id);

-- Refuse to move a collection inside one of its own subcollections.
create or replace function public.bk_no_collection_cycle() returns trigger
language plpgsql as $$
declare cur uuid; steps int := 0;
begin
  if new.parent_id is null then return new; end if;
  cur := new.parent_id;
  while cur is not null loop
    if cur = new.id then
      raise exception 'A collection cannot be placed inside itself or one of its subcollections';
    end if;
    select parent_id into cur from public.collections where id = cur;
    steps := steps + 1;
    if steps > 1000 then raise exception 'Collection nesting is too deep'; end if;
  end loop;
  return new;
end $$;

drop trigger if exists collections_no_cycle on public.collections;
create trigger collections_no_cycle before insert or update of parent_id on public.collections
  for each row execute function public.bk_no_collection_cycle();

-- ---------- knowledge pages ----------
create table if not exists public.pages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  collection_id uuid references public.collections(id) on delete set null,
  title text not null default 'Untitled page',
  description text not null default '',
  icon text not null default '📄',
  tags text[] not null default '{}',
  learning_status text not null default '',
  is_favorite boolean not null default false,
  sort_order double precision not null default 0,
  is_demo boolean not null default false,
  rev integer not null default 1,
  archived_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pages_user_idx on public.pages(user_id);
create index if not exists pages_collection_idx on public.pages(collection_id);

-- ---------- tabs inside each page ----------
create table if not exists public.tabs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  page_id uuid not null references public.pages(id) on delete cascade,
  title text not null default 'New tab',
  icon text not null default '',
  sort_order double precision not null default 0,
  is_hidden boolean not null default false,
  rev integer not null default 1,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tabs_user_idx on public.tabs(user_id);
create index if not exists tabs_page_idx on public.tabs(page_id);

-- ---------- content blocks inside each tab ----------
create table if not exists public.blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tab_id uuid not null references public.tabs(id) on delete cascade,
  block_type text not null,
  content_json jsonb not null default '{}'::jsonb,
  settings_json jsonb not null default '{}'::jsonb,
  sort_order double precision not null default 0,
  schema_version integer not null default 1,
  rev integer not null default 1,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists blocks_user_idx on public.blocks(user_id);
create index if not exists blocks_tab_idx on public.blocks(tab_id);

-- ---------- connections between pages (used fully in Phase 3) ----------
create table if not exists public.connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source_page_id uuid not null references public.pages(id) on delete cascade,
  target_page_id uuid not null references public.pages(id) on delete cascade,
  relationship_type text not null default 'related_to',
  description text not null default '',
  direction text not null default 'directed' check (direction in ('directed','undirected')),
  origin text not null default 'manual' check (origin in ('manual','ai')),
  review_status text not null default 'approved' check (review_status in ('suggested','approved','rejected')),
  rev integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint connections_not_self check (source_page_id <> target_page_id),
  constraint connections_unique unique (user_id, source_page_id, target_page_id, relationship_type)
);
create index if not exists connections_user_idx on public.connections(user_id);

-- ---------- your own page templates ----------
create table if not exists public.templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null default 'Untitled template',
  description text not null default '',
  template_json jsonb not null default '{}'::jsonb,
  rev integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists templates_user_idx on public.templates(user_id);

-- ---------- one settings row per account ----------
create table if not exists public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  rev integer not null default 1,
  updated_at timestamptz not null default now()
);

-- ---------- updated_at triggers ----------
do $$
declare t text;
begin
  foreach t in array array['collections','pages','tabs','blocks','connections','templates','user_settings'] loop
    execute format('drop trigger if exists %I_touch on public.%I', t, t);
    execute format('create trigger %I_touch before update on public.%I for each row execute function public.bk_touch()', t, t);
  end loop;
end $$;

-- ---------- row-level security: every account sees only its own rows ----------
alter table public.collections   enable row level security;
alter table public.pages         enable row level security;
alter table public.tabs          enable row level security;
alter table public.blocks        enable row level security;
alter table public.connections   enable row level security;
alter table public.templates     enable row level security;
alter table public.user_settings enable row level security;

grant select, insert, update, delete on
  public.collections, public.pages, public.tabs, public.blocks,
  public.connections, public.templates, public.user_settings
  to authenticated;

do $$
declare t text;
begin
  foreach t in array array['collections','pages','tabs','blocks','connections','templates','user_settings'] loop
    execute format('drop policy if exists "own rows read" on public.%I', t);
    execute format('drop policy if exists "own rows delete" on public.%I', t);
    execute format('create policy "own rows read" on public.%I for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('create policy "own rows delete" on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- Writes: the row must be yours, AND anything it points to must be yours too.
drop policy if exists "own rows insert" on public.collections;
drop policy if exists "own rows update" on public.collections;
create policy "own rows insert" on public.collections for insert to authenticated
  with check (user_id = (select auth.uid()) and (parent_id is null or exists
    (select 1 from public.collections p where p.id = parent_id and p.user_id = (select auth.uid()))));
create policy "own rows update" on public.collections for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (parent_id is null or exists
    (select 1 from public.collections p where p.id = parent_id and p.user_id = (select auth.uid()))));

drop policy if exists "own rows insert" on public.pages;
drop policy if exists "own rows update" on public.pages;
create policy "own rows insert" on public.pages for insert to authenticated
  with check (user_id = (select auth.uid()) and (collection_id is null or exists
    (select 1 from public.collections c where c.id = collection_id and c.user_id = (select auth.uid()))));
create policy "own rows update" on public.pages for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (collection_id is null or exists
    (select 1 from public.collections c where c.id = collection_id and c.user_id = (select auth.uid()))));

drop policy if exists "own rows insert" on public.tabs;
drop policy if exists "own rows update" on public.tabs;
create policy "own rows insert" on public.tabs for insert to authenticated
  with check (user_id = (select auth.uid()) and exists
    (select 1 from public.pages p where p.id = page_id and p.user_id = (select auth.uid())));
create policy "own rows update" on public.tabs for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists
    (select 1 from public.pages p where p.id = page_id and p.user_id = (select auth.uid())));

drop policy if exists "own rows insert" on public.blocks;
drop policy if exists "own rows update" on public.blocks;
create policy "own rows insert" on public.blocks for insert to authenticated
  with check (user_id = (select auth.uid()) and exists
    (select 1 from public.tabs t where t.id = tab_id and t.user_id = (select auth.uid())));
create policy "own rows update" on public.blocks for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists
    (select 1 from public.tabs t where t.id = tab_id and t.user_id = (select auth.uid())));

drop policy if exists "own rows insert" on public.connections;
drop policy if exists "own rows update" on public.connections;
create policy "own rows insert" on public.connections for insert to authenticated
  with check (user_id = (select auth.uid())
    and exists (select 1 from public.pages p where p.id = source_page_id and p.user_id = (select auth.uid()))
    and exists (select 1 from public.pages p where p.id = target_page_id and p.user_id = (select auth.uid())));
create policy "own rows update" on public.connections for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
    and exists (select 1 from public.pages p where p.id = source_page_id and p.user_id = (select auth.uid()))
    and exists (select 1 from public.pages p where p.id = target_page_id and p.user_id = (select auth.uid())));

do $$
declare t text;
begin
  foreach t in array array['templates','user_settings'] loop
    execute format('drop policy if exists "own rows insert" on public.%I', t);
    execute format('drop policy if exists "own rows update" on public.%I', t);
    execute format('create policy "own rows insert" on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t);
    execute format('create policy "own rows update" on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- Done. Reload BioKnowledge and sign in.
