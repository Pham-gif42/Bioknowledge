-- =====================================================================
-- BioKnowledge — Migration 0003: give signed-in users API access
--
-- Newer Supabase projects no longer expose new tables to the API
-- automatically. Without these grants the app shows
-- "permission denied for table …". Row-level security still applies:
-- each user only ever sees their own rows. Safe to run more than once.
-- =====================================================================

grant usage on schema public to authenticated;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- Tables, views and functions added by future migrations get the same access.
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
alter default privileges in schema public grant execute on functions to authenticated;

-- Signed-out visitors get nothing.
revoke all on all tables in schema public from anon;
