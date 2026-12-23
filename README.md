<div align="center">

<img src="public/icon.png" alt="InnerTalk logo" width="120" />

# InnerTalk

**Version 2.0.0** · [Release notes](CHANGELOG.md)

**A private, offline-first notebook for conversations with yourself.**

*Write both sides of the conversation — **Me (أنا)** and **Myself (ذاتي)** — explore any
thought down independent branches, evaluate your own reasoning with chess-inspired
annotations, journal every day, and watch how your thinking evolves over time.*

InnerTalk is **not a chatbot**. There is no AI in InnerTalk — both participants are
written manually by you. It is a thinking tool, closer to a chess analysis board
applied to your own mind than to a messaging app.

[Features](#key-features) · [Screenshots](#screenshots) · [The Idea](#the-idea) ·
[Tech Stack](#tech-stack--tools) · [Architecture](#architecture) · [Getting Started](#getting-started)

</div>

---

## Table of Contents

1. [The Idea](#the-idea)
2. [Screenshots](#screenshots)
3. [Key Features](#key-features)
4. [How Branching Works](#how-branching-works)
5. [Tech Stack & Tools](#tech-stack--tools)
6. [Architecture](#architecture)
7. [Design Principles](#design-principles)
8. [Getting Started](#getting-started)
9. [Project Structure](#project-structure)
10. [Data, Privacy & Backups](#data-privacy--backups)
11. [Development](#development)
12. [Keyboard Shortcuts](#keyboard-shortcuts)
13. [License & Artwork](#license--artwork)

---

## The Idea

Most writing tools force your thinking into a single linear stream. Real thought is
not linear: an idea deserves to be defended, challenged, doubted, and examined from
the opposite side — without destroying the original thread.

InnerTalk is built around that observation, borrowing two concepts:

- **Dialogue with yourself.** Every conversation has two participants you both
  control: **Me** expresses thoughts, questions and experiences; **Myself** answers
  from another personal perspective. Switching between them is one click, and the
  interface keeps them visually distinct so the inner dialogue stays readable.
- **Variation trees, like in chess analysis.** In chess study software you can take
  any move and explore a variation: the main line stays untouched while the branch
  tests an alternative. Every message in InnerTalk can spawn independent,
  unlimited, nested branches — *why might this be right?*, *why might it be wrong?*,
  *another perspective*, *investigate this question* — each with its own messages,
  ordering, annotations and analysis. Breadcrumb navigation and a branch-tree panel
  keep you oriented, and `#` chips under a message link directly to its branches.

On top of that, InnerTalk borrows **chess annotation glyphs** (Brilliant `!!`,
Great `!`, Best ★, Book, Inaccuracy `?!`, Mistake `?`, Blunder `??`, Missed) so you
can evaluate your own messages the way an analyst evaluates moves — with a short
Arabic definition attached to every label, so no chess knowledge is required.

The result is a calm, private, Arabic-first writing space designed for long
sessions of journaling, reflection, study and self-questioning — fully offline,
with no account, no telemetry, and no cloud.

---

## Screenshots

All screenshots are captured from the actual application (sample content in Arabic).

### Library & Daily Journal

![The Library (المكتبة) with the daily-journal call to action, recent conversations, and the collapsible sidebar](docs/screenshots/library.png)

*The Library — one entry per day via «ابدأ يومًا جديدًا», recent conversations in the Main Line, topics, and one-click conversation creation.*

![The Journal (اليوميات): month calendar with entry markers and previous entries](docs/screenshots/journal.png)

*اليوميات (Daily Journal) — a month calendar; click any day to open or create its entry. Journal entries are full conversations: branches, annotations and analysis work inside them.*

### Conversation Workspace & Branching

![Main Line conversation workspace with Me/Myself message cards, annotation chips, and branch indicator chips under a message](docs/screenshots/conversation.png)

*The Main Line — Me (right, olive) and Myself (left, soft) messages, annotation chips, and `#` branch chips under the originating message. Message actions appear only on right-click.*

![A branch workspace: breadcrumb trail, origin-message reference, branch tabs, and the branch-tree panel](docs/screenshots/branch.png)

*A branch («لماذا قد تكون خاطئة؟» — Why might this be wrong?) — breadcrumb path, the originating message shown for context, sibling-branch tabs, and the full branch tree on the left. Nothing written here ever touches the Main Line.*

### Annotations

![Annotations manager: all sixteen chess-inspired labels with icons and Arabic definitions](docs/screenshots/annotations.png)

*Sixteen default annotations, each with its own icon and a plain-Arabic definition. Custom labels can be created with your own name, color, and optional description. A message can carry several labels at once.*

### Markdown & Code

![A message with a fenced Python code block: language label, copied syntax highlighting, and copy button](docs/screenshots/markdown-code.png)

*Rich messages — full Markdown typesetting (headings, lists, quotes, tables) and fenced code blocks with syntax highlighting for JavaScript, TypeScript, Python, Go, Java, C, C++, SQL, HTML, CSS, JSON and Bash, plus a copy-code button.*

---

## Key Features

### Conversations & Topics
- Create, rename, edit and delete conversations; organize them into custom topics
  (Philosophy, Personal Development, University, Relationships, Psychology,
  Future Plans, Random Thoughts… — all editable).
- Unlimited messages per line; every change is saved immediately to local SQLite.
- Two manually-written participants — **Me (أنا)** and **Myself (ذاتي)** — with a
  one-click sender toggle in the composer.
- A roomy inline editor (same typography as reading view, auto-growing,
  `Ctrl+Enter` to save, `Esc` to cancel).
- **Message replies:** reply to any specific message with a quoted preview in the
  composer; the reply shows a clickable quote block that jumps back to the original.
  A reply continues the current line — a branch explores independently. The two
  interactions are deliberately separate.
- **Workspace tabs:** each conversation opens on the **Content** tab (reading,
  writing, editing); the full branch tree lives in its own **Branches** tab, so
  exploring variations never crowds the writing space. Switching tabs keeps your
  place, draft, and branch.
- **Unified editing & comments:** editing a message loads it into the main composer
  (your unfinished draft is kept safe and restored afterwards) with a live preview
  in place. **Comments** annotate any message — especially one mid-conversation —
  without changing its text.
- **Sparks (✦):** mark any message as a Spark — the ideas worth returning to. They
  glow gold in place and gather in the dedicated Sparks view; one click jumps
  straight back to the original message, in any branch.
- **Conversation Outline (chapters):** divide a long conversation into named
  chapters from the message's right-click menu. A slim marker rail on the right
  edge (like video chapters) shows each boundary — hover for its title and
  preview, click to jump. Every branch keeps its own independent outline.

### Non-Linear Branches (the core mechanic)
- Branch **any** message with guided presets — *Why might this be right?*, *Challenge
  it*, *Why might this be wrong?*, *Alternative perspective*, *Investigate a
  question* — or a fully custom title.
- Unlimited nesting and multiple branches per message; each branch has independent
  messages, ordering, annotations and analysis.
- **Guarantee, enforced by the schema and tests:** branch content never appears in
  or modifies the Main Line. The Main Line itself cannot be deleted.
- `#` indicator chips under the originating message (custom title → generated title
  from the branch's first message → «تفريعة جديدة»), breadcrumb navigation,
  sibling-branch tabs, and a visual branch-tree panel.

### Chess-Inspired Annotations
- Sixteen default labels — Brilliant, Great, Best, Excellent, Good, Book Move,
  Interesting, Important, Inaccuracy, Mistake, Missed Move, Blunder, Question,
  Contradiction, Unclear, To Explore — **every one with its own icon** (project
  chess artwork plus matching hand-drawn SVGs) and a **short Arabic definition**
  shown right inside the selection menu, understandable with zero chess knowledge.
- Multiple annotations per message; add/remove from a smart-positioned popover that
  never covers the message being labeled (flips above/below, clamped to the window).
- Create, rename, recolor and describe your own labels; definitions persist and
  backfill automatically on older databases.

### Daily Journal (اليوميات)
- A prominent **«ابدأ يومًا جديدًا»** (Start a new day) button creates or opens
  today's entry — exactly one per date, enforced by the database.
- Month-calendar navigation and a previous-entries list; every journal entry is a
  full conversation supporting branches, annotations, replies, attachments and
  analysis.

### Manual Analysis (no AI)
- Write your own reflection/analysis at message, branch, or conversation scope.
  Analyses are stored independently, listed in an Analysis History, and **never
  modify the original messages**. InnerTalk contains no AI integration of any kind.

### Attachments & Rich Content
- Attach images (inline preview + click-to-enlarge viewer), PDFs (in-app viewer +
  open externally), and other files to any message.
- Binaries live in a local `attachments/` folder; SQLite stores only safe
  references, served to the UI over a restricted `attach://` protocol. Orphaned
  files are pruned at startup; path traversal is stripped.
- Full Markdown rendering with a coherent typesetting system (headings, lists,
  nested lists, blockquotes, tables, links) and highlighted, copyable code blocks.

### Search, Settings & Comfort
- Global search across messages, conversations, branches, journal entries and
  analyses, filtered by topic, annotation and date range.
- Arabic-first interface (full RTL), IBM Plex Sans Arabic bundled locally,
  adjustable reading font size (18–28px), carefully designed light **and** dark
  themes, English interface with complete LTR layout flip.
- Collapsible sidebar (expanded labels ↔ icons-only), remembered preference.
- Right-click message context menu — clean, editorial, clamped to the window.
- Export/import JSON, `.sqlite` database backup, and complete data erase.

---

## How Branching Works

```
Main Line
│
├── "أشعر أنني حر عندما أختار…"
│   ├── # الاستمرارية أهم الموهبة لأنها        (generated title, 1 message)
│   └── # تفريعة جديدة                         (empty branch)
│
└── "لكن الشعور قد يخدع…"
    └── # لماذا قد تكون خاطئة؟
        └── # تفريعة متداخلة                   (nested branch)
```

Each branch is a first-class database record referencing its conversation, its
parent branch, and the originating message. Messages belong to exactly one branch
and keep independent ordering inside it — so exploring *"why might I be wrong?"*
can never rewrite what you originally wrote.

---

## Tech Stack & Tools

| Tool | Version | Role |
| --- | --- | --- |
| **Electron** | ^35.0.0 | Windows desktop shell; splash screen, main window, native dialogs, custom `attach://` protocol |
| **React + React DOM** | ^19.2.0 | Declarative UI for the renderer |
| **TypeScript** | ^5.7.0 | Type-safe renderer, strict mode |
| **Vite** | ^6.0.0 | Dev server and production bundler (multi-page: app + splash) |
| **sql.js** | ^1.13.0 | Real SQLite compiled to WebAssembly, bundled locally — no native build step, works fully offline |
| **Marked** | ^18.4.2 | Markdown parsing |
| **highlight.js** | ^11.13.0 | Syntax highlighting (core build, 12 registered languages + aliases + auto-detection) |
| **DOMPurify** | ^3.5.2 | Sanitizing rendered Markdown HTML |
| **IBM Plex Sans Arabic** (`@fontsource/ibm-plex-sans-arabic`) | ^5.2.5 | Bundled Arabic typography (300–700), zero network fonts |
| **electron-builder** | ^26.0.0 | NSIS Windows installer (`release/InnerTalk Setup *.exe`) |
| **Node.js test runner** | built-in | 49 automated tests (`node --test`) covering the data layer, menu positioning, branch titles, and the conversation outline |

No accounts, no servers, no telemetry, no network calls at runtime. The AI
integration that existed in an early revision was removed completely — see
`PROJECT_CONTEXT.md` for the maintenance history.

---

## Architecture

```
┌──────────────────────────────────────────────────────────────┐
│ Renderer (React + TS)                                        │
│  App.tsx · Conversation.tsx · MessageBody.tsx · annPos.mjs   │
│  branchTitle.mjs · api.ts (typed IPC client) · styles.css    │
└───────────────────────────┬──────────────────────────────────┘
                            │  window.innerTalk.invoke(method, args)
                            ▼  (contextIsolation, sandbox, whitelist)
┌──────────────────────────────────────────────────────────────┐
│ Electron Main (electron/main.cjs)                            │
│  splash → main window · IPC dispatch · native dialogs        │
│  attachments: pick/copy/prune · attach:// protocol           │
└───────────────────────────┬──────────────────────────────────┘
                            │
                            ▼
┌──────────────────────────────────────────────────────────────┐
│ Data Layer (electron/db.cjs)                                 │
│  SQLite (sql.js/WASM) · migrations · atomic file rewrite     │
│  innertalk.sqlite  +  attachments/ (binary files)            │
└──────────────────────────────────────────────────────────────┘
```

| Layer | Files | Notes |
| --- | --- | --- |
| Shell | `electron/main.cjs` | Splash → main window, IPC dispatch, attachment handling and protocol |
| Bridge | `electron/preload.cjs` | Exposes only `window.innerTalk.invoke()`; context isolation + sandbox on |
| Data | `electron/db.cjs` | SQLite schema, migrations, export/import; the method whitelist lives here |
| Renderer | `src/` | Editorial Arabic-first UI; see `PROJECT_CONTEXT.md` for the component map |

**Data model (SQLite):** `conversations`, `topics`, `branches` (parent branch +
originating message + kind/preset), `messages` (per-branch ordering, `reply_to_id`),
`annotations` + `message_annotations` (many-to-many, with Arabic `description`),
`attachments` (metadata only), `analysis_results` (scope, provider `manual`),
`journal_entries` (one conversation per date), `settings` — with idempotent
migrations that upgrade older databases in place.

---

## Design Principles

- **Editorial, not SaaS.** A digital notebook: warm off-white paper, charcoal ink,
  muted olive accent, hairline borders, generous whitespace, large Arabic
  typography (22px reading size, 1.95 line-height) tuned for 30–60 minute sessions.
- **Distraction-free writing.** No permanent chrome on messages (actions live in a
  right-click menu), a collapsible sidebar, and comfortable, consistent spacing
  everywhere — Main Line and branches alike.
- **Participants are visually distinct without bubbles:** Me aligns to the reading
  start with a subtle olive tint; Myself to the opposite side with a soft neutral.
- **Light and dark modes** are both first-class, warm paper vs. warm charcoal.

---

## Getting Started

**Prerequisites:** Node.js 20+ and npm. Windows is the target platform.

```bash
# Install dependencies
npm install

# Build and launch the desktop app
npm start

# Run the test suite (49 tests)
npm test

# Build the Windows installer (release/InnerTalk Setup 2.0.0.exe)
npm run dist
```

**Development mode** (hot reload): run the Vite dev server and Electron together —

```bash
npm run dev          # terminal 1 — Vite on http://localhost:5173
npm run start:dev    # terminal 2 — Electron pointed at the dev server
```

> The very first launch shows the InnerTalk splash screen only while the app
> initializes — there are no artificial delays, accounts, or network access.

---

## Project Structure

```
InnerTalk/
├── electron/
│   ├── main.cjs          # Shell: windows, IPC, dialogs, attach:// protocol
│   ├── preload.cjs       # Restricted context bridge
│   └── db.cjs            # SQLite data layer, migrations, method whitelist
├── src/
│   ├── App.tsx           # Library, conversations, topics, journal, annotations, search, settings
│   ├── Conversation.tsx  # Workspace: messages, branches, replies, menus, analysis
│   ├── MessageBody.tsx   # Markdown → sanitized HTML with highlighted code
│   ├── annPos.mjs        # Pure annotation-menu positioning logic
│   ├── branchTitle.mjs   # Pure branch-chip title generation
│   ├── api.ts            # Typed IPC client + shared types
│   ├── styles.css        # Design system (light/dark, RTL/LTR, Markdown typesetting)
│   └── main.tsx          # Renderer entry
├── public/
│   ├── icon.png          # Official InnerTalk artwork (app icon + splash)
│   └── chess/            # Annotation icons (project artwork + matching SVGs)
├── assets/               # Original project artwork (source of public/)
├── docs/screenshots/     # README screenshots
├── tests/                # node:test suites (data layer, positioning, branch titles)
├── index.html            # App page
├── splash.html           # Splash screen
├── PROJECT_CONTEXT.md    # Living architecture & maintenance log
└── package.json
```

---

## Data, Privacy & Backups

- **Everything stays on your device.** Conversations, branches, journals,
  annotations, analyses and attachments live in Electron's per-user app-data
  folder: a single `innertalk.sqlite` database plus an `attachments/` directory.
- **No telemetry, no accounts, no cloud sync, no network calls.**
- **Own your data:** Settings → *Your data* offers JSON export, a raw `.sqlite`
  backup, restore from JSON, and complete one-device erase. The database file is
  rewritten atomically after every change, so a crash cannot corrupt your notebook.
- Upgrades are in-place: schema migrations run automatically at startup.

---

## Development

`main` is the stable release branch — currently **v2.0.0** (the workspace redesign:
Content/Branches tabs, unified composer editing, comments, Sparks, and the
Conversation Outline). For each V2 task, branch from `v2-dev` (kept in sync with
`main` at release time), implement and test the change, update
`PROJECT_CONTEXT.md`, push the branch, and open a pull request targeting `v2-dev`.
Releases are cut from `main` by pushing a version tag (see *Releasing* below).

```bash
npm test       # data layer, menu positioning, branch-title & outline logic (49 tests)
npm run build  # tsc --noEmit + Vite production build
```

`PROJECT_CONTEXT.md` is the living source of truth for architecture decisions and
the maintenance history — read it before changing anything. The test suite
specifically guards the invariants that matter most: branch isolation from the
Main Line, journal de-duplication, annotation persistence, attachment safety,
menu positioning bounds, and branch-title generation.

### Releasing (automated on GitHub)

Releases are built and published entirely on GitHub-hosted Windows runners by
`.github/workflows/release.yml`; no local installer build or upload is needed.
After changes are merged and verified, push a semantic version tag:

```bash
git tag -a v1.0.1 -m "InnerTalk v1.0.1"
git push origin v1.0.1
```

The tag triggers `npm ci`, `npm test`, `npm run build`, and `npm run dist`, verifies
the installer checksum, and publishes `InnerTalk Setup <version>.exe` (Windows x64)
to the matching GitHub Release. Tags with a prerelease suffix (e.g. `v1.0.1-rc.1`)
publish as prereleases. Ordinary commits do not trigger releases. To troubleshoot,
inspect the failing step in the **Actions** tab; a failed run publishes nothing and
can be re-run safely once fixed. See `PROJECT_CONTEXT.md` for details.

### Known limitations in v1.0.0

- **Windows only:** the verified distributable is an NSIS Windows installer; no
  macOS or Linux packages are built or supported yet.
- **Single-device, local storage:** no cloud sync, accounts, or multi-device
  access; back up `innertalk.sqlite` and `attachments/` yourself.
- **No AI by design:** both sides of every conversation are written manually.
- **Unsigned installer:** Windows SmartScreen may show a warning on first run.
- **Testing scope:** automated tests cover the data layer and pure UI helpers,
  not end-to-end UI interaction.

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl`/`⌘` + `Enter` | Send message / save edit |
| `Esc` | Cancel editing, reply, or close menus |
| Right-click a message | Open its context menu (label, reply, branch, edit, move, delete) |

---

## License & Artwork

InnerTalk itself is released under the **ISC License** (see `package.json`).

The InnerTalk logo and the chess annotation artwork in `assets/` and
`public/chess/` were provided by the project owner and are used as-is. The
`.webp` chess glyphs should be license-verified before any public redistribution;
swapping them for equivalent SVGs is a drop-in change in `electron/db.cjs`
(`DEFAULT_ANNOTATIONS[].icon`).

---

<div align="center">

*InnerTalk — a personal intellectual notebook with the analytical depth of a chess
study application. The user writes freely in the Main Line, explores individual
thoughts through independent branches, and uses annotations and written analysis
to understand their own reasoning.*

</div>
