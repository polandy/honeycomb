# DELETE-004 – State of a half-finished delete

- Status: implemented
- Area: delete
- Origin: Review 2026-12-02 T6, DELETE-001, XMP-009, ADR 0047
- Depends on: DELETE-001, XMP-009

## Purpose

An admin sees what a delete that stopped half-way left behind, without reading the Nextcloud log or
walking the user's folders.

## Behaviour

`occ honeycomb:delete:state <user> [<path>]` lists the orphaned sidecars (XMP-009) below `<path>`
of the user's files, the whole library by default: a sidecar whose photo or video was trashed while
the sidecar itself was not, the state a stopped picture of DELETE-001.3 leaves. It prints one line
per sidecar with its file id and path, then the count. It changes nothing; the sidecars are
trashed from *Clean up orphaned sidecars* in honeycomb's settings. Only the user's own storage is
walked.

## Acceptance criteria

### DELETE-004.1 – Lists every orphaned sidecar with its file id

- **Given** a user with orphaned sidecars in two folders, and sidecars that have their photo
- **When** `occ honeycomb:delete:state <user>` runs
- **Then** it prints a line `<file id> <path>` for each orphaned sidecar only, then the count, and
  exits successfully

### DELETE-004.2 – A clean library says so

- **Given** a user without an orphaned sidecar
- **When** the command runs
- **Then** it prints `No orphaned sidecars.`

### DELETE-004.3 – The path narrows it, an unknown user or path fails

- **Given** orphaned sidecars inside and outside `<path>`, an unknown user, and an unknown path
- **When** the command runs with each
- **Then** only the sidecars inside `<path>` are listed, and the unknown user or path prints an
  error and exits with failure

### DELETE-004.4 – It spans every page

- **Given** more files than one page of the scan holds
- **When** the command runs
- **Then** the sidecars of every page are listed once

## History

| Date | Change |
|---|---|
| 2026-12-05 | Accepted (Review 2026-12-02 T6) |
