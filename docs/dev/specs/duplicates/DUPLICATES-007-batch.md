# DUPLICATES-007 – The batch: *Keep suggested*, *Select all suggested* and the folder priority

- Status: implemented
- Area: duplicates
- Origin: owner approval of the duplicates concept 2026-12-12 (`docs/dev/plans/duplicates-concept.md`,
  *Groups and the keeper suggestion*, *Cleanup flow and safety*, *Where it sits in the UX concept*;
  mockup `docs/dev/mockup/duplicates.html`), build slice X6
- Depends on: DUPLICATES-004, DUPLICATES-005, DUPLICATES-006, SETTINGS-001

## Purpose

Cleaning a library one group at a time is slow. The user ticks the groups whose suggestion they
trust, or all suggested ones, and moves their other copies to the trash bin in one confirmed job.
A setting names the folders whose copies are kept first.

## Behaviour

- **Which groups.** A group is *batchable* while it is clear (not *Needs a decision*, not *Check
  this one*) and the copies marked *Keep* leave at least one copy to remove; the marks are the
  suggestion unless the user changed them in the group detail. Every other group has a disabled
  tick and stays out of every batch.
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
- **The folder priority** is the list `duplicateFolders` of the settings (SETTINGS-001.42), empty
  by default. Its first folder holding a copy, at or below it, decides the keeper before every other
  rule (DUPLICATES-002.5). The settings dialog edits it in the *Duplicates* section.

## Acceptance criteria

### DUPLICATES-007.1 – Which groups a batch takes

- **Given** groups that are clear, need a decision, need a look, or keep every copy
- **Then** only the clear groups with a copy to remove have an enabled tick; with none batchable,
  *Select all suggested* is disabled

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

### DUPLICATES-007.7 – The folder priority picks the keeper

- **Given** `duplicateFolders` naming a folder that holds one copy of a group
- **Then** that copy is the suggested keeper with the rule `folder`; with the list empty the other
  rules decide

## Out of scope

- A batch that removes a group the rules could not decide, or one with a copy to check.
- Remembering the ticks after a reload.

## History

| Date | Change |
|---|---|
| 2026-12-13 | Written with the batch, *Select all suggested* and the folder priority (slice X6) |
