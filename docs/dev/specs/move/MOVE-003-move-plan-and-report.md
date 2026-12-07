# MOVE-003 – Move plan, conflicts, report and undo

- Status: implemented
- Area: move
- Origin: `docs/dev/plan.md` Moving pictures, `docs/dev/05-name-templates.md` Collisions, M7.2,
  ADR 0018
- Depends on: MOVE-001, MOVE-002

## Purpose

Turns rendered pictures and the target folders' existing names into the move request, with each
conflict resolved by the user's choice; words nothing itself, so the move summary (M7.3) can show
the plan and the report. The modules are pure. The move record keeps a running move's progress
across a page reload and offers its report after it.

## Behaviour

**Folders to probe** are the distinct folders of every rendered file below the target folder, in
order, from the user's files with a leading `/`.

**Plan.** Every file's path is the target folder joined with its rendered path. Pictures first get
their suffix within the move (MOVE-001 Collisions). A picture is *in conflict* when one of its paths
is taken, case-insensitively, by an existing file that is not the file itself. Its choice decides:

| Choice | Paths | Sent |
|---|---|---|
| *Add suffix* (the default) | The lowest suffix (none, `-2`, `-3`, …) at which no path is taken by an existing file or by another picture of the move | yes |
| *Skip* | Unchanged, shown only | no |
| *Replace* | Unchanged; each taken path names its existing file to replace | yes |

A picture not in conflict ignores its choice. A conflict whose existing file is itself moved by the
same request cannot be replaced, since the server refuses that (MOVE-002.8); the picture takes
*Add suffix* instead.

**Request.** The sent pictures in order, each file with its file id, its listing ETag, its path and,
for a replace, the existing file's id and ETag.

**Report.** From the response: the moved files with their old path, new path, new file id and
ETag; the failed files with their result; the pictures all of whose sent files moved; and how many
files went to the trash bin as replaced. A file the response leaves out, answers with an unknown
result, or answers `moved` without its new path, file id or ETag counts as `failed`.

**Replace for good** (ADR 0048). The *unkept replaces* of a report are its files failed with
`noTrashBin` or `tooLarge`, each with the existing file its plan replaces. Their request sends the
pictures of the plan that hold one again, every file as planned, and marks only the unkept
replaces' `replace` with `"permanent": true`. The report of that request merges into the first:
a file sent again counts only by its second result, and the pictures and replaced files add up.

**Undo** is a move request that sends every moved file, by its new file id and ETag, back to its
old path, grouped by picture; a file that stayed at its path is left out. Replaced files are not
part of it: they stay in the trash bin, or are gone for good.

**Move record** (kept across a page reload). While a move's requests run, the browser keeps its
progress in `sessionStorage` under one key per user, so it lives per tab and no other tab merges
it. The record holds its format version, when the move started, and each sent file's file id with
its state: not started, moved, or failed with its result. It holds no file name and no path, and
for 20,000 files stays under 1 MB. Each answered request updates it; a move whose requests ended,
also by a failure, removes it. On page load a record of this format, younger than 24 hours, with a
file not started, shows the notice *A move was interrupted: n moved, m failed, k not started* with
**Show report** and **Dismiss**; any other record is removed. **Show report** opens the report of
the record, naming each failed or not started file from the current listing by its file id, and a
file the listing lacks as *file no longer listed*. Closing the report or **Dismiss** removes the
record. Nothing continues the move. A storage error (quota, storage turned off) is logged once and
otherwise ignored; the move runs as without the record.

## Acceptance criteria

### MOVE-003.1 – The folders to probe

- **Given** a target folder (also the root `/`) and rendered pictures with files in several
  subfolders
- **When** the folders to probe are asked for
- **Then** each distinct folder appears once, in order of first use, with a leading `/`

### MOVE-003.2 – Paths join the target folder and keep the in-move suffix

- **Given** pictures that render the same path, and no existing files
- **When** the move is planned
- **Then** each file's path is below the target folder, the later picture has `-2`, and no picture
  is in conflict

### MOVE-003.3 – A taken path is a conflict, the file itself is not

- **Given** existing files at a picture's path in another letter case, and a file already at its own
  path
- **When** the move is planned
- **Then** the first picture is in conflict with its file naming the existing file, the second is not

### MOVE-003.4 – Add suffix takes the next free number

- **Given** a picture in conflict with *Add suffix*, existing files at `-2`, and a later picture of
  the move whose path is free
- **When** the move is planned
- **Then** the picture takes `-3` for all its files, and no path of the plan is taken twice

### MOVE-003.5 – Skip and Replace

- **Given** one picture in conflict with *Skip*, one with *Replace*, and one whose conflict is with
  a file the request moves too, with *Replace*
- **When** the move is planned and its request built
- **Then** the skipped picture keeps its paths and is not sent, the replaced picture is sent with
  `replace` naming each existing file with its ETag, and the third takes *Add suffix*

### MOVE-003.6 – The report counts moved, failed and replaced files

- **Given** a request and a response with `moved`, `replaced`, failed (also `noTrashBin` and
  `tooLarge`) and `movedBack` files, an unknown result, a `moved` without its new file id and a
  file left out
- **When** the report is made
- **Then** moved files carry old and new path, new file id and ETag; the others are failed with
  their result, unknown ones as `failed`; only pictures whose sent files all moved count, and the
  replaced files are counted

### MOVE-003.7 – Undo moves the files back

- **Given** a report with moved files of two pictures and one file that stayed at its path
- **When** the undo request is built
- **Then** it sends each moved file by its new file id and ETag to its old path, one list per
  picture, without the file that stayed

### MOVE-003.8 – Replaces the trash bin would not keep are sent again marked permanent

- **Given** a plan of three pictures with *Replace*, and a report in which a file of the first
  failed `noTrashBin`, one of the second `tooLarge` with its other files `skipped`, and the third
  moved
- **When** the unkept replaces and their request are asked for, and the second report is merged
- **Then** the unkept replaces name both files with the existing file they replace and their
  reason; the request sends the first two pictures whole, `permanent` only on those two
  `replace`s; the merged report holds the third picture's moves and the second report's results
  of the files sent again, and adds up pictures and replaced files

### MOVE-003.9 – The move record holds file ids and states only

- **Given** a move of several pictures whose first request answers moved and failed files
- **When** the move runs
- **Then** the stored record names the format version, the start time and each file id with its
  state (not started, moved, failed with its result), and no file name or path

### MOVE-003.10 – The record of 20,000 files stays under 1 MB

- **Given** a record of 20,000 files with ten-digit file ids, failed with the longest result
- **When** it is stored
- **Then** its text, counted in UTF-16 bytes, stays under 1 MB

### MOVE-003.11 – A reload mid-move shows the interrupted notice

- **Given** a stored record with moved, failed and not started files
- **When** the page loads
- **Then** the notice says how many moved, failed and were not started, and offers *Show report* and
  *Dismiss*; nothing is sent

### MOVE-003.12 – The report names listed files and marks the others

- **Given** the interrupted notice, and a listing that holds some of the record's files
- **When** *Show report* is chosen, and later the report is closed or *Dismiss* chosen
- **Then** the report lists the failed and not started files by name with their reason, the others
  as *file no longer listed*; closing or dismissing removes the record

### MOVE-003.13 – A finished, stale or foreign record shows no notice

- **Given** a record older than 24 hours, one of another format version, broken text, or one with no
  file not started
- **When** the page loads
- **Then** no notice shows and the record is removed; a move whose requests ended removes its record

### MOVE-003.14 – A storage error is logged once and ignored

- **Given** a storage that throws on every access
- **When** a move runs and the page loads
- **Then** the move ends as without the record, no notice shows, and one error is logged

## Out of scope

Continuing an interrupted move, a job state on the server, and a record of deletes.

The dialog, the move summary's text, the undo toast and the key `M` are M7.3. The endpoints are
MOVE-002.

## History

| Date | Change |
|---|---|
| 2026-11-10 | Written and implemented with M7.2 (ADR 0018). |
| 2026-11-21 | The report keeps `noTrashBin` and `tooLarge` (MOVE-003.6). |
| 2026-11-21 | Unkept replaces are sent again marked permanent (MOVE-003.8, ADR 0048). |
| 2026-12-07 | The move record keeps a move's progress across a page reload (MOVE-003.9–.14). |
