<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0104 – Selection folders: a temporary module with its own tables and a planned removal

- Status: accepted
- Date: 2026-12-14
- Extends: [0006](0006-thin-php-backend-logic-in-typescript.md) (logic in TypeScript, PHP reads and
  writes), [0055](0055-one-baseline-migration-before-the-first-deployment.md)
  (append-only migrations and the database limits)

## Context

The owner approved the selection-folders mockup on 2026-12-14
(`docs/dev/mockup/selection-folders/index.html`, spec area `docs/dev/specs/selection-folders/`). The
tool is temporary: it is expected to be removed once the owner's selection folders are resolved. It
must survive a reload (the scan resumes, *Remove these tags* works days later, the page remembers
resolved folders), so it needs state on the server. Whatever it adds must come out again without
leaving traces in shared code or shared tables.

Options for the state:

- **The user's app config** (as ADR 0098): fine for a cursor, not for thousands of pairs and log
  entries that the server must look up per file in the trash re-check.
- **New columns in shared tables** (`honeycomb_content_hashes`, `honeycomb_xmp_cache`): no new
  table, but a removal would have to alter shared tables, and shared code would learn about the tool.
- **Own tables,** dropped by a later migration.

## Decision

- **One module.** Frontend under `src/selection-folders/` with one `register.ts` that the shell
  imports; backend under `lib/SelectionFolders/` (services, readers, mappers) and one
  `lib/Controller/SelectionFoldersController.php` (Nextcloud reads attribute routes from
  `lib/Controller/`); strings only in `src/selection-folders/selection-folders-text.ts`.
- **Touch points outside the module** are only one line each: the `Page` member and navigation item,
  `IN_APP_PAGES`, the register import in `App.vue`, the job kinds in `JobKind` and `JOB_PAGES`, the
  page redirect in `PageController`, the table names in `AppDataMapper::TABLES` and the user-deletion
  list. SELFOLDERS-001 *Removal* lists them.
- **Reuse without change.** The module calls the tag writer (`writeTags`), the sidecar, trash
  (`TrashService`), move and folder-picker code, the content hash store and the XMP reader only
  through their existing public functions, services and endpoints, and changes none of them.
- **Own tables,** prefix `honeycomb_selfolders_`, each with `user_id` (ADR 0055 limits):
  - `folders`: per user and folder file id, the path at the scan, ticked, the trip tag, the kind
    the user switched it to (selection or slideshow, migration 000215), the scan id,
    the scan's pass and place, scanned at, resolved at;
  - `files`: per user and file id, the etag read, size, document ids, EXIF key, content hash and
    pixel hash of that etag, whether it is a copy or a library file;
  - `pairs`: per user, scan and copy file id, the original's file ids, the rule, the facts of
    SELFOLDERS-002, excluded, not a copy;
  - `log`: the run log of [ADR 0107](0107-selection-folders-run-log-for-tag-removal.md);
  - `ahead`: what the background job read ahead per user, file id and etag
    ([ADR 0129](0129-selection-folders-read-ahead-in-a-background-job.md), migration 000221).
- **Logic in TypeScript** (ADR 0006): the classes, the tag plan, the trip tag and the trip folder are
  pure modules under `src/selection-folders/`. The server reads files, hashes, stores facts and
  re-checks before it trashes; its re-check uses facts only (hashes, etags, the log), never the
  client's class.
- **The removal** is one pull request (SELFOLDERS-001 phase P5): it deletes the folders and touch
  points and adds a migration that drops the five tables when they exist; the creating migration
  stays (append-only).

## Consequences

- Deleting the tool is a list, not a search; a check in P5 proves no name of the module is left.
- The content hashes the scan computes for library files go into the shared store through its public
  interface, so the duplicates page profits and the removal leaves them as valid cache entries.
- Four tables live for the tool's lifetime and go with the user like every honeycomb row.
