<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0120 – Folder kinds: the override table and its two routes

- Status: accepted
- Date: 2026-12-18
- Extends: [0119](0119-duplicates-folder-pairs-and-folder-kinds.md)
- Spec: [DUPLICATES-008](../specs/duplicates/DUPLICATES-008-folder-kinds.md)

## Context

ADR 0119 makes each folder's kind detectable by name and overridable per user, but leaves where the
override lives and how the client reads and writes it to the build step (rule 6: new table, public
API shape).

## Decision

**Table `honeycomb_folder_kinds`**: `id`, `user_id` (string 64), `folder_id` (bigint, the folder's
file id), `kind` (string 16), unique on `user_id, folder_id`. Keyed by file id, so a renamed or
moved folder keeps its override; a vanished folder's row is skipped when read and goes with the user
(ADR 0040). Only overrides are stored; detection runs on every read and is never cached.

**Routes**: `GET /api/v1/duplicates/folder-kinds` lists the user's overrides with their path and
detected kind; `PUT /api/v1/duplicates/folder-kinds` with `{path, kind}` sets one, `kind: null`
removes it. The client speaks paths relative to the user's files, as every other route does; the
server resolves them to the file id and checks the library roots (`400 bad-path`).

**Detection** lives in the pure `FolderKindDetector`; the selection and slideshow words move into
`SelectionFolderWords`, which the *Selection folders* module calls, so the shared rule stays when
that module is removed (ADR 0104). Where ADR 0119's order puts selection before slideshow, a name
with both is a slideshow, as SELFOLDERS-001 already decides; both lock the copy alike.

## Consequences

- One small per-user table; no change to an existing one.
- The pair data of the next step carries each folder's kind from the same detector and table.
- A folder moved outside the library roots keeps its row, and `GET` still lists it: the roots guard
  only the write; the folder pairs read kinds only for folders inside the roots.
