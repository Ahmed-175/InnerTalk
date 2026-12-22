# Changelog

All notable changes to InnerTalk are documented here.

## [v1.0.0] — 2026-12-22

First stable public release of InnerTalk — a private, offline-first Windows
desktop notebook for written conversations with yourself (**Me / أنا** and
**Myself / ذاتي**). No AI, no accounts, no telemetry, no cloud.

### Main features

- **Manual inner dialogue:** two manually written participants, one-click sender
  toggle, roomy auto-growing editor with reading typography and keyboard shortcuts.
- **Non-linear nested branches:** branch any message with guided presets or a
  custom title; Main Line isolation enforced by the SQLite schema and tests;
  breadcrumbs, sibling tabs, branch tree, and `#` chips under originating messages.
- **Chess-inspired annotations:** 16 default labels, each with an icon and a
  short Arabic definition shown in the selection menu; custom labels with
  optional descriptions; smart popover positioning that never covers the message.
- **Daily journal (اليوميات):** one conversation per date, month calendar and
  previous entries.
- **Manual written analysis:** saved independently at message, branch, or
  conversation scope; never modifies original messages.
- **Rich content:** images (inline preview + viewer), PDFs (in-app viewer), file
  attachments stored safely outside SQLite, full Markdown typesetting, and
  syntax-highlighted copyable code blocks.
- **Message replies:** same-branch quoted references with click-to-jump, kept
  distinct from branches.
- **Search, organization & comfort:** global filtered search, topics, collapsible
  sidebar, right-click message context menu, adjustable reading size, light/dark
  themes, full Arabic RTL (plus English LTR) UI with bundled IBM Plex Sans Arabic.
- **Data ownership:** JSON export/import, raw `.sqlite` backup, complete erase,
  atomic database rewrites, and in-place migrations.

### Known limitations

- Windows only (NSIS installer); no macOS or Linux builds are provided.
- Single-device local storage: no cloud sync, accounts, or multi-device access.
- No AI integration by design.
- No automated end-to-end UI test suite; the 36 automated tests cover the data
  layer, annotation-menu geometry, and branch-title generation.
- Installer is unsigned, so Windows SmartScreen may display a warning on first run.
- The bundled `.webp` chess glyphs were supplied by the project owner; verify
  their license before third-party redistribution (see README.md).

### Installation

Download `InnerTalk Setup 1.0.0.exe` from the [v1.0.0 release](https://github.com/Ahmed-175/InnerTalk/releases/tag/v1.0.0)
and run the installer on Windows. To build from source with Node.js 20+ and npm:

```bash
npm install
npm test       # 36 tests
npm run build  # production build
npm start      # build + launch Electron
npm run dist   # Windows NSIS installer in release/
```

### Development

`main` is the frozen stable v1.0.0 baseline. Version 2 development happens on
`v2-dev`, with feature/fix branches and pull requests targeting `v2-dev`. See
`PROJECT_CONTEXT.md` for the architecture and maintenance history.
