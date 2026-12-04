# Rich-text editor core

A rich-text editor where the document model is the single source of truth and
the DOM is purely a projection of it. React 18 + TypeScript (strict), no editor
library — the model, selection mapping, transaction/step system and history are
all built from scratch.

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

| Command             | Does                                       |
| ------------------- | ------------------------------------------ |
| `npm run dev`       | Vite dev server                            |
| `npm test`          | 324 tests across 19 files                  |
| `npm run coverage`  | Coverage over `src/core` and `src/dom`     |
| `npm run typecheck` | `tsc --noEmit`, strict                     |
| `npm run lint`      | ESLint, including the layer-boundary rules |
| `npm run build`     | Production build                           |

## Reading order

- **[ARCHITECTURE.md](ARCHITECTURE.md)** — the data structure, how DOM events
  become model updates, and how IME and HTML paste would be handled in
  production.
- **[DECISIONS.md](DECISIONS.md)** — the mark boundary rules, history
  coalescing rules, and everything else the editor commits to, with the
  rejected alternatives.

## Core features

| Feature                  | Where                                                                                                                  |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| JSON-serializable model  | `src/core/model/` — canonical form, validating parser, byte-stable round trip                                          |
| Model as source of truth | `src/react/EditorContent.tsx` + `src/dom/beforeinput.ts` — every browser edit is cancelled and re-applied to the model |
| Bidirectional selection  | `src/dom/positionMapping.ts` — `domPointToModel` / `modelPointToDom`, round-trip tested                                |
| Marks and boundaries     | `src/core/steps/transform.ts`, rules in [DECISIONS.md](DECISIONS.md#marks-and-boundaries)                              |
| Undo/redo                | `src/core/history/` — inverted steps, word-level coalescing, exact selection restoration                               |
| Toolbar                  | `src/ui/Toolbar.tsx` — active states derived from the same logic the model uses                                        |

## Also included

- **Schema registry** — marks, blocks, keymaps and input rules are registered
  data, not branches in a renderer. Adding strikethrough is one spec object and
  one union member.
- **Transaction inspector** — a live panel showing the model JSON and the
  transaction log, with a scrubber that replays the document. The most direct
  way to check the central claim.
- **Markdown input rules** — `# `, `## `, `- `, `1. `, `> `, `**bold**`,
  `_italic_`, `` `code` ``. Each is one undo away from the literal text.
- **Slash menu** — derived from the text before the caret rather than from a
  keystroke buffer, so it dismisses itself correctly on undo or a click away.
- **Invariant soak tests** — 3,200 randomised operations across 8 seeds, with
  every invariant re-checked after each one, plus "undo everything returns the
  exact starting document".
- **Structural sharing** — editing one block in a 1,000-block document leaves
  every other block reference-identical, so React re-renders one paragraph.
- **Accessibility** — `role="toolbar"` with roving arrow-key focus,
  `aria-pressed` reflecting real selection state, `aria-keyshortcuts`, focus
  returned to the exact model selection when a popover closes.
- **Exports** — JSON, HTML and Markdown, all generated from the model, never
  read back out of the rendered DOM.
- **Persistence** — autosaved to `localStorage`; an unparseable saved document
  is discarded rather than half-loaded.
- **Theme** — light and dark, with a manual toggle.

## Keyboard

| Keys                         | Action                         |
| ---------------------------- | ------------------------------ |
| `⌘/Ctrl + B` / `I` / `E`     | Bold / italic / code           |
| `⌘/Ctrl + K`                 | Link                           |
| `⌘/Ctrl + Z` / `⇧⌘Z`         | Undo / redo (`⌘Y` also redoes) |
| `⌘/Ctrl + ⌥ + 0…3`           | Paragraph, H1, H2, H3          |
| `⌘/Ctrl + ⇧ + 7` / `8` / `9` | Numbered, bulleted, quote      |
| `/`                          | Block menu                     |

Every shortcut except `⌘K` is registered in `src/core/schema/keymap.ts`. `⌘K`
lives in the app shell because it opens UI rather than producing a transaction.

## Layout

```
src/core/     pure TypeScript — model, selection, steps, history, schema, commands
src/dom/      the projection boundary — position mapping, beforeinput decoding
src/react/    provider, controlled contenteditable, memoized block renderer
src/ui/       toolbars, link popover, slash menu, transaction inspector
src/app/      shell, theme, persistence, sample document
```

Dependencies run one way, enforced by ESLint rather than by convention: `core`
cannot import React or touch `document`, `window`, `navigator` or
`localStorage`. If core cannot reach the DOM, the DOM cannot quietly become the
source of truth.

## Tests

Logic tests, not DOM snapshots.

- **Property tests** (`fast-check`): step inversion round trips over generated
  step sequences; `normalize` idempotence; `serialize`/`deserialize` equality;
  mapped positions always resolve.
- **Table tests**: mark boundary cases, history coalescing rules, input rules,
  URL sanitization, `beforeinput` decoding.
- **Soak tests**: seeded random operation streams checked against every
  invariant, and undo-to-identity.
- **jsdom**: the position mapping functions only — pure functions with a DOM
  argument, not snapshots of rendered output.

## Not built yet

IME composition and HTML paste are not fully built yet. Both have a
partial implementation shipped (a composition guard, plain-text paste) and a
full production approach written up in
[ARCHITECTURE.md](ARCHITECTURE.md#ime-and-paste).

Nested lists, tables and images are not representable in this schema; the
reasoning and the migration path are in [DECISIONS.md](DECISIONS.md).

Tested in Chrome and Safari on macOS. The `beforeinput` strategy is
standards-based and should hold in Firefox, but I have not verified it there.
