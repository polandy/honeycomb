# DUPLICATES-005 – The group detail, the keeper override and *Not duplicates*

- Status: implemented
- Area: duplicates
- Origin: owner approval of the duplicates concept 2026-12-12 (`docs/dev/plans/duplicates-concept.md`,
  *Groups and the keeper suggestion*, *Where it sits in the UX concept*; mockup
  `docs/dev/mockup/duplicates.html`), build slice X4
- Depends on: DUPLICATES-002, DUPLICATES-004, APP-001

## Purpose

Opening a group of the list shows its copies side by side so the user can see why one is suggested,
choose another keeper, keep several copies, or say the group is no duplicate. Moving
the copies not kept to the trash bin, with the merge, is DUPLICATES-006; the batch DUPLICATES-007.

## Behaviour

- **Open.** Choosing a row shows the group's detail. On a wide screen the list stays on the left
  and the detail is on the right; on a phone the detail takes the page and *‹ Duplicates* leads
  back to the list.
- **Copies.** One row per copy, stacked on every viewport and never scrolling sideways: a preview of
  its lead file, the path (folder and lead name, shortened in the middle by `PathText`, the whole
  path for a screen reader), the verdict (*Keep*, *Remove*, *Not chosen yet*, or why the copy
  stays: *Locked: selection folder* or *Kept: …*, DUPLICATES-006; with icon and word, never colour
  alone), the chip *Suggested* and the line *Suggested: <reason>* on the suggested
  keeper of a clear group, and the facts Pixels, Size (all files of the copy, sidecars included),
  Files, Rating, Flag and Tags. The row's name for a screen reader is "Copy 2 of 3: path, verdict".
  The group's one line (the reason, *Needs a decision* or *Check this one*) and what keeping the
  marked copies saves stand above them. The folder kind is not shown: a copy carries none.
- **Override.** A kept copy has *Remove this copy*, except the last kept one: the last copy is never
  removed. A removed copy has *Keep this one instead* (keeps only it) and *Keep this one too*. In a
  group without a suggested keeper nothing is removed or kept at first and each copy has *Keep this
  one*. *Keep all* keeps every copy. The choice is remembered while the page is open, is not
  stored, and leaves with a reload.
- **Not duplicates.** It marks the group at the server and closes it; the list no longer shows it.
  The mark is the group's fingerprint (ADR 0097), so the group returns when one of its files changes.
  The button is busy ("Marking…") until the server answered and cannot be pressed twice.
  A failure says "Could not mark the group as not duplicates. Try again." and keeps the group.
- **Phone.** The same rows, one below the other; targets are 44 px.
- Nothing is removed, moved or written to a file without the confirmation of DUPLICATES-006.

## Acceptance criteria

### DUPLICATES-005.1 – Open and close a group

- **Given** the group list
- **When** the user chooses a row
- **Then** the group's detail shows; *Duplicates* in it closes the detail

### DUPLICATES-005.2 – The copies and their facts

- **Given** a group of two copies with a suggested keeper
- **Then** each copy shows its name, folder, pixels, size, rating, flag and tags, the keeper reads
  *Keep* and *Suggested*, the other *Remove*, and the group's reason line is above them

### DUPLICATES-005.3 – Keep and remove per copy

- **Given** an open group
- **When** the user keeps a second copy or removes a kept one
- **Then** the verdicts follow and what is saved is the size of the copies not kept; the last kept
  copy has no *Remove this copy*; in a group without a keeper every copy reads *Not chosen yet*
  until one is kept

### DUPLICATES-005.4 – Keep this one instead

- **Given** a copy marked *Remove*
- **When** the user presses *Keep this one instead*
- **Then** only that copy is kept and the others are marked *Remove*

### DUPLICATES-005.5 – Keep all

- **When** the user presses *Keep all*
- **Then** every copy is kept and no saving is shown; the choice is not stored

### DUPLICATES-005.6 – Not duplicates

- **When** the user presses *Not duplicates*
- **Then** the server stores the dismissal of the group and the group leaves the list and the detail;
  the listing omits a dismissed group of that user and shows it again once a file of it changed; a
  failed request keeps the group and says so

### DUPLICATES-005.7 – The dismissal at the server

- **Given** `POST /api/v1/duplicates/dismissals` with the id of a group
- **Then** the dismissal is stored for the user once; an id that is no SHA-256 hex string is
  `400 bad-value` and stores nothing; one user's dismissal never hides a group of another; the rows
  go when the user is deleted

### DUPLICATES-005.8 – Stacked copy rows

- **Given** an open group of three copies on any viewport
- **Then** the copies are rows one below the other without a pager, each named "Copy n of 3: path,
  verdict"; the last kept copy has no *Remove this copy*; a changed verdict changes the row's name;
  with 4 copies and 120-character paths nothing scrolls sideways at phone, tablet and desktop width

### DUPLICATES-005.9 – The open row stays readable

- **Given** a group row that is open, on a tablet in the dark theme
- **Then** the row's overlay button keeps a transparent background in every state (hover, focus,
  pressed, expanded), so the thumbnail and the "Keeps …" line stay visible
