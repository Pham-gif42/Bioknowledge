-- =====================================================================
-- BioKnowledge — 0007: highlights and notes on an article's own text
-- ---------------------------------------------------------------------
-- Until now highlights could only live on a PDF page. This lets the
-- article reader window highlight the abstract (or any text shown for
-- the article) even when no PDF is attached.
-- Safe to run more than once.
-- =====================================================================

alter table public.annotations alter column file_id drop not null;
alter table public.annotations add column if not exists article_id uuid references public.articles(id) on delete cascade;
-- Character positions in the highlighted text (used when there is no PDF page).
alter table public.annotations add column if not exists text_field text not null default '';
alter table public.annotations add column if not exists text_start integer;
alter table public.annotations add column if not exists text_end integer;

alter table public.annotations drop constraint if exists annotations_target_chk;
alter table public.annotations add constraint annotations_target_chk
  check (file_id is not null or article_id is not null);

create index if not exists annotations_article_idx on public.annotations(article_id);

-- Bump the parent item's "last modified" for both kinds of highlight.
create or replace function public.bk_touch_parent_item() returns trigger
language plpgsql as $$
declare v_id uuid;
begin
  -- (Separate branches: PL/pgSQL checks every field named in one expression.)
  if tg_table_name = 'content_blocks' then
    v_id := new.page_id;
  elsif tg_table_name = 'annotations' then
    v_id := coalesce(new.file_id, new.article_id);
  else
    v_id := new.id;
  end if;
  update public.knowledge_items set updated_at = now() where id = v_id;
  return new;
end $$;

grant select, insert, update, delete on public.annotations to authenticated;
