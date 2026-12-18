# BioKnowledge — Architecture & Plan

This document covers steps 1–8 of the build instructions: architecture, schema, components, layouts, services and the phased plan.

## 1. Guiding decisions

| Decision | Choice | Why |
|---|---|---|
| Framework | **Next.js 15 (App Router) + TypeScript** | Spec’s recommended stack; server routes for AI keys later; Vercel-native |
| Styling | **Tailwind CSS v4** with CSS-variable design tokens | Light/dark from one set of tokens (`app/globals.css`) |
| Components | Small in-house kit (`components/ui.tsx`) + **Lucide** icons | shadcn-equivalent without a generator step; easy to restyle |
| Data | **Supabase** (Postgres, Auth, later Storage + pgvector) | One service for database, sign-in, files and vectors |
| Data fetching | **TanStack Query** in the browser, Supabase JS under RLS | Caching + refresh after every change; RLS is the security boundary |
| Editor | **Tiptap 2** (ProseMirror) | Extensible blocks; the Phase 6 block types plug in as extensions |
| Hosting | **Vercel** + GitHub | Push-to-deploy |

**Save once, access everywhere** is implemented by one table, `knowledge_items`. Every piece of information — a page now; an article, file, capture, work entry, meeting, AI conversation or map later — gets exactly one row there. Collections, tags, relationships and maps all point at that id. Nothing is copied to appear in two places.

## 2. System overview

```
Browser (Next.js client components)
  ├── TanStack Query cache
  ├── lib/api.ts  ──►  Supabase JS  ──►  PostgREST ──► Postgres (RLS on every table)
  │                                     └► RPC functions (create_page, move_placement, …)
  └── Tiptap editor  ──► autosave (800 ms) + local draft in localStorage

Next.js server
  ├── middleware.ts — refreshes the auth session, redirects signed-out users to /login
  ├── app/auth/callback — finishes email confirmation / email-link sign-in
  └── (Phase 5) app/api/ai/* — the only place the OpenAI key exists
```

## 3. Database schema

Implemented in `supabase/migrations/0001_phase1_foundation.sql` and `0002_phase2_capture_documents.sql`. Every table has `user_id` (defaults to the signed-in user) and an `own_rows` row-level-security policy.

### Phase 1 tables (built)

| Table | Purpose | Key relationships |
|---|---|---|
| `collections` | Customisable workspaces (name, icon, colour, cover, description, order, default view, archived/deleted) | — |
| `collection_tabs` | Each collection’s own tab configuration (`kind`: overview, pages, articles, files, activities, connections, custom; hidden; view mode) | → collections |
| `folders` | Optional nesting inside a tab | → collections, collection_tabs, self (`parent_id`) |
| `knowledge_items` | **Shared identity** for anything connectable: type, title, sensitivity, favourite, last opened, archived, deleted | — |
| `pages` | Page-specific fields: description, icon, cover, parent page (sub-pages) | 1:1 → knowledge_items |
| `page_tabs` | A page’s internal tabs | → pages |
| `content_blocks` | Tab content (Tiptap JSON + plain text for search); typed so later block kinds fit | → pages, page_tabs |
| `collection_memberships` | Puts an item in one **or many** collections, at a tab/folder position | → knowledge_items, collections, tabs, folders (unique item+collection) |
| `tags`, `item_tags` | Flexible classification (many-to-many) | → knowledge_items |
| `relationships` | Typed links between items; `origin` manual/ai and `status` approved/suggested keep AI suggestions distinct | → knowledge_items ×2 |
| `user_settings` | Theme, display name, dashboard layout, collection layout | → auth.users |

Views (`security_invoker`, so RLS still applies): `v_pages` (item + page) and `v_placements` (membership + page).

Functions (all `security invoker`): `bootstrap_workspace`, `create_collection`, `duplicate_collection`, `delete_collection_tab`, `create_page`, `place_item`, `move_placement`, `trash_page`, `restore_page`, `purge_page`, `purge_collection`, `search_all`.

Safety rules built into the schema:
- Deleting a **folder** moves its pages and sub-folders up (foreign keys `on delete set null`).
- Deleting a **tab** moves its pages/folders to another pages tab, or refuses if there is none.
- Trashing a page trashes its sub-pages with the same timestamp so they restore together.
- Permanently deleting a **collection** deletes only pages that live nowhere else.
- “Last modified” changes when content changes — not when you open or favourite a page.

### Later-phase tables (planned)

| Phase | Tables |
|---|---|
| 2 ✅ | `articles` (1:1 knowledge_items: authors, journal, DOI, abstract, URL, reading status, notes fields, PDF link), `files` (1:1: storage path, mime, size, page count, extracted text with `[Page N]` markers, text status), `annotations` (file, page number, normalised rectangles, colour, quote, note), `captured_items` (original content kept separately; status; result item), private Storage bucket `files` with per-user folders |
| 3 | `work_entries` (1:1: date, type, objective, progress, findings, decisions, status, custom fields jsonb), `activity_types`, `meeting_records` (1:1: participants, transcript, decisions), `action_items` |
| 4 | `relationship_types`, `knowledge_maps` (1:1), `map_nodes` (map, item, x, y, colour, size), `map_settings` (layout, filters jsonb) |
| 5 | `ai_conversations` (1:1), `ai_messages` (role, content, citations jsonb, context jsonb), `document_chunks` (item, page number, text), `embeddings` (pgvector) |
| 6 | `version_history` (item, tab, snapshot jsonb), `templates` |

All new entity types get a `knowledge_items` row first, so they are immediately linkable, taggable, placeable in collections and searchable.

## 4. Component structure

```
app/layout.tsx                 Root: theme bootstrap script, Providers (TanStack Query)
app/(app)/layout.tsx           AppShell (needs Supabase config) — sign-in protected by middleware
components/shell/
  AppShell.tsx                 Three-panel frame, first-run bootstrap, online/offline state
  Sidebar.tsx                  Workspace / My Collections (from DB) / System; collapsible; drawer on small screens
  Topbar.tsx                   Global search, save-status pill, Quick Capture
components/dashboard/Dashboard Quick actions, collection cards/list, customisable widgets
components/collections/
  CollectionView.tsx           Header, tab bar (+ Add tab, tab menus), Manage tabs
  OverviewTab.tsx              Recent pages, stats, tab links
  PagesTab.tsx                 Folders + pages, breadcrumbs, view switcher, page/folder menus
components/pages/
  PageView.tsx                 Title/description, page tabs, editor, sub-pages, toolbar, full-screen
  PageEditor.tsx               Tiptap editor, toolbar, autosave, draft recovery
  PageInfoPanel.tsx            Right panel: dates, collections, sensitivity, later-phase slots
  PageViews.tsx                List · Cards · Table · Folders · Timeline · Gallery renderers
  TagRow.tsx                   Tag chips with autocomplete
components/DialogHost.tsx      Prompt, confirm, collection editor, quick note, move dialog, toasts
components/ui.tsx              Button, Input, Modal, Menu, Segmented, EmptyState, PhaseBadge…
lib/api.ts                     Every database call (one place to change data logic)
lib/hooks.ts                   Query hooks + useAction (run → refresh → toast)
lib/store.ts                   Tiny global stores: save status, toasts, dialogs, nav drawer
```

## 5. Layouts

- **Desktop (≥1024 px):** left sidebar (collapsible to icons) · central workspace · right details panel on pages (toggle; open by default ≥1280 px).
- **iPad portrait / phone:** sidebar becomes a drawer (menu button); details panel slides over; dialogs become bottom sheets; all controls are ≥32 px touch targets and every reorder action has a button (no drag-only interactions).
- **Full-screen** mode on pages hides everything except the writing surface.

## 6. External services and dependencies

| Service | Phase | Notes |
|---|---|---|
| Supabase (Postgres, Auth) | 1 | Free tier is enough to start |
| Vercel | 1 | Hobby tier |
| Supabase Storage | 2 | Private bucket, signed URLs |
| Crossref / OpenAlex APIs | 2 | Article metadata by DOI; no key needed (add a contact email) |
| PDF.js via react-pdf | 2 ✅ | In-app PDF reader; worker loaded from unpkg at the matching version |
| Crossref / OpenAlex | 2 ✅ | Called from the browser; `/api/metadata` reads public page heads server-side with private-address blocking |
| React Flow (@xyflow/react) | 4 ✅ | Knowledge maps; layouts are built in (`lib/layout.ts`), no Dagre/ELK needed |
| OpenAI Responses + Embeddings API, pgvector | 5 ✅ | Called with `fetch` from `lib/ai/server.ts` (no SDK); web search via the Responses `web_search` tool; key in Vercel server env only |
| Web search | 5 ✅ | OpenAI web search tool, only in Web / Combined modes |
| Recharts, Mermaid, KaTeX | 6 | Chart, diagram and formula blocks |

## 7. Phased implementation plan

| Phase | Scope | “Done” means |
|---|---|---|
| **1 — Foundation** ✅ | Layout, auth, schema, dashboard, dynamic collections, custom tabs, folders, pages with tabs, rich-text editor, autosave, search (keyword), archive & trash, settings, JSON export | Create, edit, move, delete and restore information; data survives reloads and devices |
| **2 — Capture & documents** ✅ | Capture Inbox, URL/DOI capture, file uploads, Articles & Files library, PDF reader with highlights, annotations, collection links | The same file appears in several collections without duplication |
| **3 — Work** ✅ | Work Journal views, entry templates, meeting template, follow-up actions, calendar/timeline | Work entries reference existing knowledge and files |
| **4 — Knowledge Map** ✅ | Relationships, backlinks panel, React Flow maps, source picker, layouts, filters, saved maps | Removing a node never deletes the original |
| **5 — AI** ✅ | Server AI routes, context picker, extraction + chunking, embeddings, cited answers, AI-assisted capture, suggested links, save answers | Assistant uses only the selected, authorised context |
| 6 — Advanced | Slash menu & advanced blocks, charts/diagrams/formulas, sandboxed HTML, semantic global search, version history, import/restore, PDF & Markdown export, performance | — |


## Keywords, Knowledge Highlights and keyword maps (no AI)

- `lib/keywords/extract.ts` — pure keyword extraction (TF-IDF, phrases, boosts, dictionary/synonyms). Runs in the browser.
- `lib/knowledge.ts` — keyword dictionary, item keywords, local text index (`item_text_index`), suggestions, keyword-based connection suggestions, Knowledge Highlights.
- `lib/graph.ts` — pure “what does this map show” builder: content modes, keyword nodes, every edge with a reason. Unit-tested.
- `lib/layout.ts` — layouts plus `resolveOverlaps` / `arrange` (pinned nodes stay put).
- Tables: `keywords`, `keyword_synonyms`, `item_keywords`, `item_text_index`, `knowledge_highlights` (+ `knowledge_items.item_type = 'highlight'`), `connection_decisions`, `map_edges`; `map_nodes` gained `kind`, `keyword_id`, `label`, `note`, `pinned`, `hidden`, `origin`.
- Shared keywords are only ever *suggestions*; approving one creates a normal relationship with `origin = 'keyword'` and the reason stored.
