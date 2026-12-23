# InnerTalk — Project Context

_Last updated: Focus Mode experiment stopped; original experience restored on `experiment/gradual-editor-development` (branched from stable `main` v1.0.0). `main` remains the frozen v1.0.0 baseline; `v2-dev` unchanged._

## Product

Private, offline-first Windows desktop app for written conversations with oneself:
**Me (أنا)** and **Myself (ذاتي)** — both written manually by the user. **Not a chatbot; no AI.**
Arabic-first RTL editorial UI (IBM Plex Sans Arabic bundled), light/dark themes, adjustable reading font size.

## Architecture

| Layer | Files | Notes |
|---|---|---|
| Electron main | `electron/main.cjs` | Splash → main window; IPC dispatch (`innertalk:invoke`, whitelist in `electron/db.cjs`); dialogs; attachment protocol (added in Task 6) |
| Preload | `electron/preload.cjs` | `contextIsolation`, sandbox; exposes only `window.innerTalk.invoke()` |
| Data layer | `electron/db.cjs` | SQLite via **sql.js (WASM bundled locally, no native build)**; DB file in Electron `userData/innertalk.sqlite`; atomic rewrite after each mutation; `python`-free, fully offline |
| Renderer | `src/App.tsx`, `src/Conversation.tsx`, `src/api.ts`, `src/styles.css` | React 19 + TS + Vite; `api.ts` is the typed IPC client |
| Splash | `splash.html`, `public/icon.png` | Official artwork, warm off-white background |

Run: `npm start` (build + Electron) · Tests: `npm test` (node:test, `tests/db.test.cjs`) ·
Installer: `npm run dist` → `release/InnerTalk Setup 1.0.0.exe`

## Data model (SQLite)

- `conversations` (title, topic_id, is_journal, journal_date UNIQUE)
- `branches` — first-class: conversation_id, parent_branch_id, origin_message_id, kind (`main`|`branch`), preset. **Main Line can never be deleted; branch messages never touch the Main Line** (FK-scoped, test-enforced).
- `messages` — branch_id, sender (`me`|`myself`), content, position per branch; `reply_to_id` added in Task 7.
- `topics`, `annotations` (+ `description` — Arabic definition per default label, optional for custom labels; Fix 1) + `message_annotations` (many-to-many), `analysis_results` (manual written analysis only), `journal_entries` (one conversation per date), `settings` (key/value).
- `attachments` — metadata only in DB; binary files live in `userData/attachments/` (Task 6).
- 16 default annotations, **all with icons** in `public/chess/` (user artwork + hand-drawn SVGs in the same flat-circle style). `seedDefaults()` is idempotent: inserts missing defaults and backfills missing icons without overwriting user renames/recolors.

## Feature status

| Feature | Status |
|---|---|
| Conversations / topics / journal / Main Line / nested branches / tree / breadcrumbs | ✅ Working |
| Chess annotations (16, all iconned, multiple per message) | ✅ Working |
| Annotation definitions (Arabic, in menu + cards; custom optional descriptions) | ✅ Fix 1 |
| Annotation menu positioning (never covers the message) | ✅ Fix 2 |
| Branch indicators under originating messages (`#` chips) | ✅ Fix 3 |
| Message actions via right-click context menu only | ✅ UX1 |
| Large auto-growing message editor (reading typography) | ✅ UX2 |
| Markdown typesetting system (headings/lists/tables/quotes/code) | ✅ UX3 |
| Tight, consistent message spacing | ✅ UX4 |
| Manual written analysis (saved independently) | ✅ Working |
| AI analysis | ❌ Removed in Task 1 — no AI code, buttons, settings, or network calls; legacy `ai_*` settings purged on init |
| Sidebar collapse | ✅ Task 4 |
| Message presentation (aligned cards) | ✅ Task 5 |
| File attachments + Markdown/code rendering | ✅ Task 6 |
| Message replies | ✅ Task 7 |

## Key decisions

- sql.js over better-sqlite3: no native ABI/build step, works in dev and packaged app (WASM ships `asarUnpack`ed).
- Renderer ↔ main only through the whitelisted `invoke(method, args)` bridge; method list in `db.cjs` (`METHODS`).
- Deep links via URL hash: `#/c/<conversationId>/<branchId>`, `#/<view>` (used for screenshots/tests).
- Git workflow (V1, frozen): one branch + PR per task, merged to `main` sequentially. `gh` CLI is not installed; releases and PRs are created/merged via the GitHub API using the locally stored git credential.
- Git workflow (V2, active): `main` stays at the `v1.0.0` release; all Version 2 work branches off `v2-dev`, is tested, documented in `PROJECT_CONTEXT.md`, committed, pushed, PR'd to `v2-dev`, and merged only after checks/review. Never target `main` for ordinary V2 development. Integrate V2 into `main` later via a reviewed PR and publish under a new tag (`v2.0.0`).

## Maintenance log

- **Task 1 — Remove AI completely:** ✅ Done. Removed `requestAnalysis` (main + prompts + fetch), AI buttons in workspace, AI settings UI; `getAnalysisContext` deleted; legacy `ai_endpoint/ai_model/ai_api_key` settings purged in `seedDefaults()`; manual written analysis unchanged. Tests: source-scan test forbids AI identifiers/network endpoints; purge test; 14/14 pass; production build + settings screenshot verified.
- **Task 2 — Fix new conversation creation:** ✅ Done. Root cause: creation only existed as a titled form whose button stayed disabled until text was typed, and there was no create entry point in Library/sidebar. Added instant-create (`quickCreate` in `App.tsx`, verifies the new conversation exists in refreshed bootstrap before opening) in sidebar, Library and Conversations view; titled form button always enabled (empty title → default). Journal remains fully separate. Tests: create-without-topic and create-with-topic persist across DB reopen, `is_journal=0`; 16/16 pass; screenshots verified.
- **Task 3 — Annotation dropdown behavior:** ✅ Done. Popover now auto-closes after any toggle (add or remove), on outside mousedown and on Escape (`Conversation.tsx`); toggle button/popover stop mousedown propagation so they don't fight the outside-click handler. Multiple labels retained; removal = tap assigned label again. Tests: add/remove persists across DB reopen; 17/17 pass; popover open verified by screenshot (env-gated `INNERTALK_EVAL` screenshot hook in `main.cjs`).
- **Task 4 — Collapsible sidebar:** ✅ Done. Toggle button in sidebar; expanded = labels+icons, collapsed (76px) = icons only (CSS `.app.sidebar-collapsed` in `styles.css`, width transition .25s); preference persisted as `sidebar_collapsed` setting; nav `title` tooltips when collapsed; selected view preserved. Tests: setting persists across reopen (both values); 18/18 pass; collapsed screenshot verified in workspace.
- **Task 5 — Message presentation redesign:** ✅ Done. Messages are now cards in a flex `.thread` (gap 16px, no borders/bubble tails): Me (أنا) right-aligned in RTL (left in LTR rules inverted so Me stays right) with `--olive-soft` background; Myself (ذاتي — label renamed from نفسي to match product terms) opposite side with `--bg-soft`. CSS-only change in `styles.css` + thread wrapper in `Conversation.tsx`. Tests: 18/18 pass; build + screenshots (both alignments) verified.
- **Task 6 — Attachments + Markdown/code:** ✅ Done. Attachments: pick via OS dialog in main (`pickAttachments`), copied to `userData/attachments/<uuid><ext>`; DB `attachments` table stores metadata only (FK cascade); served via privileged `attach://` protocol (basename-sanitized); image preview + fullscreen viewer, PDF embed viewer + open-externally, file cards; orphan files pruned at startup; `clearAll` wipes files; empty-text messages allowed only with attachments; path-traversal stripped (tested). Markdown/code: `MessageBody.tsx` (marked + DOMPurify + highlight.js core with js/ts/python/go/java/c/cpp/sql/xml/css/json/bash + aliases + auto-detect, github-dark theme, monospace, language label, copy button added post-sanitize; LTR code inside RTL messages). Tests: 20/20 (attachment persistence/cascade/export, traversal); build + screenshots verified (code block, image preview, attach button). Bug found by screenshot: `attach://` URL name extraction (host vs path) — fixed with segment filtering.
- **Task 7 — Message replies:** ✅ Done. `messages.reply_to_id` (FK `ON DELETE SET NULL`, added to fresh schema + `ALTER TABLE` migration for old DBs) references a message in the **same branch** (cross-branch replies rejected in `addMessage`). UI: Reply action sets a composer quote bar (cancel with ×); sent message shows a clickable quote block (sender + excerpt) that scrolls to and flashes the original (`#msg-<id>`, `.message.flash`). Distinct from branches: replies create no branch and stay in the current line (tested). Tests: 22/22 (persistence, same-branch rule, deletion nulls reference, old-DB migration); screenshot verified.

## Focused improvements (round 2)

- **Fix 1 — Annotation definitions:** ✅ Done. Every default label gained a short Arabic definition (`desc` in `DEFAULT_ANNOTATIONS`, `electron/db.cjs`) explaining it in personal-thinking terms for non-chess users; stored in new `annotations.description` column (fresh schema + `ALTER TABLE` migration; `seedDefaults()` backfills missing definitions without touching user renames/recolors). Definitions display inside the selection menu (`.ann-opt-desc`, also as `title` tooltip) and on management cards; custom annotations accept an optional user description at create/edit and persist it. No labels renamed/removed, icons untouched. Tests: 24/24 (all 16 defaults defined+iconned, custom description CRUD across reopen, old-DB migration backfill); screenshots verified (cards + menu).
- **Fix 2 — Annotation menu positioning:** ✅ Done. Menu is now `position:fixed` via React portal to `document.body` (escapes sidebar/stacking-context clipping found by screenshot), anchored to its message card by pure helper `src/annPos.mjs` (`computeAnnotationMenuPosition`): prefers below, flips above when space below the scroll-area bottom is insufficient, clamps horizontally (RTL right-edge / LTR left-edge anchor, plus workspace clamp so it never overlaps the sidebar), caps height with internal scroll; repositioned on scroll/resize and re-anchored to real height after first render (`Conversation.tsx`). Original message always stays visible. Tests: 31/31 (7 unit tests for placement/flip/clamp/cramped cases in `tests/annpos.test.mjs` + 24 DB tests); screenshots verified at top and bottom of a long conversation, RTL.
- **Fix 3 — Branch indicators under originating messages:** ✅ Done. Every message shows hashtag chips (`# عنوان الفرع`) for its **direct** child branches only (`origin_message_id === message.id`), stacked under the message inside any line (main or nested branches); clicking a chip opens that exact branch (`setBranchId`). Titles come from pure helper `src/branchTitle.mjs` (`branchDisplayTitle`): custom/preset title when set, else generated from the first ≥3-letter words of the branch's first message (markdown stripped), else «تفريعة جديدة». Derived on every render from refreshed data, so renames and first-message edits sync automatically. Replaced the old head «↳ N فرع» counter with the chips; tree/breadcrumbs untouched. Tests: 36/36 (5 unit tests for title selection/generation/fallback in `tests/branchTitle.test.mjs`); screenshots verified in Main Line (preset, generated, fallback chips) and inside a nested branch.

## UI/UX refinements (round 3)

- **UX1 — Right-click message context menu:** ✅ Done. Hover action bar removed entirely (JSX + CSS); message actions now appear only in a right-click context menu (`onContextMenu` on the message card, skipped while editing that message so the native menu remains). Menu is a fixed portal (`document.body`), positioned at the cursor and clamped inside the window (re-clamped to its real size after render), closing on outside mousedown, Escape, scroll, blur, or resize. Editorial styling: icon+label rows (♞ تصنيف، ↩ ردّ، ↳ فرع من هنا، ✎ تعديل، ↑/↓ نقل، ✕ حذف), hairline separators before move/delete groups, red destructive item. All previous actions preserved exactly. Tests: 36/36 pass; build ✓; screenshot verified at window corner (menu fully inside, clamped) in Main Line.
- **UX2 — Message editing experience:** ✅ Done. Inline editor is now a roomy paragraph editor (`.msg-editor` in `styles.css`): same `--reader-size` typography and 1.95 line-height as reading view, `dir=auto` (RTL/LTR), min-height 150px, auto-grows with content up to 48vh then scrolls (`autosizeEditor` + layout effect, caret placed at end on open), preserved content, واضح Save/Cancel row with shortcut hints; Ctrl/Cmd+Enter saves, Escape cancels. Tests: 36/36 pass; build ✓; screenshot verified (editor opened via context menu on a long Arabic message, height fits content).
- **UX3 — Markdown typography redesign:** ✅ Done. Rewrote the `.msg-md` system in `styles.css` as one scale derived from `--reader-size`: headings h1–h6 (1.45/1.28/1.16/1.05/1em, 1.6 line-height, balanced 1.15em/.5em margins), paragraphs .75em rhythm at 1.95 line-height, lists with `padding-inline-start:1.7em` and nested-list indent, blockquotes, hr, tables (soft header row, hairline row borders, start-aligned), links with underline offset, images, inline code, and code blocks (consistent padding, lang label + copy button unchanged, highlighting untouched). First/last child margins zeroed so messages don't start/end with stray space. Stored Markdown untouched. Tests: 36/36 pass; build ✓; screenshots verified with a rich Arabic Markdown message (headings, nested lists, blockquote, table) in the Main Line.
- **UX4 — Excessive bottom spacing fix:** ✅ Done. Root causes were stacked rules, fixed at source in `styles.css`/`Conversation.tsx`: message card bottom padding 20→16px (top 18→15px), `.thread` gap 16→10px and margin-top 26→0 (`.thread-head` now owns the single 14px gap after the heading, was 6+12+26=44px stacked), workspace bottom padding 30→16px, analysis section top margin 40→24px. Net: ~26px between cards (was ~36px), compact heading→first-message distance, no large void after the final message. No negative-margin hacks. Tests: 36/36 pass; build ✓; screenshot verified (consecutive cards, tags, heading spacing).

## Version 1.0.0 baseline (frozen)

- Tag `v1.0.0` on `main`; `v2-dev` starts from the exact same commit. `main` is stable V1 and receives no ordinary V2 development.
- Package version bumped `0.1.0` → `1.0.0` (release bookkeeping only; no feature or behavioral change). Windows NSIS installer: `release/InnerTalk Setup 1.0.0.exe` (gitignored build output).
- V1 verification: `npm test` 36/36 pass; `npm run build` (`tsc --noEmit && vite build`) succeeds; Electron launches cleanly with a fresh user-data directory and renders the Library; installer SHA-512 verification performed.
- Known V1 limitations: Windows only (NSIS installer; no macOS/Linux packages); single-device local SQLite storage with no cloud sync or accounts; no AI by design; no automated UI/E2E test suite (tests cover DB invariants, annotation-menu geometry, branch-title generation); installer is unsigned (Windows SmartScreen warning possible); bundled `.webp` chess glyphs were supplied by the project owner and their license should be verified before any third-party redistribution.

## Restoration after Focus Mode experiment (2026-12-23)

- **Decision:** the Focus Mode experiment (`experiment/focus-mode`, 6 commits over `origin/v2-dev` tip `73fe17d`: docs plan, chapters/sparks data layer, mode-switching, Focus editor+KaTeX, Chapters/Sparks UI, verification docs) did not achieve the intended experience and was **stopped**. That branch is preserved untouched as a backup — never merged, never deleted, no commits rewritten, no force-push.
- **Restoration:** fresh branch **`experiment/gradual-editor-development`** created from the original stable default branch — remote HEAD `main` at `fd9502f` (tag `v1.0.0`). No code was carried over: the branch contains the original composer/layout, no mode toggle, no KaTeX, no chapters/sparks schema or UI (verified by source scan of `src/` + `electron/` + `package.json`). Note `origin/v2-dev` (`73fe17d`) differs from `main` only by CI workflow + docs and remains intact for its own purpose.
- **Data safety:** databases created by the experiment (extra `chapters` table, `messages.is_spark`, `writing_mode` setting) open cleanly in the restored app — the extra objects are simply dormant/ignored; all conversations, messages, branches, replies, annotations, and attachments remain readable (verified against an experiment-era DB file).
- **Verification:** `npm test` 36/36 pass; `npm run build` ✓; seeded-DB Electron screenshots verified the original experience end to end — conversation creation, Me (أنا)/Myself (ذاتي) cards and sender toggle, original plain composer with attach + Ctrl+Enter, Markdown/code rendering, reply quote block, branch tree + Main Line isolation (branch message absent from Main Line), chess annotation chip («مهم», ann-important), and attachment metadata/preview path.
- **New methodology (from now on):** gradual, one approved feature at a time — understand → inspect existing code → propose minimal design → implement only that → test → document here → commit/push → wait for feedback. No Focus Mode, no bundled multi-feature changes, no redesign of the interaction model. First candidate topic for discussion (not yet approved or implemented): improving the existing writing experience within the current composer/editor.

## Redesign specification — Phase 1 analysis (2026-12-23)

_User-approved full redesign spec received; supersedes the "wait before the next feature" pause above. Work continues on `experiment/gradual-editor-development`; `main`/`v2-dev`/`experiment/focus-mode` remain untouched. Phases: (1) analysis, (2) workspace tabs, (3) unified editing + comments, (4) Sparks, (5) Conversation Outline, (6) integration/polish, (7) testing — each tested, documented, committed, and pushed before the next._

**Verified current architecture (stable `main` code):**
- Electron main/preload + `electron/db.cjs` (sql.js/WASM SQLite, atomic rewrite, `METHODS` whitelist IPC). Renderer: `src/App.tsx` (Library/Conversations/Topics/Journal/Annotations/Analysis/Search/Settings views), `src/Conversation.tsx` (workspace), `src/MessageBody.tsx` (marked+DOMPurify+highlight.js), `styles.css` (warm editorial, IBM Plex Sans Arabic, light/dark, RTL-first).
- Data: `conversations` (topics are *categories* here — a different concept from outline chapters), `branches` (Main Line undeletable, nested, FK-isolated), `messages` (`me`|`myself`, per-branch `position`, Markdown `content`, `reply_to_id` same-branch), `annotations`+links, `attachments` (metadata DB / binaries `attach://`), `analysis_results` (manual only), `journal_entries` (1 date = 1 conversation), `settings` key/value.
- Workspace today: thread of aligned Me/Myself cards + bottom composer; **branch tree is a permanent right-side-aside panel** (`tree-panel`, toggleable); message actions only via right-click context menu (Label/Reply/Branch/Edit/Move/Delete); editing is an **inline editor inside the message card**; deep links `#/c/<conv>/<branch>`.

**Mapping spec → implementation (extend, don't replace):**
- **Tabs (Phase 2):** Content/Branches tabs in the workspace header. The existing `renderTree` panel moves into the Branches tab (full-area, click branch → switch to Content); Content keeps thread+composer mounted (CSS-hidden) so scroll/draft survive tab switches.
- **Unified editing (Phase 3):** Edit loads the message into the main composer (banner + Save/Cancel, Ctrl+Enter saves, Esc cancels, prior draft stashed/restored, live preview inside the card); save uses existing `updateMessage` (ID/position/reply/branch/annotations preserved by construction). Inline card editor is removed.
- **Comments (Phase 3):** new `message_comments` table (FK cascade with message), `createComment`/`updateComment`/`deleteComment`, comments attached per-message in bootstrap, rendered under the message, editable/deletable, independent of message content.
- **Sparks (Phase 4):** `messages.is_spark` + `toggleSpark`; gold ✦ identity; new global Sparks view in `App.tsx` listing sparked messages across conversations/branches, click → open conversation+branch and jump/flash to the message (new optional jump-target prop).
- **Outline (Phase 5):** new per-branch `chapters` table anchored at `start_message_id` (unique, FK cascade removes only the marker), `createChapter`/`renameChapter`/`deleteChapter`; slim proportional marker rail on the physical right of the Content workspace (44px, hover tooltip = title + position + preview, click = jump/flash, scroll-aware active marker); subtle dividers at boundaries; per-branch independence by construction. Title is always user-entered; ordering is message order (moving messages re-derives the outline — no detached markers).
- **Naming:** outline markers are "Chapters / فصول" in UI to avoid colliding with category Topics (الموضوعات) in the sidebar.
- **Compatibility:** all new schema is additive with in-place migrations; old DBs and experiment-era DBs keep working; export/import extended for the new tables/columns (old backups import with defaults).

**Reusable as-is:** branch tree rendering/interactions, context-menu portal/clamping, annotation popover, reply quote/jump+flash, composer sender/reply/attachment state, analysis boxes, search/settings/journal, seed/migration patterns, `annPos`/`branchTitle` helper style (new `chapters.mjs` follows it).
