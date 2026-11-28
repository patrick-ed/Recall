# Recall — Anki-style flashcards for Windows and macOS

A desktop spaced-repetition app built with Electron. Ships with starter decks, including
**121 UK MPharm Year 3 cards** across six topics.

## Download / install

Build output goes in `dist/`:

| File | Platform | Notes |
|---|---|---|
| `Recall-Setup-1.0.0.exe` | Windows 10/11 (x64, runs on ARM via emulation) | Installer with Start Menu and desktop shortcuts. No admin rights needed. |
| `Recall-Portable-1.0.0.exe` | Windows | Single file, no install. Runs from anywhere, including a USB stick. |
| `Recall-1.0.0-arm64.dmg` | macOS (Apple Silicon) | Drag to Applications. |

> **Unsigned builds:** Windows SmartScreen will say "Windows protected your PC". Click
> **More info → Run anyway**. On macOS, right-click the app → **Open** the first time.
> Code-signing certificates remove these warnings; see *Signing* below.

## Develop

```sh
npm install          # first time only
npm start            # run the app
npm test             # scheduler, parser and Markdown tests
npm run dist:win     # Windows installer + portable .exe → dist/
npm run dist:mac     # macOS .dmg → dist/
npm run dist         # both
```

Windows builds are produced directly on macOS; no Windows machine or Wine needed.

`npx electron test/smoke-main.js /tmp/shots` drives the real UI (with a throwaway data folder)
and saves screenshots.

## Features
- Decks with per-deck daily limits for new cards and reviews
- Anki scheduling (SM-2): Again / Hard / Good / Easy with next-interval previews,
  1m/10m learning steps, 10m relearning, ease factor, learn-ahead
- Undo answers, edit the current card, Markdown formatting (**bold**, *italic*, `code`, links),
  optional reversed cards
- Card browser: search, sort, deck filter, inline editing with preview, suspend, forget, delete
- Statistics: today's totals, 30-day retention, review history, 30-day forecast, maturity
- Import tab/comma-separated text (including Anki "Notes in Plain Text" exports), export decks
- Back up and restore the whole collection (move cards between computers)

## Keyboard
| Key | Action |
|---|---|
| Space / Enter | Study now · show answer · grade "Good" |
| 1 2 3 4 | Again / Hard / Good / Easy |
| E | Edit current card |
| Ctrl/⌘ Z | Undo last answer |
| Esc | Leave study session |
| Ctrl/⌘ N · Ctrl/⌘ Shift N | Add card · New deck |
| Ctrl/⌘ Shift I · Ctrl/⌘ Shift E | Import · Export |
| Ctrl/⌘ 1 / 2 / 3 | Decks / Browse / Statistics |

## Data
Stored as JSON in the user data folder (**File → Show Data Folder**):
- Windows: `%APPDATA%\Recall\recall-data.json`
- macOS: `~/Library/Application Support/Recall/recall-data.json`

On first launch on a Mac, a collection from the original SwiftUI version of Recall
(`collection.json`) is migrated automatically.

## Project layout
```
main.js            Electron main process: window, menus, file dialogs, persistence
preload.js         Safe bridge between main and UI
src/core.js        Scheduler, queues, import/export parsing, Markdown (shared with tests)
src/app.js         UI
seed/              Starter decks loaded on first run
decks/             Pharmacy deck source (pharmacy_y3.py) and importable .txt files
test/              Unit tests and UI smoke test
legacy-macos-swift Original native SwiftUI version (no longer maintained)
```

## Signing (optional)
- **Windows:** set `CSC_LINK` / `CSC_KEY_PASSWORD` to a code-signing certificate, or use Azure
  Trusted Signing. See the electron-builder docs.
- **macOS:** remove `"identity": null` from `package.json` and build with a Developer ID
  certificate, then notarise.

Pharmacy content reflects UK practice (BNF / NICE / MHRA) as of 2024–25. Check exam-critical
details against the current BNF and your course materials.
