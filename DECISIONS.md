# Decisions

Rules the editor commits to, why, and what was rejected. Each one has tests
named after it.

---

## Marks and boundaries

### Toggling a mark over a partially marked range

**Rule.** If _every_ character in the range carries the mark, remove it.
Otherwise add it to all of them.

Selecting `**ab**cd` and pressing Bold gives `**abcd**`. Pressing it again gives
`abcd`.

**Why.** This is what Google Docs, Word, Notion and every native text field do,
and it matches what the button is telling you: the button is not pressed, so
pressing it turns the thing on. The alternative reading — "toggle" means invert
each character — produces `ab` plain and `cd` bold from a single click, which no
user has ever wanted.

**Consequence, stated plainly.** Toggle is therefore **not an involution** on a
partially marked range: two clicks do not return you to where you started. That
is intended. Exact reversal is undo's job, not toggle's, and undo _is_ exact —
mark steps invert by restoring the original slice rather than by applying the
opposite mark. There is a test for each half of this
(`transform.test.ts`, `invert.test.ts`).

**Rejected.** Per-character inversion (surprising), and "add unless the range is
entirely marked _and_ the selection starts inside a marked run" (unpredictable
from the user's side — the result depends on where you started dragging).

### What the toolbar shows

**Rule.** A mark is active when toggling would turn it _off_ — i.e. when every
character in the range carries it. With a collapsed caret: the queued marks if
any, otherwise the marks of the character **to the left**.

**Why.** The pressed state and the button's effect are then the same statement,
so the toolbar can never lie about what will happen. Left bias for the caret
because you are continuing the text you just typed.

Across a multi-block selection, active marks are the **intersection** — a mark
is shown only if it holds everywhere.

### Typing at a mark boundary

**Rule.** An inserted character inherits the marks of the character to its left.

**Why.** Left bias is what makes "type bold, keep typing, stay bold" work, and
it is the behaviour of every editor and every native input.

**Override.** Pressing Bold with a collapsed caret sets _stored marks_ — a mark
set queued on the editor state and consumed by the next character. Moving the
caret discards them. This is how you turn a mark on before typing, or off in
the middle of a bold run.

### Links are not toggles

Links carry data, so they cannot be a simple on/off:

| Situation                         | Behaviour                                                      |
| --------------------------------- | -------------------------------------------------------------- |
| Range selected                    | Applying a link **replaces** any link already inside the range |
| Caret inside a link               | The whole link is the target — the popover edits that link     |
| Caret outside a link              | The popover asks for text _and_ address, then inserts both     |
| Typing at a link's **right edge** | Does **not** extend the link                                   |
| Typing **inside** a link          | Does extend it                                                 |

**Why the right-edge exception.** It is the single most common way to
accidentally swallow following text into a link. Chrome's own contenteditable
and Google Docs both break the link at its trailing edge, so users already
expect it. It is a deliberate exception to left bias, implemented in `marksAt`
and tested in `text.test.ts` and `editor.test.ts`.

Links never enter stored marks, for the same reason.

**Mark equality includes `href`.** Two adjacent runs pointing at different URLs
never merge during normalization, which would otherwise silently join two links
into one.

### URL sanitization

**Rule.** Every href entering the model goes through `sanitizeHref`, which:

- strips control characters **first**, so `java\tscript:` cannot hide a scheme,
- allows only `http`, `https`, `mailto` and `tel` when a scheme is present —
  everything else (`javascript:`, `data:`, `vbscript:`, `file:`) is refused,
- passes through fragment and root-relative paths,
- promotes a bare host to `https://` and a bare address to `mailto:`.

**Why refuse rather than escape.** The model is what gets serialized, exported
to HTML, and reloaded. A hostile href that survives into the document is a
stored problem, not a rendering problem. The popover shows a visible reason for
the refusal rather than silently discarding input.

### Backspace at the start of a styled block

**Rule.** Backspace at offset 0 of a non-paragraph block converts it to a
paragraph. A second Backspace merges it into the previous block.

**Why.** Otherwise one keystroke at the wrong moment eats a heading and pulls it
into the paragraph above, and the only way back is undo. This is standard
behaviour and it makes the destructive action require intent.

### Enter

| Where                     | Result                                    |
| ------------------------- | ----------------------------------------- |
| Mid-block                 | Both halves keep the block type           |
| End of a heading          | New block is a paragraph                  |
| Anywhere in a list item   | New block continues the list              |
| On an **empty** list item | The item becomes a paragraph (leave list) |

**Why.** Splitting a heading in the middle means you are editing a heading;
pressing Enter at the end of one means you are done with it. Empty-item-exits
is the universal convention for getting out of a list without reaching for the
mouse.

Shift-Enter is mapped to the same behaviour as Enter. The model has no soft
line break, and I would rather have no feature than a second newline concept
that only exists in the view.

### Deletion granularity

Backspace deletes a **grapheme cluster**, not a UTF-16 code unit, via
`Intl.Segmenter`. Emoji, skin-tone modifiers and combining marks disappear in
one keystroke instead of decomposing into replacement characters.

---

## History coalescing

An entry holds inverted steps plus the selection on both sides. A transaction
joins the previous entry **only when all of these hold**:

1. both are plain typing, or both are plain deleting (`origin` matches, and is
   `input` or `delete`),
2. they are less than **500 ms** apart,
3. the caret has not moved in between — this edit starts exactly where the last
   one ended,
4. neither crosses a **word boundary**.

Everything else is its own atomic entry: structural edits (Enter, block type
changes), mark toggles, link changes, paste, input rules.

**Why each rule.**

- _(1)_ Typing then deleting is a change of mind. Folding them together makes
  one undo do two contradictory things.
- _(2)_ A pause is the clearest signal a user gives that they finished a
  thought. 500 ms is the usual figure and is a single exported constant
  (`COALESCE_WINDOW_MS`).
- _(3)_ Without it, typing here, clicking there, and typing again undoes as one
  action across two places — the caret appears to teleport and the user loses
  track of what was removed.
- _(4)_ Undo should remove a **word**, not a keystroke. Typing `one two` and
  pressing undo gives `one`, then nothing. Implementation: a break character
  (whitespace or punctuation) opens a new group unless the previous group
  already ended in one, so `one` and ` two` are the two groups.

Explicit breaks also happen on blur and on any toolbar interaction.

**Selection restoration.** Undo restores `selectionBefore`; redo restores
`selectionAfter`. Combined with mark steps inverting to the original slice, an
undo puts both the document and the caret back exactly. `history.test.ts` and
`soak.test.ts` both assert this.

**Rejected: document snapshots.** Simpler, and free given immutable data with
structural sharing. Rejected because inverses give precise undo of large
documents at a cost proportional to the edit, and because the step log is the
substrate a collaborative layer would rebase through. Snapshots would have to be
thrown away the moment that work started.

**Depth** is capped at 200 entries. Beyond that, the oldest entries are dropped
rather than growing without bound.

---

## Other decisions worth stating

**Positions are keyed by block id, not index.** An index-keyed position silently
means something different after an unrelated block is inserted above it. An
id-keyed one either resolves or is detectably stale.

**An empty block is `children: []`, not `[{ text: '' }]`.** One canonical
representation of "empty" rather than two. The view renders `<br>` for it, and
the position mapping handles that case explicitly.

**Lists are flat in the model and wrapped at render time.** `bullet_item` is a
block type like any other; consecutive ones are grouped into a `<ul>` by the
renderer. This keeps position arithmetic one-dimensional. The cost is that
nested lists are not representable — an honest limitation, and the alternative
is a nested document model that changes every position function.
See ARCHITECTURE.md for what I would do about it.

**A document that fails to parse is rejected, not repaired.** `deserialize`
throws with a JSON path rather than dropping the offending node. Half-loading a
document produces an editor whose invariants hold only for documents it wrote
itself.

**Input rules fire on single keystrokes only.** A multi-character insertion —
paste, autocorrect, an IME commit — never triggers `# ` or `**bold**`. Pasting
markdown source should give you markdown source. The trade-off is that a very
fast typist whose keystrokes get batched into one `insertText` will not see the
rule fire; that has not been reproducible in practice, and the alternative
(running rules on paste) is worse.

**The toolbar cancels `mousedown`, not just `click`.** Otherwise the editor
loses its selection before the command runs, and a toolbar button would act on
a range the user can no longer see.

**Input the schema cannot express is refused, not delegated.** `beforeinput` is
cancelled before it is decoded, and there is no branch that hands an event back
to the browser. Cmd-U emits `formatUnderline`; a browser allowed to apply that
would edit the document behind the model's back. Types that do map onto the
schema (`insertUnorderedList`, `insertOrderedList`, `formatRemove`) run the
equivalent command; the rest become `unsupported` and do nothing at all. The
sole exception is a composition, which cannot be cancelled — see
ARCHITECTURE.md.

**A preview is read-only, enforced in one place.** The transaction inspector
can show a past state, and while it does, `run()` refuses every command. Gating
it there rather than in each toolbar means a control added later cannot forget
to check, and the "editing is paused" banner cannot become a lie.

**Clipboard is served from the model.** Copy serialises the model's selected
range rather than reading `getSelection().toString()`. If the two ever
disagreed, the model is the one that is right — and having the copy path go
through the model means it is covered by the same tests.

**Restoring from the transaction inspector is a rollback, not a new edit.**
Picking entry 3 of 5 leaves the log at 3 entries, not 6. Two reasons. The log
would otherwise claim a history the document no longer has — entries 4 and 5
describe a future that was just discarded, and scrubbing back into them shows
documents the editor can no longer reach. And each entry holds a whole
`EditorState`, not just a document, so restoring puts the **undo stack** back
too. That matters: the undo stack holds inverse steps computed against a
specific document, so rewinding the document while keeping the stack means the
next undo applies inverses to a document they were never computed against, and
throws. Immutable state with structural sharing makes a whole state per entry
cost one pointer.

Undo, by contrast, _is_ logged — it is a real transaction that moves the
document forward in time. Rollback and undo are different operations and the
log treats them differently on purpose.

**Normalization at a transaction boundary is scoped to the blocks it touched.**
Every step is local to one block and names it, so `applyTransaction` calls
`normalizeTouched` with those ids rather than sweeping the document. Running
the full `normalizeDoc` there cost around 60% of the per-keystroke work on a
1,000-block document, all of it spent re-canonicalising blocks the edit never
went near.

`normalizeDoc` still exists and still walks everything — it is what `deserialize`
and the fixture builders use, because input we did not produce has no
guarantee of being canonical anywhere.

The scoped pass is kept as a safety net rather than deleted outright. Each step
already normalizes the block it produces, so in practice it finds nothing; the
value is that the canonical-form invariant is enforced at the transaction
boundary even if a future step forgets. It costs one Set lookup per block and
allocates nothing when there is nothing to fix.

What is _not_ claimed: that an edit is O(1) in document size. Locating a block
and copying the block array are both linear, and that is inherent to a flat
immutable array — changing one block allocates a new array of all of them. The
claim is narrower and true: the **work** is proportional to the edited block,
and what is proportional to the document is pointer traversal with no per-block
cost. Numbers are in ARCHITECTURE.md.
