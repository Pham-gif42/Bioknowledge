# BioKnowledge

A connected workspace for scientific research, daily work and continuous learning — collections, pages with their own tabs, a rich-text editor, and (in later phases) a capture inbox, article & PDF library, work journal, knowledge maps and a source-citing AI assistant.

**Status: Phases 1–5 built** (foundation; capture & documents; work journal; knowledge map; AI). See [`docs/CHECKLIST.md`](docs/CHECKLIST.md) for exactly what works today and what each later phase adds. Features that are planned but not built are visibly labelled with a “Phase N” badge and are not clickable.

| Document | What it covers |
|---|---|
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Architecture, database schema, component structure, services, phased plan |
| [`docs/CHECKLIST.md`](docs/CHECKLIST.md) | Development checklist and the Phase 1 test script |
| [`docs/EXTENDING.md`](docs/EXTENDING.md) | How to add tabs, item types, widgets and new phases |

---

## 1. What you need

- A **GitHub** account (to hold the code).
- A **Supabase** account — a new, free project is fine. This is the database, sign-in and (later) file storage.
- A **Vercel** account — free “Hobby” plan is fine. This runs the website. Sign in to Vercel *with GitHub*.
- Only for running on your own computer: **Node.js 20 or newer** (https://nodejs.org).

> GitHub Pages cannot host this version: it is a Next.js app with server-side sign-in, which needs Vercel (or a similar host).

## 2. Set up Supabase (about 10 minutes)

1. Go to https://supabase.com → **New project**. Pick a name (e.g. `bioknowledge`), a strong database password (store it in your password manager), and the region closest to you.
2. When the project is ready: **SQL Editor → New query**. Run each file in `supabase/migrations/` **in number order** — copy all of it, paste, press **Run**, wait for “Success”, then the next:
   - `0001_phase1_foundation.sql`
   - `0002_phase2_capture_documents.sql` (also creates the private `files` storage bucket)
   - `0003_api_access_grants.sql` (lets the app reach the tables)
   - `0004_phase3_work_journal.sql`
   - `0005_phase4_knowledge_map.sql`
   - `0006_phase5_ai.sql` (enables pgvector for semantic search)
   - `0007_article_highlights.sql` (highlights and notes on an article's abstract)
   - `0008_keywords_highlights_maps.sql` (keywords, Knowledge Highlights, keyword-based maps)
   - `0009_keyword_context.sql` (each keyword remembers its sentence and page)
   Each file is safe to run again.
3. **Project Settings → API** (or **Connect**). Copy:
   - the **Project URL** → this is `NEXT_PUBLIC_SUPABASE_URL`
   - the **publishable** key (older projects: **anon public** key) → this is `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   Never use the `service_role` / secret key in this app.
4. **Authentication → URL Configuration** (do this after step 3 of the Vercel section, once you know your web address):
   - **Site URL**: `https://YOUR-APP.vercel.app`
   - **Redirect URLs**: add `https://YOUR-APP.vercel.app/auth/callback` and `http://localhost:3000/auth/callback`
5. Optional — **Authentication → Sign In / Providers → Email**: “Confirm email” is on by default (you click a link in an email the first time you create your account). Leave it on unless you have a reason to change it.

## 3. Put it online with Vercel (no installation needed)

1. Upload this project to a GitHub repository (a new repo, or a new branch of your existing `Bioknowledge` repo).
2. In Vercel: **Add New… → Project → Import** that repository. Framework preset: **Next.js** (detected automatically).
3. Before pressing Deploy, open **Environment Variables** and add the two values from Supabase step 3:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
4. Press **Deploy**. When it finishes, open the address Vercel gives you, then finish Supabase step 4 with that address.
5. Open the site → **Create account** → confirm the email → you land on the dashboard with four empty collections.

Every time you push a change to GitHub, Vercel redeploys automatically.

### Turning on AI (Phase 5)

1. Create an API key at https://platform.openai.com → **API keys**. Add billing and set a **monthly spending limit**.
2. Vercel → your project → **Settings → Environment Variables** → add `OPENAI_API_KEY` (Production and Preview). Do **not** prefix it with `NEXT_PUBLIC_` — it must stay on the server.
3. Optional: `OPENAI_MODEL` (default `gpt-5-mini`) and `OPENAI_EMBEDDING_MODEL` (default `text-embedding-3-small`).
4. **Deployments → ⋯ → Redeploy**. Then in the app: Settings → AI → **Index my library**.

**On iPad:** open the site in Safari → Share → **Add to Home Screen** for an app icon.

## 4. Run it on your own computer (optional)

```bash
npm install
cp .env.example .env.local      # then paste your two Supabase values into .env.local
npm run dev                      # open http://localhost:3000
```

Other commands:

```bash
npm run typecheck   # TypeScript check
npm run build       # production build (the same thing Vercel runs)
npm start           # serve the production build locally
```

## 5. Testing

Phase 1 is verified with a manual acceptance script — 20 short steps covering create, edit, move, delete and restore. It is in [`docs/CHECKLIST.md`](docs/CHECKLIST.md#phase-1-test-script). Run it after each deployment that changes Phase 1 behaviour.

The database layer (security isolation between users, trash/restore, safe deletes, multi-collection pages) was tested against PostgreSQL 16 while building; the steps are in `docs/CHECKLIST.md` under “Database checks”.

## 6. Project layout

```
app/                     Pages (Next.js App Router)
  (app)/                 Everything behind sign-in, wrapped in the app shell
  login/, auth/callback/ Sign-in screens
components/              UI: shell, dashboard, collections, pages, dialogs
lib/                     api.ts (all database calls), hooks.ts, types.ts, store.ts
supabase/migrations/     Database schema — run in order in the SQL Editor
docs/                    Architecture, checklist, extension guide
middleware.ts            Keeps the session fresh and protects every page
```

## 7. Security in one paragraph

Every table has row-level security: the database itself refuses to show or change rows that belong to another account, even if the app had a bug. The browser only ever holds the public (publishable) key. Later AI keys will live only on the server. Pages carry a sensitivity level (Public / Personal / Confidential / Restricted); Restricted content will never be sent to an AI service without explicit approval. Don’t store employer-confidential material unless you are allowed to.
