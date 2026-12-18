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

## Phase 2 — Capture and document management ✅ (built December 2026)

Requires running `supabase/migrations/0002_phase2_capture_documents.sql` once in the Supabase SQL Editor.

- [x] Migration 0002: `files`, `articles`, `annotations`, `captured_items`, private storage bucket `files` with per-user folder policies
- [x] Also fixes a Phase 1 database bug: changing a page’s description, icon or cover failed
- [x] Capture dialog (top bar + sidebar): 12 source types incl. ChatGPT/Claude conversations (paste or import file), DOI/article, web content, files, images, meeting transcripts, work updates, video links, HTML; title, URL, text, drag-and-drop file, personal notes, tags, destination; Save to Inbox / Save to collection; “Process with AI” labelled Phase 5
- [x] Capture Inbox: Unprocessed / Under review / Organized / Archived, filter by text and source, batch select → organise, review, archive; detail view keeps the original untouched
- [x] Organising: text → knowledge page (with source link and personal notes), article/DOI → article (metadata looked up), file → linked to the collection; tags carried over; result linked back from the capture
- [x] Article capture by DOI (Crossref, OpenAlex fallback), by link (server reads only the public page head; private-network addresses blocked), by PDF (DOI found in the text), or manual; review-and-edit step before saving; duplicate DOIs open the existing article
- [x] Article workspace: metadata, DOI / source links, reading status, abstract, PDF attach / read, personal notes, key findings, limitations, open questions (autosave), highlights from the PDF, collections, tags; AI summary / related / work links labelled with their phase
- [x] Articles & Files library: filters by text (title/author/journal/DOI), reading status, collection, tag, year; sort; files filtered by type and collection
- [x] File uploads (PDF, Word, Excel, PowerPoint, CSV/TSV, text, Markdown, JSON, HTML, images; 50 MB), validation, private storage, rename, replace (keeps links), download, re-index, archive, trash, permanent delete removes the stored original
- [x] Previews: images, text/Markdown/JSON, CSV table, HTML in a fully sandboxed frame; Office files download (preview later)
- [x] PDF reader: thumbnails, outline, in-document search with highlighted matches, page navigation (buttons, number, ← →), zoom, full screen, text selection, 4 highlight colours, notes, highlight list, document notes, details panel; scanned PDFs flagged as needing OCR
- [x] From a PDF selection: highlight, note, create a new knowledge page, or append to an existing page — both keep the quote, file name, page number and a link back to that page
- [x] PDF text extracted with page markers and included in global search
- [x] Collection tabs **Articles** and **Files** are live: link existing, add/upload new, remove link (item stays in the library)
- [x] Dashboard: Upload a PDF, Capture an article, Capture AI conversation quick actions; widgets for recent captures, recent uploads, articles to read; collection cards count articles & files
- [x] Search, Archive & Trash and backup export cover the new item types

Known limits (scheduled later): OCR for scanned PDFs; Office file previews and text extraction; cover image upload; AI processing (Phase 5).

### Phase 2 test script

1. Run migration 0002 in Supabase → “Success”.
2. Top bar **Capture** → “ChatGPT conversation” → paste some text → **Save to Inbox**. It appears under Unprocessed.
3. Open it → **Organise** → choose Gene Therapy → a page opens containing the original text. The capture now shows under Organized with a link to the page.
4. **Articles & Files → Add article → DOI** `10.1038/s41586-020-2649-2` → Look up → details fill in → link to Gene Therapy → Save.
5. Add the same DOI again → it says it’s already in your library and opens the existing one.
6. On the article: change reading status, type notes and key findings, reload → kept.
7. **Upload PDF** on the article (any paper PDF) → **Read PDF**.
8. In the reader: open thumbnails and outline, search a word, zoom, full screen.
9. Select a sentence → yellow highlight → it appears in Highlights. Select another → **Note**.
10. Select text → **New page** → a page opens with the quote and “— file, p. N” linking back.
11. Select text → **Add to page** → pick an existing page → the quote is appended there.
12. Global search for a word that is only inside the PDF → result “Files & PDF text” opens it.
13. Gene Therapy → **Articles** tab shows the article; **Files** tab → Upload a CSV → it previews as a table.
14. Library → Files → filter by type; rename a file; replace it; download it.
15. Move a file to the trash → Archive & Trash → Restore; then delete permanently → it no longer downloads.
16. Upload a scanned (image-only) PDF → reader shows the “needs OCR” notice.

## Phase 3 — Professional work workspace ✅ (built December 2026)

Requires running `supabase/migrations/0004_phase3_work_journal.sql` once in the Supabase SQL Editor.

- [x] Migration 0004: `activity_types` (8 editable defaults per user), `work_entries`, `meeting_records`, `action_items`, `work_templates`; search covers entries and meetings
- [x] Work Journal views: Today (with due/overdue follow-ups), This week, Month overview (stats by type), Calendar (month grid, tap a day to see / add), Timeline, All, Ongoing, Completed, Follow-ups
- [x] Work entry: title, date, activity type, status, objective, detailed notes, progress, observations, findings, decisions, challenges, open questions, next steps (all optional, autosave), custom fields, tags, collections, follow-up actions, related articles / pages / activities, attachments
- [x] Meetings: title, date, time, participants, collapsible original transcript (kept as pasted), objective, discussion, key takeaways, decisions, open questions, action items, attachments, related knowledge — nothing is filled in automatically
- [x] Each key takeaway can be saved on its own as a knowledge page in one or several collections, or appended to an existing page
- [x] “Save to knowledge” on findings, decisions and open questions — the page quotes the insight, cites its source and links back (`derived_from` relationship)
- [x] Follow-up actions: description, due date, status, priority, optional responsible person, source; overdue highlighted
- [x] Templates (“Save as template”, choose when creating, manage in Settings); editable activity types in Settings
- [x] Compiled week / month summary page, every line linked to its source (AI summaries labelled Phase 5)
- [x] Collection **Activities** tab live; Capture Inbox organises transcripts into meetings and work updates into entries
- [x] Dashboard: Record a meeting / Add work activity; widgets for recent meetings, this week’s work, open follow-ups

### Phase 3 test script

1. Run migration 0004 → Success.
2. Dashboard → **Add work activity** → title, today, “Technical work”, link to Lab Automation → fill Objective, Findings, Next steps. Reload → kept.
3. Add a custom field “Instrument”. Menu → **Save as template** “Lab day”.
4. Add two follow-up actions, one due yesterday (shows red); tick one off.
5. Related: link an article and upload an attachment.
6. **Save to knowledge** on Findings → new page in Gene Therapy *and* Lab Automation → it appears in both and links back.
7. **Record a meeting** → participants, transcript, three key takeaways (one per line) → save one to a collection, append another to an existing page; add an action item.
8. Work Journal → Today, This week, Month, Calendar (tap a day, add there), Timeline, Ongoing/Completed, Follow-ups.
9. This week → **Compile summary page**.
10. New activity from the “Lab day” template → Instrument field pre-added.
11. Settings → add, recolour, reorder and remove an activity type.
12. Lab Automation → **Activities** tab shows the entry; add a meeting from there.
13. Capture → “Meeting transcript” → Inbox → Organise → a meeting record opens.
14. Global search a word from a finding → “Work Journal” result.

## Phase 4 — Knowledge Map ✅ (built December 2026)

Requires running `supabase/migrations/0005_phase4_knowledge_map.sql` once in the Supabase SQL Editor.

- [x] Migration 0005: `relationship_types` (11 editable defaults), `knowledge_maps`, `map_nodes` (positions, colour, size); search covers maps
- [x] Maps list and **New map**: name, description, icon, colour, layout, and a source picker — individual items from any module (pages, articles, files, meetings, work entries, captures, maps), an entire collection or one of its tabs, or everything with a tag
- [x] Interactive map (React Flow): drag nodes (positions saved), zoom and pan (touch too), full screen, mini-map, find-on-map with jump to match
- [x] Automatic layouts: network (force-directed), mind map (rings around a centre), hierarchical tree, cluster (by type), workflow (left-to-right)
- [x] Manual connections by dragging between cards; choose a relationship type and an optional label; click a line to edit, approve (if AI-suggested) or delete it
- [x] AI suggestions are drawn dashed and listed separately until approved (generated in Phase 5)
- [x] Node panel: preview, open original, colour, size, add its connected items (expand), focus, remove from map — removing never deletes the original
- [x] Filters saved with each map: information types, relationship types, collections, tags, created date range, connection depth (1–3 links around a focused item); toggles for labels and suggestions
- [x] **Related information** panel on pages (and articles, files, entries, meetings): links, backlinks and suggestions, with a chosen relationship type; stable ids so renames/moves never break links
- [x] Collection **Connections** tab: every relationship among the collection’s items, and “Open as a knowledge map”
- [x] Settings: add, rename, recolour and remove relationship types (removed types turn into “Related to”)
- [x] Dashboard: “Create knowledge map” quick action and “Recently updated knowledge maps” widget

Known simplifications: grouping is by information type (cluster layout + type filter) rather than collapsible group nodes; AI-suggested connections arrive with Phase 5.

### Phase 4 test script

1. Run migration 0005 → Success.
2. Open a page → details panel → **Related information** → link an article as “Supports”. Open the article → the page shows under **Backlinks**.
3. Dashboard → **Create knowledge map** → name it → pick two notes, three articles, one meeting and one work entry from the source picker → Create.
4. Drag cards around, reload → positions kept.
5. Drag from the right-hand dot of one card to another → choose “Contradicts” with a label → the line appears with that colour and label.
6. Tap the line → change it to “Supports” → save; tap again → delete it.
7. Try each layout, then the magic-wand button to re-apply.
8. Type in “Find on map”, press Enter to jump between matches.
9. Select a card → change colour and size → **Add its connected items** → **Focus** → Filters shows “1 link away”; then “Show the whole map”.
10. Filters → only Articles; only one collection; a date range → Clear all.
11. Remove a card from the map → the original still opens from search.
12. A collection → **Connections** tab lists its relationships → **Open as a knowledge map**.
13. Settings → add a relationship type “Replicates”, recolour it, remove “Applied to”.
14. Full screen on iPad: pinch-zoom and pan.

## Phase 5 — AI integration ✅ (built December 2026)

Requires running `supabase/migrations/0006_phase5_ai.sql` and adding `OPENAI_API_KEY` in Vercel (then redeploy). Without the key every AI button explains how to set it up; nothing else changes.

- [x] Migration 0006: pgvector, `document_chunks` (with PDF page numbers), `ai_index`, `ai_conversations`, `ai_messages`, `ai_usage`; `match_chunks` semantic search under row-level security; `articles.ai_summary` and `captured_items.ai_suggestions` keep AI output separate from originals
- [x] Server-only AI routes (`/api/ai/chat`, `/api/ai/task`, `/api/ai/index`, `/api/ai/status`) — key never reaches the browser; requests use the signed-in user’s session; ids validated; OpenAI `store: false`
- [x] Retrieval workflow: capture → stored → text extracted → chunked → embedded → linked to source → user selects context → relevant chunks retrieved → answer with [S1] citations linking to the page / article / PDF page; index status tracked, re-indexed only when content changes; “Index my library” in Settings
- [x] Ask AI workspace: conversation history, new / rename / delete / export Markdown, modes My Knowledge · Web Research · Combined (web via OpenAI web search with linked sources), context picker (items from any module, collections, entire library), streaming answers, Markdown with tables, source list
- [x] Restricted items are never sent unless explicitly allowed (per conversation or per request, with a confirmation)
- [x] Answer actions: copy (or copy a selection), save as knowledge page (labelled AI-generated, with source links and `references` / `derived_from` relationships), append to an existing page, save as work entry, link conversation to an article, map the cited sources
- [x] Contextual “Ask AI” panel on pages, articles, files/PDFs, work entries and meetings; “Ask AI about this collection”; PDF selection → **Explain**, **Work entry**, **Map** (all now live)
- [x] AI-assisted capture: title, summary, key information, findings, learning points, decisions/actions, tags, collection, related items — reviewed and edited before applying; accepted summaries become a labelled section when organised
- [x] Meeting notes from a transcript: objective, discussion, takeaways, decisions, open questions, participants, action items — owners/deadlines only if stated; you tick what to apply
- [x] AI week/month summaries from the Work Journal, saved as pages after review
- [x] AI article summary (abstract + full PDF text when attached), saved only after approval and shown apart from the abstract
- [x] AI-suggested connections: “Suggest connections” on any item creates *suggested* links (dashed on maps) that you approve or remove
- [x] Settings → AI: models, usage this month (tokens per model), index status and indexing, privacy summary, setup steps
- [x] Dashboard “Ask AI” quick action and “Recent AI conversations” widget; search covers conversation titles

### Phase 5 test script

1. Run migration 0006. In OpenAI create an API key (set a monthly limit). In Vercel add `OPENAI_API_KEY` → Redeploy. Settings → AI shows the models.
2. Settings → **Index my library** → progress, then “x of y items indexed”.
3. Ask AI → My Knowledge → + Collections → Gene Therapy → ask a question → streamed answer with [S1] chips → tap a chip → the source opens (PDF at the right page).
4. Ask something not in your notes → it says it could not find it.
5. Switch to **Web** → ask a current question → answer with web links. Try **Combined**.
6. Mark a page Restricted → ask about its collection → notice “restricted item(s) were left out”.
7. On an answer: select one paragraph → **New page** → only that part is saved, labelled AI-generated, with sources.
8. Open an article → **Generate summary** → review → Save → it shows separately from the abstract. **Ask AI about this article**.
9. PDF → select text → **Explain**.
10. Capture → paste a ChatGPT conversation → **Process with AI** → edit suggestions → **Apply & organise**.
11. Meeting with a transcript → **Generate notes from transcript** → tick sections → Apply.
12. Work Journal → This week → **AI summary** → Save as page.
13. Any page → Related information → **Suggest connections** → approve one (✓), remove another (×); open a map with both items → suggestion lines are dashed until approved.
14. Settings → AI usage table shows requests and tokens.

## Article reader window ✅

- [x] Clicking an article (Articles & Files, a collection's Articles tab) opens it in a pop-up reader window; ⌘/Ctrl-click still opens the full page; “Open reader” / “Read PDF” on the article page
- [x] Window: maximize / restore, Escape or clicking outside closes, “open full page” button, favourite star; closes itself when a link leaves the window
- [x] With a PDF: the full PDF reader inside the window (highlight in 4 colours, notes, add to page, explain, search, outline); its Notes panel edits the article's notes
- [x] Without a PDF: reading layout of the abstract with highlighting and notes (migration 0007), notes side panel, “Upload PDF”
- [x] Notes tab: AI summary, personal notes, key findings, limitations, open questions, all highlights, tags, collections, related information
- [x] Migration 0007: `annotations.article_id` + character positions; highlights are re-found by their quoted words if the abstract is edited

Test: run migration 0007 → Articles & Files → tap an article → window opens → select words in the abstract → pick a colour → it stays highlighted after closing and reopening → tap the highlight → add a note → Notes tab lists it. With a PDF attached: the PDF opens in the window → highlight a passage → right panel “Article notes” → type → the same text shows on the full article page.

## Keyword knowledge system & map upgrade ✅ (no AI key needed)

- [x] Migration 0008: keyword dictionary + synonyms, item keywords (important / shown on maps), local text index, Knowledge Highlights (own item type), rejected-connection memory, map keyword/custom nodes, pin/hide, map-only connections, search covers highlights and keywords
- [x] Free keyword extraction (`lib/keywords/extract.ts`): words and 1–3-word phrases, stop words, TF-IDF across your library, title/heading boosts, scientific-term detection (rAAV, AAV9, IL-6), dictionary + synonym matching, reasons for every suggestion — unit-tested
- [x] PDF text: re-uses the text extracted at upload (Phase 2); article keywords also read the attached PDF
- [x] Knowledge Settings panel (“Keywords & highlights”) on pages, articles (page + reader window), files/PDFs, captures, work entries, meetings and highlights: add/remove keywords, ★ important, 👁 shown on maps, suggestions (accept, rename, dismiss — dismissed words are not suggested again), Knowledge Highlights from the item, possible connections, “Show on knowledge maps”
- [x] Keywords page: dictionary, search/sort, rename, colour, description, synonyms, merge, delete, every document/highlight with the keyword, “Map it”, “Scan my library”, “Review connections”
- [x] Knowledge Highlights: from PDF selections (✨ Knowledge), PDF “Figure / table” button, article abstracts, page editor (✨ button), any text box (meetings, work entries) via “New highlight”; title, original content kept unchanged, notes, keywords (suggested locally), importance, page, location, source link, map visibility; list page with filters; detail page
- [x] Keyword connections: items sharing approved keywords are suggested (with the reason, and a note that a shared keyword is not evidence); approve → normal “Related to” link (origin keyword, reason stored); reject → remembered
- [x] Map: content modes Topic / Document / Knowledge / Combined, independent of the 5 layouts; canonical keyword nodes (one rAAV node connects every document with rAAV); keyword ↔ keyword links in Topic view; highlight → source links; “Keywords shown” threshold
- [x] Map Add menu: documents, articles, notes, work entries, meetings, highlights, anything, keywords (optionally with their items), custom nodes, manual connections; source picker also selects by keyword
- [x] Node panels: keyword (all documents + highlights, add to map), document (keywords, highlights, open original), highlight (full content, source + page), custom (label, note); connection panel explains why; approve / reject suggestions
- [x] Expand / collapse / pin / hide (Hidden list) / focus / colour / size / remove; tidy-up layout keeps pinned nodes and removes overlaps (tested)
- [x] Manual or dynamic maps (collections, keywords, types); dynamic maps update when opened or on demand; “Updates” panel for new connections
- [x] Removing nodes, hiding, deleting a map or a keyword never deletes original documents

Test (after running migration 0008):
1. Open a PDF or article → “Keywords & highlights” → suggestions appear (or tap “Find keywords”) → ✓ accept “rAAV”, ★ it.
2. Open a second item that mentions rAAV → accept rAAV there too → the panel shows a possible connection with “Both have the keyword “rAAV”” → Connect.
3. In a PDF select a sentence → ✨ Knowledge → title, keywords, importance → Save. It appears under Knowledge Highlights.
4. Keywords page → rAAV → add synonym “recombinant AAV” → items using that phrase are matched next time they are scanned.
5. Maps → your map → view “Combined” → one rAAV keyword node joins both documents; tap it → documents + highlights listed. Switch to Topic / Document / Knowledge.
6. Tap a dashed line → “Why they are connected” → Connect or Not related.
7. Pin a node → ✨ wand → pinned node stays, nothing overlaps. Hide a node → “Hidden” button → Show.
8. ⋯ → Map contents → Dynamic → choose keyword rAAV → items with rAAV appear; add rAAV to another item → reopen the map → it appears.

### Update: keywords separate from highlights, chosen for maps
- [x] Every item shows two separate panels: **Keywords** and **Knowledge Highlights**
- [x] New keywords are *not* on maps until you choose them (tap the dot → 🗺); “Choose all”
- [x] “Add to a knowledge map…” puts the item and its chosen keywords on a map you pick; items sharing a keyword meet at the same keyword node
- [x] Maps show every chosen keyword (no longer only keywords shared by 2+ items); the threshold is still available in Filters
- [x] In the map, a document’s panel lets you choose/unchoose its keywords directly

### Update: simple keyword flow
- [x] Select a word while reading (PDF, article abstract, page editor) → 🔑 Keyword saves it on that document
- [x] Keywords panel: list of keywords, each with a “Show on map” switch and ×; type to add; “Keyword ideas from this text” (optional)
- [x] If the document is on no map yet, switching on asks which map once, then adds the document and keyword
- [x] Knowledge Highlights removed from the reading flow and sidebar (data kept; still reachable at /highlights)

### Update: keywords remember their original place; easy deleting
- [x] Migration 0009: `item_keywords.context`, `page_number`, `anchor` (file to open)
- [x] Saving from a selection keeps that exact sentence (PDF: page too); typed or suggested keywords find their first appearance automatically (`lib/keywords/context.ts`, tested); older keywords are filled in when the panel opens
- [x] Keywords panel shows each keyword’s sentence with the word in bold → tap opens the PDF at that page with the word marked
- [x] Map: keyword lines and keyword panels show the sentence and “Open at page N”
- [x] Delete one keyword (bin icon) or several (“Select to delete” → tick → Delete)

## Phase 6 — Advanced functionality ☐
