<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Copies and similar photos, from the loupe (concept)

Status: **approved by the owner on 2026-12-18**, as proposed (variant A for both open questions).
It builds on the finished duplicates overhaul (D1–D9) and the series compare. Interactive mockup:
[`docs/dev/mockup/loupe-similar.html`](../mockup/loupe-similar.html), open it in a browser, no
build: it plays the chip states, the group view with both sections and the scope chips, the review
dialog, desktop, iPad and phone, light and dark host theme. Look-up API: [ADR 0123](../adr/0123-lookalikes-lookup-for-one-photo.md).

A chip in the loupe's title row says "3 copies · 6 similar" after a short look-up. One tap or `S`
opens one group: the copies (anywhere, as Duplicates finds them) and the similar photos (only this
folder, its sibling folders and its parent). There you keep the best, reject the rest and move
copies to the trash bin. Everything reuses Duplicates and the series compare: no second engine and
no new table.

## The owner's decisions (2026-12-18)

- Variant A for both open questions: the chip in the loupe's title row, and the full-stage group view.
- Look-up on demand on the server; no precomputed table.
- Similar photos are searched only in the photo's own folder, its sibling folders and its parent
  folder (not recursive). Copies come from anywhere, as Duplicates finds them.
- Selection and slideshow folders are locked, as in D7.
- One model with Duplicates (D1–D9) and the series compare.

## Diagnosis: the pieces exist, the per-photo question does not

| Piece | Today | Reuse | Missing |
|---|---|---|---|
| Exact copies | `honeycomb_content_hashes` (SHA-256, only for files whose size collides), ADR 0097; tier 2 *Same image*: dHash ≤ 6 of 64 bits plus aspect, capture-second and camera gates (DUPLICATES-002) | Grouping, keeper rules, folder kinds (ADR 0119, 0120), merge (DUPLICATES-006), `POST /duplicates/trash` with keeper re-check, 400 locked | No look-up for one file: `GET /api/v1/duplicates` takes a subtree path and recomputes per request (ADR 0110) |
| Visual hash | `honeycomb_hashes(file_id, etag, hash)`, dHash method 1, from the server job (ADR 0098) and the browser workers (ADR 0024) | Same hash, same distance | Indexed by file id only; no near-hash index |
| Series | `src/logic/series.ts`: per camera ≤ 30 s and ≤ 10 bits, in the browser over the open folder set | The ≤ 10-bit threshold, `SeriesCompareCard`, *Pick this, reject the rest* | Finds nothing minutes apart, in a sibling folder or outside the listing |
| Similarity page | `SimilarityView.vue` queues server hash runs (SERIES-004, -011) | `POST /visual-hashes/runs` for *Compare n more photos* | No view of results |
| Loupe | `LoupeTitleRow.vue`: name, context path, file kind chip, series hint, position, More | Reserved title-row slots, status pill, More menu | No slot for copies or similar. Free letters: A, H, K, L, O, Q, S, V, W, Y |
| Decisions | `honeycomb_decisions`, `PUT /flags`, client undo | Flags and undo | The cull writes flags for the open folder set only |
| Safety | `protect_originals` → 403 on trash and move (ADR 0079); `/trash/restore` and the D7 run log | Unchanged | None |
| Statistics | STATS-001 daily counters; D8 `duplicates_removed_*` as a sub-count of trashed | Flags count as decisions | No new counter |

## Cost: a scoped look-up is cheap enough to run on every dwell

The scope is this folder plus its siblings plus its parent, only their own photos. For a year folder
with 12 trips that is about 10,000 photos. The server reads their file ids from the file cache by
parent id, joins `honeycomb_hashes` and compares one 64-bit hash against each. Copies are one indexed
SHA-256 look-up plus the tier-2 gates. Estimates, to be measured with the PHPUnit benchmark fixture:

| Step | Estimate |
|---|---|
| Exact copies (size + SHA-256 index) | about 5 ms |
| *Same image*, scan of 100k user hashes | 150–300 ms |
| Similar, 10k scoped hashes | 30–80 ms |
| Precomputed table read (rejected) | about 3 ms |

The first three run in one request, so about 50–300 ms per photo, hidden by the 400 ms dwell.

- **Recommended: on demand, server-side, cached.** `GET /api/v1/photos/{fileId}/lookalikes?scope=own,siblings,parent`,
  fired after the photo has been shown for 400 ms (paging fast fires nothing) and aborted on the next
  photo. The browser caches the answer by file id and etag for the session; a trash, move or flag
  change in the group clears that entry. When a size collides but no SHA-256 exists yet, the request
  hashes at most 8 candidates on the spot (through `OCP\Files`) and answers "not checked yet" for
  the rest.
- **Rejected: precomputed pairs.** Needs a new table, an invalidation on every hash, move, trash and
  rename, and competes with the duplicates engine. It saves at most ~250 ms, which the dwell hides.
- **Rejected: in the browser.** It would list every sibling folder (12+ listings, up to 60,000
  entries each): far slower on an iPad and a repeat of the server's work.

## 1 · The loupe signal: a chip that reserves its room

The title row gets one chip after the series chip, in a slot reserved at 148 px (icons only below
520 px). It reads *Checking…* (spinner, F1), then *3 copies · 6 similar*, *1 copy* or *6 similar*.
With nothing found it shows a quiet ≈✓ icon named "No copies or similar photos". On failure it
reads *Check failed* and a tap tries again. Nothing moves when the answer arrives (design concept
§5.5). The chip, `S` and *More › Copies and similar…* all open the group.

## 2 · The group view

The group is part of the stage family, like the series compare: dark, full screen, *Back to the
photo* or `Esc`. It has two sections.

- **Copies** (the same photo in another file, from anywhere in the library, the same answer the
  Duplicates page gives). These are the D5 copy rows: path shortened in the middle, folder kind
  badge, verdict in words (*Keep*, *Remove*, *Locked: selection folder*), facts and *Why*. The
  overrides keep D5's words. One red action, *Move n copies to trash…*, opens D6's review dialog: per
  source folder, with the keeper and the merge ("1 rating, 2 tags into the keeper").
- **Similar** (looks alike, ≤ 10 bits, in the scope, copies left out). Cards sorted by closeness, the
  shown photo first. Each card has the file name, its folder, the closeness in words (*Almost the
  same* ≤ 4, *Very close* ≤ 7, *Close* ≤ 10), the time offset ("+3 s", "+4 min", "other day"), a
  series badge, and *Pick*, *Reject* and *View*. *Pick this, reject the other n* (`Shift+P`) is one
  undo step. *Move n rejected to trash…* is offered once something is rejected.

## 3 · The search scope

Three chips above the results: *This folder (1,208)*, *Sibling folders (11 · 9,412)*, *Parent folder
(37)*. All are on by default, each can be switched off, remembered per device. Subfolders of the
photo's own folder are not in the scope; exact copies there still show under Copies. Photos without
a hash are counted: "145 not compared yet · Compare them" queues the server hash run for the scope
folders (SERIES-011).

## 4 · Selection and slideshow folders

They follow D7: their copies show as *Locked: selection folder* with *Open in Selection folders*, and
are never trashed or rejected here (the server refuses with 400 locked). A similar photo in such a
folder shows read-only with the same badge and is left out of *reject the rest*, so a later *Delete
rejected* cannot reach it. Once the folder is *Resolved* there, the lock goes away.

## 5 · One model with Duplicates and series

Copies come from the D2 grouping engine, asked for one file. The new look-up shares its code, and a
group dismissed as *Not duplicates* stays dismissed in both places. The Duplicates page stays the
tool for whole folders; the group view links to it ("Open this group in Duplicates"). Within the
folder, the series stays the burst tool: similar cards carry the series badge and the loupe's ⧉ chip
still opens the series compare.

## 6 · Safety

- Copies go to the trash bin only (DELETE-001 without permanent), with the keeper's etag and hash
  re-checked on the server and the merge written first. The D7 run log gives *Restore* after a
  reload. The last copy is never removed.
- Similar photos are only flagged: one undo step with a toast and `Ctrl+Z`. Trashing them goes
  through the usual review dialog.
- `protect_originals`: the look-up and the flags stay; the trash actions are replaced by "Removing
  is switched off by your admin".
- Rejecting a photo in a done sibling folder is allowed. The folder stays done (FOLDERS-006), and the
  card says "in a done folder".

## 7 · Keyboard and screen reader

`S` (free in every key map) opens and closes the group. In the group, arrows move between rows and
cards (roving tabindex, one Tab stop per section). `P`, `X` and `U` flag the focused card,
`Shift+P` picks it and rejects the rest, `Enter` views it full screen, `Esc` goes back. The chip's
name is "Copies and similar: 3 copies, 6 similar photos". While checking it carries `aria-busy`, and
the loupe's status region says the result once.

## 8 · Statistics

No new counter. Flags set in the group count as decisions (`pictures_rejected` and others), as in
the cull. Copies moved to the trash bin count in D8's `duplicates_removed_*`, a sub-count of trashed;
a restore subtracts them.

## Flow

Loupe on a photo → chip *3 copies · 6 similar* → `S` opens the group → focus the sharpest, `Shift+P`
→ *Move 1 copy to trash…* → *Back*, the loupe moves on. Failure: the chip says *Check failed*, a tap
tries again; "1 folder could not be read" is a note above the results of the rest.

## Variants

| Open question | A (chosen) | B | C |
|---|---|---|---|
| How the loupe signals it | Chip in the title row, looked up after a 400 ms dwell | Status pill over the photo's top edge for 3 s: no title row width, missed once it fades | On demand only (More, `S`): no server load, but the owner wants to see whether there are any |
| Where the group opens | Full stage, like the series compare | Side panel (430 px), a sheet on the phone: small cards, half-size photo on the iPad | – |

## Rules the mockup keeps

- No sideways scroll at 390 px: rows wrap, the cards are a fluid grid, the action bar wraps.
- Every target is at least 44 px under a coarse pointer (`var(--default-clickable-area)`); flag
  buttons are 64 px in the loupe.
- Paths are shortened in the middle by a width budget per device; the first and last segments stay
  whole, the full path is in `title` and the accessible name (D1's `PathText`).
- Verdicts, closeness and kinds are words, never colour alone. Progress is a progressbar with text,
  and the result is spoken once.
- The confirm dialog starts on *Cancel* and its red button names the count; on the phone it is a
  bottom sheet.
- Reduced motion: no spinner rotation and no skeleton sweep.
- The stage is dark in every theme (design concept §3.2); the dialog and the toast follow the host theme.

## Decisions

| Question | Choice | Why | Alternatives |
|---|---|---|---|
| Look-up timing | Automatic after a 400 ms dwell, cached by file + etag | The owner wants to see it; paging fast stays free | On demand only; prefetch neighbours |
| Computation | Server, on demand, no new table | 50–300 ms; no invalidation; reuses D2 | Precomputed pairs; the browser |
| Loupe signal | Chip in the title row | Visible without a tap, no layout shift | Status pill; More menu only |
| Group surface | Full stage | Room to compare; one layout everywhere | Side panel / sheet |
| Group theme | Dark in both themes; dialog and toast follow the host | Photos are judged on a dark surround | Themed page |
| Similar threshold | ≤ 10 of 64 bits, no time gate, a star around the shown photo | Same number as series; a star cannot chain a whole trip | ≤ 6 bits; transitive clusters |
| Copies scope | Whole library, as Duplicates | The owner's rule names the scope for similar only | The same 3-folder scope |
| Own subfolders | Not in the similar scope | The owner listed own, siblings and parent only | Include direct children |
| Parent and siblings | Their own photos, not recursive | Keeps the scope near the trip and bounded | Whole parent subtree |
| Scope control | Three chips, all on, remembered per device | Visible and narrowable | Fixed; a slider |
| Culling similar photos | Flags (reject), trash only through review | Different photos: reversible first | Trash directly |
| Culling copies | D6 review dialog, merge into the keeper, D7 restore | One removal path with Duplicates | Reject the copies |
| Selection/slideshow photos | Locked in both sections, hand-off to Selection folders | D7 lock; a reject would let *Delete rejected* trash them | Allow reject |
| Missing hashes | Count them, offer *Compare them* (server hash run) | Honest; reuses SERIES-011 | Hide the count; hash in the browser |
| Very large group | The 24 closest, then *Show n more*, with a hint to narrow the scope | Keeps the view fast | Paging; raise the threshold |
| Key | `S` | Free in every key map, mnemonic "similar" | `A`; `Shift+D` |
| Statistics | No new counter | Flags and D8 already count it | A `similar_rejected` sub-count |
| Done sibling folder | Flags allowed, folder stays done | FOLDERS-006; nothing reopens a folder | Read-only |
| Glossary | New term *similar photo* | One word per thing | Look-alike; near duplicate |

## Task breakdown

One PR each, in order; each carries its spec or concept update and a real-render e2e at 1440×900,
1194×834 and 390×844. L0 (this PR) moves the concept into `docs/dev/plans/` with the mockup, the ADR
and the glossary term. The owner's sign-off for L1 onward is given (2026-12-18).
