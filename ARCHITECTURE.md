# Architecture

## In short

The whole design in one page; everything after this is the detail behind it.

- **The document is a plain JSON value**: flat blocks, each holding runs of text
  that carry a **set** of marks. Not a nested inline tree — a nested tree has
  many encodings of the same styled string, which destroys structural equality.
- **One canonical form.** `normalize` merges equal-marked neighbours, drops
  empty runs and orders marks, so one visual result has exactly one
  representation. Everything else leans on that.
- **Nothing mutates the document.** Every change is a transaction of small
  steps, each local to one block and each with an **exact inverse**. History
  stores inverses, not snapshots, which is what makes undo precise and is the
  substrate a collaborative layer would rebase through.
- **The DOM is never authoritative, not even for a frame.** `beforeinput` is
  cancelled _before_ it is decoded, the model is updated, and the view
  re-renders. There is deliberately no "let the browser handle it" branch.
- **Selection is first class and bidirectional.** Two pure functions map a DOM
  point to a model position and back; the caret is read from the browser and
  written back after every render.
- **Positions are keyed by block id, not index**, so they survive edits
  elsewhere in the document, and every step knows how to carry a position
  across itself.

Not built yet, with the production approach written up below:
[IME and paste](#ime-and-paste).

## The thesis

There is exactly one document. It is a plain JSON value. Everything else —
the `contenteditable` element, the selection, the toolbar's pressed states, the
exported HTML — is derived from it and never the other way round.

That sounds obvious and is easy to say while writing an editor that quietly
does the opposite: read the DOM after the browser mutates it, diff it, and
patch the model to match. That design _works_, but the DOM is authoritative for
the window between the keystroke and the diff, and every bug that matters lives
in that window.

So the DOM here is never authoritative, not even for a frame. The browser
announces what it _intends_ to do via `beforeinput`; we cancel it, apply the
equivalent change to the model, and re-render. The rendered tree changes only
as a result of a render, which means the model and the DOM cannot drift.

The one exception is IME composition, which cannot be cancelled. That is
covered in [IME and paste](#ime-and-paste).

## Layers

```
src/core/    pure TypeScript. model, selection, steps, history, schema, commands.
src/dom/     the projection boundary: model ↔ DOM positions, beforeinput decoding.
src/react/   React binding: provider, controlled contenteditable, block renderer.
src/ui/      toolbars, link popover, slash menu, transaction inspector.
src/app/     shell, theme, persistence, sample document.
```

Dependencies run one way only, and that is enforced rather than agreed:
`eslint.config.js` forbids `src/core` from importing React or referencing
`document`, `window`, `navigator` or `localStorage`. If core cannot reach the
DOM, the DOM cannot quietly become the source of truth. `src/dom` is likewise
forbidden from importing React, so the projection layer stays framework-neutral.

`src/core` has no React import and no browser API in it. It could be run in a
worker, on a server, or against a different view layer without changing a line.

## The document model

```ts
type Doc = { type: 'doc'; blocks: Block[] };
type Block = { id: BlockId; type: BlockType; attrs: BlockAttrs; children: TextNode[] };
type TextNode = { text: string; marks: Mark[] };
type Mark =
  | { type: 'bold' }
  | { type: 'italic' }
  | { type: 'code' }
  | { type: 'link'; attrs: { href: string } };
```

Blocks are flat. Inline content is a list of runs, each carrying a **set** of
marks. It is deliberately not a nested inline tree.

A nested tree admits many encodings of the same styled string —
`<b><i>x</i></b>`, `<i><b>x</b></i>`, `<b><i>x</i></b><b><i></i></b>` and so on.
Once there are many encodings of one result, structural equality stops meaning
visual equality, and everything downstream gets harder: you cannot compare two
documents, you cannot tell whether a transaction changed anything, and undo
comparison becomes a normalisation problem in disguise.

Marks-as-a-set on a run admits exactly one encoding, provided the model is kept
canonical. That is what `normalize()` is for.

### The normalization invariant

Every transaction ends in normalization. It:

- merges adjacent runs whose mark sets are equal (link marks compare by `href`,
  so two different links never merge),
- drops empty runs (an empty block is `children: []`),
- sorts marks into a fixed schema order so set equality is structural equality,
- guarantees at least one block, so the caret always has somewhere to live.

Two properties make it useful rather than decorative: it is **idempotent**, and
it **preserves object identity for anything it did not change**. The second one
is what the React layer's memoization rides on — see [Performance](#performance).

There are two entry points. `normalizeTouched` runs at the end of every
transaction over just the blocks the steps named. `normalizeDoc` walks the
whole document and is reserved for input we did not produce — parsing, imports,
fixtures. Sweeping the whole document on every keystroke was measurably the
most expensive thing an edit did; see [Performance](#performance).

`src/core/soak.test.ts` asserts the invariant after every one of 3,200 random
operations rather than trusting that the code paths maintain it.

### Serialization

`serialize` emits keys in a fixed order and omits empty `attrs` and empty
`marks`, so `serialize(deserialize(s)) === s` byte for byte.

`deserialize` is a validating parser, not a cast. Unknown block types, unknown
marks, links without an `href`, duplicate block ids and wrong schema versions
all throw a `DocParseError` carrying a JSON path (`$.doc.blocks[2].children[0].marks[0].type`).
A document we cannot fully understand is rejected rather than half-rendered —
the alternative is an editor whose invariants are only true for documents it
produced itself.

## Positions and selection

```ts
type Position = { blockId: BlockId; offset: number }; // offset = char index in the block
type Selection = { anchor: Position; head: Position };
```

Positions are keyed by **block id, not block index**. An index-keyed position
silently means something different the moment a block above it is inserted or
removed; an id-keyed one either still resolves or is detectably stale. There is
a `flatten`/`unflatten` pair for the cases that genuinely want a document-wide
integer (ordering, range arithmetic).

Two pieces do the real work:

**`mapPosition(doc, step, position, bias)`** carries a position across a step.
Insert before it and it shifts; delete around it and it collapses to the edge
the bias selects; split the block under it and it moves into the new block.
This is what lets undo restore the selection exactly rather than approximately,
and it is the hook a collaborative layer would rebase through. There is a
property test asserting that a mapped position always resolves in the resulting
document, for any document and any step.

**Stored marks** handle the collapsed case. Pressing Bold with no selection has
nothing to apply a mark to, so the intent is queued on the state and consumed by
the next inserted character. Moving the caret discards it. Without this, "press
Bold, then type" either does nothing or requires the view layer to invent state
the model does not have.

## Transactions and steps

Nothing mutates the document ad hoc. Every change is a `Transaction`:

```ts
{ steps, selectionBefore, selectionAfter, origin, time, historyBreak?, changedText? }
```

There are six steps:

| Step            | Meaning                                         |
| --------------- | ----------------------------------------------- |
| `replaceInline` | replace `[from, to)` in one block with new runs |
| `splitBlock`    | split a block at an offset into a new block     |
| `mergeBlocks`   | append the following block onto this one        |
| `setBlockType`  | change type and attrs                           |
| `addMark`       | add a mark across a range in one block          |
| `removeMark`    | remove a mark type across a range in one block  |

Every text edit — typing, deleting, pasting, an input rule — reduces to
`replaceInline`. Insertion is `from === to`; deletion is empty content. Having
one inline step rather than five means one place to get position mapping right.

**Cross-block deletion needs no dedicated step.** Deleting from `(b1, 3)` to
`(b3, 2)` is: empty the covered slice of each of the three blocks, then merge
twice. That keeps every step local to one block and therefore trivially
invertible.

### Inversion

Each step can produce its inverse against the document it applies to.
Inversion, not snapshotting, is what history stores.

Two step kinds are worth calling out:

- `mergeBlocks` inverts to a `splitBlock` that carries the absorbed block's
  **id, type and attrs**, captured from the pre-merge document. Otherwise undo
  would give you back a paragraph where a heading used to be.
- `addMark` and `removeMark` invert to a **`replaceInline` carrying the original
  slice**, not to the opposite mark step. Bolding a partially bold range is not
  undone by un-bolding it — only by restoring what was there. This costs memory
  proportional to the marked range, which is the right trade for exactness.

`src/core/steps/invert.test.ts` generates sequences of up to eight steps, each
against the document the previous one produced, and asserts the original
document is restored exactly. `src/core/soak.test.ts` does the same at the
command level over hundreds of operations.

## The projection

### Input

Two handlers, in this order:

1. **`keydown`** looks the event up in the keymap registry. If it matches, the
   event is cancelled and the bound command runs. Cancelling `keydown` also
   cancels the `beforeinput` the browser would have produced, so nothing runs
   twice.
2. **`beforeinput`** catches everything else — plain text insertion, autocorrect,
   mobile input, drag-drop. It **cancels first and decodes second**, so the
   decision to intercept never depends on recognising the input type.

That ordering is the important part. There is deliberately no "not ours, let
the browser have it" branch: an input type the schema cannot express — Cmd-U's
`formatUnderline`, `insertHorizontalRule`, `formatIndent` — decodes to
`unsupported` and is still cancelled. A single unrecognised type left to the
browser would be enough to make the DOM authoritative for a frame, which is
exactly the property this design exists to deny. The only event allowed to
proceed is a composition.

Where the browser's intent _does_ map onto the schema it is honoured rather
than dropped: `insertUnorderedList` and `insertOrderedList` toggle list blocks,
`formatRemove` clears marks, and `historyUndo`/`historyRedo` — which fire when
the user picks Undo from the browser's Edit menu — route into our own history
stack rather than letting the browser rearrange a tree it does not own.

Clipboard is handled on `copy`/`cut`/`paste`. Copy serialises the **model's**
selected range, not `document.getSelection().toString()` — if the two ever
disagreed, the model is the one that is right.

### Position mapping

`src/dom/positionMapping.ts` holds the only two functions that know both
coordinate systems.

`domPointToModel` finds the nearest ancestor carrying `data-block-id`, then
measures the text between the start of that block and the point using a
`Range`. Using a Range rather than manual traversal means text points, element
points, and the `<br>` placeholder inside an empty block all measure correctly
without special cases.

`modelPointToDom` walks the block's text nodes accumulating lengths. An offset
that lands exactly on a boundary between two runs resolves to the **end of the
earlier one** — left bias, matching the model's rule for which marks a typed
character inherits, so the caret looks like the text it just left.

There is a round-trip test over every interesting offset in a document
containing plain text, a bold run, a doubly-nested linked run, an empty block
and a heading.

### The selection loop

```
selectionchange → readDomSelection → setSelection(model)
                                          ↓
                                     render from model
                                          ↓
useLayoutEffect → writeDomSelection ──────┘
```

Caret movement is the one thing the user does directly to the DOM, so the model
learns about it by reading back. Everything else flows the other way. A
re-entrancy flag stops the write from re-triggering the read, and
`writeDomSelection` returns early when the DOM already matches, so an unchanged
selection costs nothing.

Every edit _also_ re-reads the browser selection before acting. That is
belt-and-braces against `selectionchange` ordering differences between engines,
and it means a stale model selection can never produce an edit in the wrong
place.

## History

Two stacks of entries, each holding inverted steps plus the selection on both
sides. Undo applies the inverses and restores `selectionBefore`; redo re-inverts
and restores `selectionAfter`.

Storing inverses rather than snapshots means an entry costs what the edit cost,
not what the document costs. It also means the history stack is already in the
shape a collaborative layer would need.

Coalescing rules are in [DECISIONS.md](DECISIONS.md#history-coalescing) with
their rationale; the short version is that a transaction joins the previous
entry only when both are plain typing (or both plain deleting), they are under
500 ms apart, the caret has not moved in between, and neither crosses a word
boundary. Anything structural is atomic.

## Schema registry

Marks and blocks are described as data — tag, nesting order, label, keyboard
shortcut, attribute projection — in `src/core/schema/specs.ts`. The renderer,
the toolbar, the slash menu and the HTML exporter all read that registry rather
than running their own `switch`.

Adding strikethrough is one `MarkSpec` and one member of the `Mark` union. No
renderer change, no toolbar change, no command change. `code` and `blockquote`
were both added this way after the registry existed, which is how I know the
seam is real rather than aspirational.

Keyboard bindings and markdown input rules are registered the same way.

## IME and paste

Neither is fully built yet, so here is what is actually shipped and
what I would build.

### IME

Composition **cannot** be cancelled — `preventDefault` on a composition-driven
`beforeinput` does nothing, and the browser will mutate the tree while the user
is mid-word. So the controlled strategy has to step aside.

_Shipped:_ a composition guard. Between `compositionstart` and
`compositionend` the editor suspends model updates, selection syncing and input
handling. On `compositionend` the block tree is remounted (a nonce in the React
key) which discards whatever the browser inserted, and the composed string is
applied as a single transaction. Undo therefore treats one composition as one
entry, which is the behaviour users expect.

This is correct for the common case and wrong at the edges: composing over a
selection that spans blocks, or an Android keyboard that composes the whole
line and re-emits it on every keystroke, will not survive it.

_Production:_ invert the strategy for the duration of the composition. Let the
browser own the affected text node, record which block was dirtied at
`compositionstart`, and on `compositionend` **diff the DOM text of that block
against the model** — a longest-common-prefix/suffix comparison is enough — and
emit one `replaceInline` for the difference. That is roughly what ProseMirror
does, and it is the only approach I know of that survives Android, where
`beforeinput` data is frequently `null` and composition spans arbitrary ranges.
It needs a per-engine test matrix, which is the real cost.

### Paste

_Shipped:_ plain text only. `text/plain` is read from the clipboard and turned
into a single transaction whose steps split blocks at the newlines, so pasted
paragraphs become paragraphs and the whole paste is one undo. `text/html` is
ignored entirely. The policy lives in a command rather than in the view: what a
newline means is a model decision, and the React layer only reads the
clipboard.

_Production:_ parse `text/html` in a detached document (never `innerHTML` on a
live node), then walk it against the schema rather than against a tag
denylist — an allowlist of what the schema can represent is the only version
that stays safe as the schema grows. Each DOM node maps to a block spec or a
mark spec or is unwrapped; anything unrepresentable contributes its text and
nothing else. `href` values go through the same `sanitizeHref` the link popover
uses. The output is a `Doc` fragment, normalised, and inserted with a single
transaction so one paste is one undo.

The thing that makes this tractable at all is that the parser's output is a
_model fragment_, not DOM. It cannot smuggle anything into the editor that the
schema cannot describe, because the schema is the only vocabulary it can emit.

## Performance

Four different things sound like "every keystroke does work", and only some of
them do:

| Layer        | Per keystroke?     | Why                                                            |
| ------------ | ------------------ | -------------------------------------------------------------- |
| Transaction  | yes                | one object plus one `replaceInline` step — the cheap part      |
| Undo entry   | **no**             | coalescing merges a typing run into one entry                  |
| React render | yes, but one block | `BlockView` is memoized on a block reference `normalize` keeps |
| DOM write    | yes                | the actual price of the projection, and the one worth paying   |

### What an edit costs

`normalize` preserves object identity for untouched blocks and every step
returns a new array holding the same references for blocks it did not modify,
so after typing a character exactly one block object is new and React
re-renders one paragraph.

The work inside a transaction is proportional to the **edited block**, not to
the document. What is proportional to the document is array bookkeeping: one
`findIndex` to locate the block, one `slice` to copy the array, one scan to
check which blocks the steps named, and two more lookups to clamp the
selection. Those are traversals of an array of pointers with no per-block work,
and they are inherent to representing a document as a flat immutable array —
any change to one block allocates a new array of all of them.

Measured on a 1,000-block document, per keystroke:

```
applySteps (one real step)          0.0059 ms   (0.0047 of it findIndex)
normalizeTouched (scoped)           0.0060 ms
full insertTextCommand              0.0308 ms
```

Against a 16 ms frame that is about 0.2%. Browser-side, the synchronous work
that blocks the event loop measures p50 0.3 ms / p99 2.1 ms at 1,000 blocks,
and is below timer resolution at ordinary sizes.

### Normalization is scoped, deliberately

`normalizeDoc` walks and re-normalizes every block. Running it at the end of
every transaction was costing 0.05 ms per keystroke on a 1,000-block document —
around 60% of the total — entirely on blocks the edit never went near.

Every step is local to one block and names it, so `applyTransaction` calls
`normalizeTouched` with just those ids instead. `normalizeDoc` is kept for
input we did not produce: parsing, imports, fixtures. That change made typing
2.6× cheaper on a large document.

The remaining scan in `normalizeTouched` is a safety net rather than dead
weight — each step already normalizes the block it produces, but re-checking at
the transaction boundary means the canonical-form invariant holds even if a
future step forgets. It costs a Set lookup per block and allocates nothing when
there is nothing to fix.

`src/core/performance.test.ts` pins all of this without timing assertions:
it builds a document whose blocks are deliberately non-canonical, edits one,
and asserts the others are still non-canonical afterwards — a direct
observation that they were not walked.

### The cost that stays

Every keystroke is a full model → render → DOM-write cycle. That is the price
of the projection and it is the one I would defend rather than optimise away:
skipping it for typing is exactly the read-back-and-diff design, which is the
design where the DOM is authoritative between frames. If the cycle ever did
become the bottleneck, the fix is to shrink the render — virtualise the block
list, split the provider so the status bar and inspector do not re-render with
the editor — not to hand the DOM back its authority.

## What I would build next

**Collaboration.** The step design was chosen with this in mind. Steps are
small, serializable, invertible, and already know how to carry a position
across themselves. The missing piece is `Step.map(other)` — rebasing a step
over a concurrent one — plus a version vector and a transport. History becomes
"undo my own steps, rebased over everyone else's", which is exactly why the
history stack stores steps rather than snapshots.

**A wider schema.** Tables, images, nested lists. Nested lists are the
interesting one: the current model is deliberately flat with list wrappers
applied at render time, which keeps position arithmetic simple. Real nesting
means either a depth attribute on the block (cheap, limited) or a genuinely
nested document (correct, and a rewrite of every position function). I would
start with the depth attribute and be honest that it is a staging post.

**Decorations.** Search highlighting, spellcheck squiggles and collaborator
cursors are all view-only overlays that must not enter the document. They want
a separate decoration set mapped through the same position machinery.
