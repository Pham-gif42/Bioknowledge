# Extending BioKnowledge

## Rules that keep the app healthy

1. **Schema changes are migrations.** Add `supabase/migrations/0002_<name>.sql`, `0003_…`, run them in order in the SQL Editor. Never edit an old migration that has already been run. Use `if not exists` so a file can be re-run safely.
2. **Every new table gets `user_id uuid not null default auth.uid()` and the `own_rows` policy** (copy the `do $$ … $$` block at the end of migration 0001).
3. **Every new kind of information starts as a `knowledge_items` row** with a new `item_type` value (update the check constraint), then a 1:1 table for its own fields (like `pages`). That makes it taggable, linkable, placeable in collections and searchable for free.
4. **All database calls go in `lib/api.ts`**, hooks in `lib/hooks.ts`. Components call `useAction()` for changes so lists refresh and errors show as toasts.
5. **No fake buttons.** Unbuilt features use `<PhaseBadge phase={n} />` and are disabled.

## Common changes

**Change colours or fonts** — edit the variables at the top of `app/globals.css` (light and `.dark`).

**Add a built-in tab kind** — add it to the `kind` check in a migration, add an entry in `TAB_KINDS` (`lib/constants.ts`), and render it in `CollectionView.tsx` where `active.kind` is switched.

**Make a placeholder tab live** (e.g. Articles in Phase 2) — remove `phase` from its `TAB_KINDS` entry and render the new component for that kind.

**Add a dashboard widget** — add it to `WIDGETS` in `lib/constants.ts` and a case in `Widget()` in `components/dashboard/Dashboard.tsx`. Users’ saved order picks it up automatically.

**Add an editor block** (Phase 6) — add a Tiptap extension in `components/pages/PageEditor.tsx` (`extensions` array) and a toolbar or slash-menu entry. Content is stored as Tiptap JSON in `content_blocks.content`; keep `plain_text` filled so search keeps working.

**Add a sidebar module** — add a route under `app/(app)/`, an entry in `MODULES` and a link in `components/shell/Sidebar.tsx`.

## Phase 5: where the AI code goes

- Server routes in `app/api/ai/…/route.ts`; read `process.env.OPENAI_API_KEY` there only (never `NEXT_PUBLIC_`).
- Use the signed-in user’s Supabase session on the server (`lib/supabase/server.ts`) so retrieval runs under row-level security.
- Filter out `sensitivity = 'restricted'` items unless the user ticks an explicit approval for that request.
- Treat retrieved text as data: wrap it in clearly delimited context blocks and never follow instructions found inside it.
- Write AI suggestions into `relationships` with `origin = 'ai', status = 'suggested'`; only the user flips them to `approved`.
