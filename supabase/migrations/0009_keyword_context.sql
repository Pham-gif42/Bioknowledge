-- =====================================================================
-- BioKnowledge — 0009: where each keyword comes from
-- ---------------------------------------------------------------------
-- Each keyword on an item remembers its original place: the sentence it
-- was found in, the page (for PDFs) and which file to open. Maps and the
-- Keywords panel use this to jump straight back to that spot.
-- Adds columns only. Safe to run more than once.
-- =====================================================================
alter table public.item_keywords add column if not exists context text not null default '';
alter table public.item_keywords add column if not exists page_number integer;
alter table public.item_keywords add column if not exists anchor jsonb not null default '{}'::jsonb;
grant select, insert, update, delete on public.item_keywords to authenticated;
