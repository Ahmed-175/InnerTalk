# InnerTalk

A private, offline-first Windows desktop notebook for conversations with yourself.
You write both sides — **Me (أنا)** and **Myself (نفسي)** — explore any message through
independent nested branches, evaluate thoughts with chess-inspired annotations, keep a
daily journal (اليوميات), and optionally analyze your reasoning. It is **not** a chatbot.

## Quick start

```bash
npm install
npm start        # builds the renderer, then launches Electron
npm run test     # data-layer tests (branch isolation, journal dedup, search…)
npm run dist     # build the Windows installer (release/)
```

Development: `npm run dev` (Vite) in one terminal and `npm run start:dev` in another.

No internet, account, or server is ever required. All data lives in a single SQLite
file in the app's user-data folder (`innertalk.sqlite`).

## Architecture

| Layer | Where | Notes |
|---|---|---|
| Shell | `electron/main.cjs` | Electron main process: splash window → main window, restricted IPC bridge |
| Bridge | `electron/preload.cjs` | `contextIsolation: true`, sandbox on, only `window.innerTalk.invoke()` exposed |
| Data | `electron/db.cjs` | SQLite via sql.js (WASM, bundled locally — no native build step, works fully offline). Atomic file rewrite after every mutation |
| Renderer | `src/` | React + TypeScript + Vite. Editorial Arabic-first UI (RTL), IBM Plex Sans Arabic bundled via Fontsource |

### Data model

`conversations`, `topics`, `branches` (first-class records: `parent_branch_id`,
`origin_message_id`, `kind` = `main`|`branch`), `messages` (independent `position`
ordering per branch), `annotations` + `message_annotations` (many-to-many),
`analysis_results` (message/branch/conversation scope), `journal_entries`
(one conversation per date), `settings`.

**Branch guarantee:** messages belong to exactly one branch. Writing in a branch can
never appear in or modify the Main Line — enforced by the schema (FK cascades are
scoped per branch) and covered by tests in `tests/db.test.cjs`. The Main Line branch
cannot be deleted; deleting an origin message nulls the branch's origin reference but
keeps the branch content.

### Features

- **Conversations** — create/rename/delete, topics, Me/Myself messages, edit/move/delete, auto-save on every action.
- **Non-linear branches** — branch any message with presets (why-right, challenge, why-wrong, perspective, investigate, custom), unlimited nesting, breadcrumbs, branch tree panel, sibling/child tabs.
- **Annotations** — 16 seeded chess-inspired labels (Brilliant … To Explore, plus Book Move and Missed Move), **every one with its own icon** in `public/chess/`: the project's chess artwork (brilliant `!!`, great `!`, best star, book, missed ×, blunder `??`, inaccuracy `?!`, mistake `?`) and new SVGs drawn in the same flat-circle style for excellent, good, interesting, important, question, contradiction, unclear and to-explore. Multiple labels per message; full create/rename/recolor/delete for custom labels.
- **Journal (اليوميات)** — prominent «ابدأ يومًا جديدًا», one entry per date (DB-enforced), month calendar navigation, previous-entries list. Journal entries are conversations: branches, labels and analysis all work inside them.
- **Search** — across messages, conversations, branches, journals and analyses, filtered by topic, annotation and date range.
- **Analysis** — message/branch/conversation scopes, saved independently, never modifies messages. Analysis is **written by the user only** — InnerTalk has no AI and makes no network calls of any kind.
- **Attachments & rich content** — attach images (inline preview + click-to-enlarge viewer), PDFs (in-app viewer + open externally) and other files; binaries are stored in `userData/attachments/` with only references in SQLite, served to the renderer over a restricted `attach://` protocol, and orphaned files are pruned at startup. Messages support Markdown with fenced code blocks (highlight.js: JS/TS/Python/Go/Java/C/C++/SQL/HTML/CSS/JSON/Bash, aliases and auto-detection), monospace code, language label and copy-code button; HTML is sanitized with DOMPurify.
- **Settings** — reading font size (18–28px, live), light/dark themes, Arabic/English (full RTL/LTR flip), JSON export/import, `.sqlite` backup, complete data erase.
- **Splash screen** — the official InnerTalk icon on a warm off-white background, shown only during initialization.

## Privacy

Local-first by design: no telemetry, no accounts, no cloud sync, no network calls
at all. Export/backup/restore any time from Settings.

## Project layout

```
electron/   main.cjs · preload.cjs · db.cjs
src/        App.tsx (library, topics, journal, annotations, search, settings)
            Conversation.tsx (workspace, branches, tree, analysis)
            api.ts · styles.css · main.tsx
public/     icon.png (official artwork) · chess/ (annotation artwork)
assets/     original project artwork (source of public/)
tests/      db.test.cjs — node:test suite for the data layer
splash.html · index.html · vite.config.ts
```

## Notes on the artwork

The `assets/` webp chess icons are used (Best, Blunder, Inaccuracy, Mistake) for the
corresponding default annotations. Verify their license before redistributing; swapping
them for SVG equivalents later is a drop-in change in `electron/db.cjs`
(`DEFAULT_ANNOTATIONS[].icon`).
