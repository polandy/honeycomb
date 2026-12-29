# DUPLICATES-007 – The batch: *Keep suggested*, *Select all suggested* and the pair rule

- Status: implemented
- Area: duplicates
- Origin: owner approval of the duplicates concept 2026-12-12 (`docs/dev/plans/duplicates-concept.md`,
  *Groups and the keeper suggestion*, *Cleanup flow and safety*, *Where it sits in the UX concept*;
  mockup `docs/dev/mockup/duplicates.html`), build slice X6; the pair rule: owner approval of the
  duplicates overhaul 2026-12-18 (`docs/dev/plans/duplicates-folders-concept.md`, *3 · The keeper*),
  step D5, ADR 0121
- Depends on: DUPLICATES-002, DUPLICATES-004, DUPLICATES-006, DUPLICATES-008, SETTINGS-001

## Purpose

Cleaning a library one group at a time is slow. The user ticks the groups whose suggestion they
trust, or all suggested ones, and moves their other copies to the trash bin in one confirmed job.
A **pair rule** says which of two folders keeps its copies, with a preview of what it does.

## Behaviour

- **Which groups.** A group is *batchable* while it is clear (not *Needs a decision*, not *Check
  this one*) and the copies marked *Keep* leave at least one copy to remove; the marks are the
  suggestion unless the user changed them in the group detail. Every other group has a disabled
  tick and stays out of every batch; the tick says whether the group needs a decision or no copy of
  it is marked *Remove*, as when the others are locked or stay (DUPLICATES-006.27).
- **Ticks.** Each row of the list has a tick *Select group {name}*. *Select all suggested* in the
  toolbar ticks every batchable group of the tab shown and, when all of them are ticked, unticks
  them; it is disabled while none is batchable.
- **The bar.** While a group is ticked, a bar reads "Keep suggested in 24 groups" and "31 copies (45
  files) to the Nextcloud trash bin · saves 612 MB" (the removed files, sidecars included), with
  the button *Review and move to trash…*. The bar is fixed above the thumb zone on a phone.
- **The confirmation** is the dialog of DUPLICATES-006.4 for all ticked groups: it lists the groups,
  the copies, the files and the space, says in how many groups the merge writes into the kept copy,
  and goes to the trash bin only. *Cancel* has focus; nothing is selected for removal.
- **The job** is the cleanup job of DUPLICATES-006 with one removal per ticked group in list order;
  the merge, the keeper re-check, *Stop*, the report, *Try again* and *Restore all* are the same.
  Confirming clears the ticks.
- **Protected originals.** While the admin protects the originals (ADR 0079) there are no ticks and
  no bar; the toolbar says "Removing is switched off by your admin".
- **The pair rule.** A folder pair (DUPLICATES-008) has one rule: *Keep the copies in A*, *Keep the
  copies in B* or *Decide per group* (no rule, the default). It is the first keeper rule
  (DUPLICATES-002, rule `folder`) and writes nothing to files. `PUT
  /api/v1/duplicates/folders/rule` with `{"a": "<path>", "b": "<path>", "keep": "<a or b>" | null}`
  (paths relative to the user's files) stores it, replacing the pair's earlier rule, and answers
  `{"a", "b", "keep"}`; the pair's `keep` (`"a"`, `"b"` or null, by the pair's own sides) and state
  `rule` show it in the folder pairs. *Decide per group* is stored too, so it also sets aside a
  migrated rule for that pair.
- **The preview.** `GET /api/v1/duplicates/folders/preview?a=<path>&b=<path>&keep=<path>` computes
  the groups of the library roots with that rule in place of the pair's stored one, changing
  nothing, and answers for the groups with a copy in both folders: `{"groups", "follow", "decide",
  "check", "reasons": {"<reason>": n}, "merge": {"ratings", "tagSets", "flags", "labels",
  "keepRaw"}}`. A group **follows** when it is `clear` and its keeper lies in the kept folder; it is
  **decide** when its status is `decide`; every other group is **check**. `reasons` counts the
  groups that do not follow by their reason (DUPLICATES-002), and `other-folder` for a clear group
  whose keeper lies in a third folder. `merge` counts the follow groups whose keeper the merge of
  DUPLICATES-006.1 changes: a higher rating, added tags (one tag set per keeper), a merged flag,
  a colour label, *Keep RAW*. It reads no file: ratings, labels, tags and what a sidecar says of a
  flag or *Keep RAW* are those the server has read so far (DUPLICATES-006, *What the copies hold*),
  so `merge` can miss a change or count one the merge will not make. Nor does it check which copies
  stay (DUPLICATES-006.27), so `follow` counts a group of which no copy may go.
- **Errors** of both routes (APP-004): a path outside the library roots, empty or malformed, `400
  bad-path`; the same folder twice, or a `keep` that is neither folder (or missing in the preview),
  `400 bad-value`; a path that is no folder `404 folder-not-found`; a pair with a folder of kind
  `selection` or `slideshow` `400 locked`, since its copies belong to *Selection folders*. Nothing is
  written on any error.
- **The migration of the folder priority.** The settings list `duplicateFolders` (SETTINGS-001.42)
  is gone. The first time the server reads a user's rules and finds the old list, it turns each
  entry, in list order, into a **migrated rule** "this folder wins over every partner" by the
  folder's file id, drops an entry whose folder is gone, and then removes the list (ADR 0121). The
  migrated rules keep the keeper the list chose, except where DUPLICATES-002 now says *Check* or a
  copy is locked.
- **On the page.** The pair's groups in *By group* (DUPLICATES-004) open under the fieldset *Rule
  for this pair*: three radio buttons, *Keep the copies in {folder}* for each side (the folder's
  own name; *Suggested* on side `a` when its kind ranks before side `b`'s) and *Decide per group*.
  Arrow keys move between them, as in every radio group. Picking one saves it at once; a pick made
  while one saves is saved after it, the last one only. On success the folder pairs and the groups
  load again, since the keepers change. A failed save puts the pick back to the stored rule and
  says "Could not save the rule. Try again."; the pair keeps its state. A pair with a selection or
  slideshow folder shows no radios.
- **The preview on the page**, a polite live region below the radios: with a rule, "{n} follow the
  rule · {n} decide · {n} check", a line per cause ("Needs a decision: flags disagree, burst frames
  or nothing tells the copies apart.", "Check: the other copy is larger or has a RAW, has no
  capture time, or the keeper lies in another folder.") and "The merge writes into the keepers: 37
  ratings, 12 tag sets, 5 flags." (or "nothing"); without one, "Pick a rule to see what it would
  do. Nothing changes until you review." While a group follows the rule, a line below the merge
  says "These counts can be incomplete or wrong: they hold only what honeycomb has read so far.
  Before anything moves, the confirmation reads the files." A failed preview says "Could not load
  the preview." with *Try again*.
- **Review and move… on a pair.** While an opened pair has a stored rule (*Keep the copies in A* or
  *in B*) and a group of the pair **follows** it (clear, its suggested keeper in the kept folder, a
  copy to remove as its *Keep* marks stand), and no group is ticked, a bar reads "{n} groups follow
  the rule" and "{copies} copies ({files} files) to the Nextcloud trash bin · saves {space} · {m}
  stay" ({m}: the pair's groups that do not follow), with *Review and move…*. It opens the
  confirmation of DUPLICATES-006.4 for exactly the follow groups, summed per source folder
  (DUPLICATES-006.16) with the line "{m} groups stay for you to decide."; confirming starts one
  cleanup job of them in list order, with *Stop* between groups, the report and *Restore all*. A
  group that needs a decision or a check, or whose keeper lies in a third folder, is never in it.
  The server re-checks each keeper (DUPLICATES-006.7), so a group that changed since the scan is
  skipped. Without a rule, with *Decide per group*, with no follow group or for a selection pair
  there is no bar.
- **Protected originals** remove nothing, but the rule and its preview stay: saving a rule writes
  nothing to files; the pair has no *Review and move…* bar.

## Acceptance criteria

### DUPLICATES-007.1 – Which groups a batch takes

- **Given** groups that are clear, need a decision, need a look, or keep every copy
- **Then** only the clear groups with a copy to remove have an enabled tick; with none batchable,
  *Select all suggested* is disabled, and the tooltip of a disabled tick says whether a decision is
  missing or no copy is marked *Remove*

### DUPLICATES-007.2 – Select all suggested

- **Given** a list with batchable groups under a tab
- **When** the user ticks *Select all suggested*
- **Then** exactly the batchable groups of the tab shown are ticked, in list order, and unticking
  it unticks them

### DUPLICATES-007.3 – The bar counts the removal

- **Given** ticked groups
- **Then** the bar names the groups, the copies, the files (sidecars included) and the space of the
  copies not kept, as the group detail's *Keep* and *Remove* marks stand, and it is gone when
  nothing is ticked

### DUPLICATES-007.4 – The batch is confirmed first

- **When** the user presses *Review and move to trash…*
- **Then** the dialog lists groups, copies, files, space and the merge, *Cancel* has focus,
  and *Cancel* removes and changes nothing, the ticks included

### DUPLICATES-007.5 – One job for the batch

- **When** the user confirms
- **Then** the ticked groups are cleaned as one job (DUPLICATES-006.5) in list order and the ticks
  are cleared

### DUPLICATES-007.6 – Protected originals

- **Given** `protect_originals` on
- **Then** the list has no ticks and no *Select all suggested*, and the page says "Removing is
  switched off by your admin"

### DUPLICATES-007.7 – The pair rule picks the keeper

- **Given** a pair rule *Keep the copies in A* for the folders A and B, and a group with a copy in
  each
- **When** the groups are listed
- **Then** the copy in A is the suggested keeper with the rule `folder`, the pair's `keep` is the
  side of A and its state `rule`; with *Decide per group* the other rules decide and the state is
  `no-rule`

### DUPLICATES-007.8 – The folder priority migrates into rules

- **Given** the old list `duplicateFolders` `["/Photos/Originals", "/Gone", "Backup"]`, of which
  `Gone` no longer exists
- **When** the server first reads the user's rules
- **Then** it stores the migrated rules `Photos/Originals` then `Backup`, removes the list, and
  suggests the same keepers the list did; a second read migrates nothing again

### DUPLICATES-007.9 – Saving a rule and its errors

- **When** the user puts `{a, b, keep}` for two folders below the roots
- **Then** the rule is stored and the answer names it; the same folder twice or a `keep` outside
  the pair is `400 bad-value`, a path outside the roots `400 bad-path`, no folder `404
  folder-not-found`, a selection or slideshow folder `400 locked`, and nothing is stored

### DUPLICATES-007.10 – The preview counts what the rule would do

- **Given** a pair with a group that follows *Keep the copies in A*, one that needs a decision for
  flags that disagree, one whose copy in B is larger, and a keeper whose rating and tags the merge
  would raise
- **When** the preview of that rule is read
- **Then** it answers 3 groups, 1 follow, 1 decide, 1 check, the reasons `flags-disagree` 1 and
  `other-larger` 1, the merge 1 rating and 1 tag set, and no rule is stored

### DUPLICATES-007.11 – The radio group by keyboard

- **Given** a pair's groups open in *By group*
- **When** the user tabs into *Rule for this pair* and presses the arrow keys
- **Then** the next radio is picked and saved, the preview shows its numbers in the live region,
  and *Decide per group* shows "Pick a rule to see what it would do"; each choice's tooltip (APP-002)
  says that choice's words; at 390, 768 and 1280 px

### DUPLICATES-007.12 – A failed save is not shown as saved

- **Given** a save that fails
- **When** the user picks a rule
- **Then** the stored rule stays picked, the page says "Could not save the rule. Try again.", and
  the pair's state is unchanged

### DUPLICATES-007.13 – Protected originals still save a rule

- **Given** `protect_originals` on
- **When** the user picks a rule for a pair
- **Then** it is saved and its preview shown, while the list has no ticks

### DUPLICATES-007.14 – Review and move… takes the groups that follow the rule

- **Given** a pair with the rule *Keep the copies in A*, one group that follows it, one that needs a
  decision and one whose keeper lies in a third folder
- **Then** the bar reads 1 group, its copies, files and space and "2 stay", and *Review and move…*
  confirms and cleans exactly the following group; without a rule, under protected originals or
  while a group is ticked there is no bar

### DUPLICATES-007.15 – Review and move… at every width

- **Given** a pair whose rule groups follow, at 390, 768 and 1280 px
- **When** the user presses *Review and move…*
- **Then** the dialog shows the source folder with its copies, *Cancel* has focus, and after
  *Move … to trash* the job shows a progress bar with *Stop*, then the report

### DUPLICATES-007.16 – A pair run ends like every cleanup

- **Given** a pair run whose second keeper changed after the list was read, or whose first merge
  fails, or during which the admin switches on *protect originals*
- **Then** the changed group is skipped as *changed since the scan* and the other moves, the failed
  merge keeps its group with *Try again*, and protected originals end the run with nothing more
  moved (DUPLICATES-006.3, .7, .9)

### DUPLICATES-007.17 – The preview says its merge counts can be incomplete

- **Given** a pair with a rule whose preview has a following group
- **Then** the line below the merge says the counts can be incomplete or wrong and that the
  confirmation reads the files, also when the merge names nothing
- **Given** a preview with no following group
- **Then** there is no such line

## Out of scope

- A batch that removes a group the rules could not decide, or one with a copy to check.
- Remembering the ticks after a reload.

## History

| Date | Change |
|---|---|
| 2026-12-13 | Written with the batch, *Select all suggested* and the folder priority (slice X6) |
| 2026-12-18 | The folder priority becomes the pair rule with its preview; the list migrates into rules (overhaul step D5, ADR 0121) |
| 2026-12-19 | *Review and move…* on a pair for the groups that follow its rule and how a pair run ends (overhaul step D8) |
| 2026-12-28 | The preview says its merge counts can be incomplete (.17) |
| 2026-12-28 | A choice's tooltip says the choice instead of the radio group's internal name (.11, honeycomb-833) |
| 2026-12-29 | A group of which no copy may go cannot be ticked, and its tick says so (DUPLICATES-006.27) |
