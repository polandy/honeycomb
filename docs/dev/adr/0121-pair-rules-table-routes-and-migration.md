<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0121 – Pair rules: the table, the two routes and the migration of `duplicateFolders`

- Status: accepted
- Date: 2026-12-18
- Extends: [0119](0119-duplicates-folder-pairs-and-folder-kinds.md), [0120](0120-folder-kind-overrides-table-and-routes.md)
- Spec: [DUPLICATES-002](../specs/duplicates/DUPLICATES-002-grouping-and-keeper.md),
  [DUPLICATES-007](../specs/duplicates/DUPLICATES-007-batch.md)

## Context

ADR 0119 replaces the global folder priority `duplicateFolders` (a list of paths in the user's
settings) with one rule per folder pair, which goes through a preview. Where the rules live, how
the old list moves over and how the client saves and previews a rule are left to the build step
(rule 6: new table, public API shape).

## Decision

**Table `honeycomb_pair_rules`**: `id`, `user_id` (string 64), `folder_id` and `partner_id`
(bigint, folder file ids), `keep_id` (bigint, null), `position` (integer), unique on `user_id,
folder_id, partner_id`. A **pair rule** has the lower folder id in `folder_id`, the other in
`partner_id`, and the kept folder in `keep_id`, or null for *Decide per group*. A **migrated rule**
("this folder wins over every partner") has `partner_id` 0, `keep_id` equal to `folder_id`, and its
place in the old list as `position`. Keyed by file id like the folder kinds, so a rename keeps a
rule; a rule whose folder is gone is skipped on read and goes with the user (ADR 0040).

**Migration on first read.** The old list holds paths; turning a path into a folder id needs the
user's files (rule 1), which a database migration does not have. So the first time the server
reads a user's rules and finds the settings key `duplicate_folders`, it resolves each path in the
user's folder, writes a migrated rule for each folder it finds (in list order, a path that is no
folder any more is dropped) and then deletes the key. The rows are written before the key goes, so
an interrupted run repeats; the unique index makes a repeat or a race write nothing twice. The list
route and the settings section go.

**Routes.** `PUT /api/v1/duplicates/folders/rule` with `{a, b, keep}` (paths relative to the user's
files; `keep` one of them or null) stores the rule of a pair. `GET
/api/v1/duplicates/folders/preview?a=&b=&keep=` computes the groups with that rule in place of the
stored one and answers how many follow it, need a decision or a check (by reason), and the merge
totals. Both answer `400 locked` for a pair with a selection or slideshow folder.

**Merge totals on the server.** The client holds the groups one page at a time, never all groups of
a pair, so the preview counts what DUPLICATES-006.1 would write (raised ratings, added tag sets,
merged flags, colour labels, *Keep RAW*) in PHP. It only counts; the merge itself stays in
TypeScript, and both are proved against the same criterion.

## Consequences

- One small per-user table; the `duplicate_folders` user setting disappears after a user's first
  duplicates read.
- The keeper rule `folder` reads pair rules before migrated rules; a rule never beats a copy with
  more pixels or a RAW (the group becomes *Check*) and never a copy in a selection or slideshow
  folder.
- A user who wants a migrated rule gone picks *Decide per group* on the pair; there is no list of
  migrated rules to edit.
