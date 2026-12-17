# Development checklist

Update this file at the end of every phase.

## Phase 1 — Core foundation ✅ (built December 2026)

- [x] Application layout: collapsible sidebar (Workspace / My Collections / System), top bar with global search, save status and Quick Capture, right details panel on pages
- [x] Authentication: email + password, sign-up with email confirmation, email-link sign-in, sign-out, protected routes
- [x] Database: migration `0001` with row-level security on every table
- [x] First sign-in creates four **empty** collections: Gene Therapy, Lab Automation, Meeting Notes, Knowledge Hub
- [x] Home dashboard: quick actions (live ones work; later ones labelled), collection cards/list toggle, widgets with show/hide/reorder
- [x] Collections from the database: create, rename, icon, colour, cover image (URL), description, reorder, duplicate structure, archive, trash, restore, delete permanently
- [x] Collection tabs per collection: six defaults, add, rename, hide/show, reorder, duplicate (settings), delete without losing pages
- [x] Optional folders (nested), breadcrumbs, delete keeps contents
- [x] Six display formats per tab: list, cards, table, folders (tree), timeline, gallery
- [x] Pages: title, description, icon, cover, created/modified dates, tags, favourite, sensitivity, internal tabs (add, rename, reorder, delete), sub-pages
- [x] Rich-text editor: headings, bold/italic/strike, code, links, bullet/numbered lists, checklists, quotes, code blocks, dividers, undo/redo, reading vs editing mode, full screen
- [x] Autosave with status pill; local draft kept until the server confirms; draft recovery banner; offline indicator
- [x] One page in many collections (“Also add to collection”); move between collections/tabs/folders; reorder
- [x] Keyword search across collections, page titles and page content
- [x] Archive & Trash with restore and permanent delete; empty trash
- [x] Settings: display name, theme (light/dark/system), collection order and management; Data & Backup JSON export
- [x] Placeholder screens for Capture Inbox, Articles & Files, Work Journal, Knowledge Map, Ask AI — clearly labelled with their phase, nothing pretends to work

Known limits in Phase 1 (by design, scheduled later): cover images are URLs (upload in Phase 2); no drag-and-drop reordering (buttons instead — works on touch); no slash-command menu or advanced blocks (Phase 6); no version history or restore-from-file (Phase 6); search is keyword only (semantic in Phase 5/6).

### Phase 1 test script

Run on the deployed site. Each line is one check.

1. Create an account → confirm email → sign in. Dashboard shows four empty collections.
2. Sign out and in again → same collections.
3. **New collection** “CRISPR delivery”, choose icon, colour and description → it appears in the sidebar and dashboard.
4. Edit it: rename, change colour, paste an https image URL as cover → header updates.
5. In its **Notes & Pages** tab: **Folder** “Vectors” → open it → **New page** → title “AAV serotypes”.
6. Type a few paragraphs with a heading, a checklist and a link. Watch the pill go *Unsaved → Saving → Saved*.
7. Reload the browser → text is still there.
8. Add a page tab “Methods”, write in it, switch tabs → each tab keeps its own text. Rename and reorder tabs.
9. Add tags “AAV” and “capsid”; star the page; set sensitivity to Confidential.
10. Page menu → **Add to collection…** → Gene Therapy. Open Gene Therapy → the same page is listed. Edit it there → the change shows in both places.
11. Page menu → **Move to…** another tab or folder → it moves; the other collection is untouched.
12. **Add tab** “Protocols” in the collection; hide it; show it via **Manage tabs**; move it left/right; delete it → its pages move to Notes & Pages.
13. Switch the tab view through List, Cards, Table, Folders, Timeline and Gallery.
14. Search for a word you typed in step 6 → result opens the page.
15. **Move to trash** the page → gone from collections; appears in Archive & Trash → **Restore** → back where it was.
16. Archive a collection → hidden from sidebar → unarchive from Archive & Trash.
17. Move a collection to the trash → **Delete permanently** → pages that were also in Gene Therapy survive there.
18. Settings → Dark theme → reload → still dark. Customize dashboard widgets (hide one, reorder) → reload → kept.
19. Data & Backup → **Download backup** → a JSON file with your data downloads.
20. Open the site on a second device (e.g. iPad), sign in → everything from above is there. Turn on airplane mode, type → pill says *Offline*; reconnect → *Saved*.

### Database checks (done during the build)

Run against PostgreSQL 16 with stubbed Supabase auth: migration applies cleanly twice; bootstrap is idempotent and creates 4 collections × 6 tabs; page creation lands in the default pages tab; keyword search finds content; a page can be in two collections; trash/restore cascades to sub-pages; duplicate copies 6 tabs; deleting a tab moves its pages; moving into a collection that already holds the page merges; opening or favouriting does not change “last modified”; a second user sees 0 rows and 0 search results from the first; purging a collection keeps pages saved elsewhere.

## Phase 2 — Capture and document management ☐
- [ ] Migration 0002: articles, files, annotations, captured_items; private storage bucket + policies
- [ ] Capture Inbox (statuses, batch move, filters)
- [ ] URL and DOI capture (Crossref / OpenAlex), manual entry fallback
- [ ] File uploads with validation and previews; cover image upload
- [ ] Articles & Files library + Articles / Files collection tabs go live
- [ ] PDF reader (PDF.js): thumbnails, outline, search, highlights, page-linked notes, OCR notice
- [ ] Verify: one file linked to several collections without duplication

## Phase 3 — Professional work ☐
## Phase 4 — Knowledge Map ☐
## Phase 5 — AI integration ☐
## Phase 6 — Advanced functionality ☐
