<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0136 – Duplicate copies that stay are checked per page and named in the listing

- Status: accepted
- Date: 2026-12-29
- Extends: [0101](0101-duplicates-cleanup-keeper-recheck-and-client-job.md) (the check at the removal
  stays), [0110](0110-duplicate-list-pages-without-a-cache.md) (the check follows the page)

## Context

The duplicates page offered every copy that is not the keeper for removal, also one the user may not
delete or the trash bin would not keep. The trash endpoint refused it file by file (ADR 0030), so
nothing was lost, but a batch over a read-only folder ended in a report full of files that did not
move, after the merge had been written. The page has to know before it offers.

Whether a file may go depends on its node: its permissions, the storage and the quota. The grouping
reads only stored hashes and the file cache, for the whole library.

Shares and other mounts are never listed (DUPLICATES-001), so the cases met are folders and files that
are read-only on the server, a trash bin that is off and one that is too small.

## Decision

- **Each copy of the listing carries `kept`:** null, or why it stays (`notPermitted`, `noTrashBin`,
  `tooLarge`). `savedBytes` leaves such a copy out. `GET /api/v1/photos/{fileId}/lookalikes` answers
  the same field, as it answers the same group.
- **Only the groups of the page asked for are checked,** after the grouping and paging. Their files,
  at most 500 groups, are looked up in searches of 1,000 file ids, not one by one.
- **The same rules as the removal:** `isDeletable()` and `TrashBinGuard`. What cannot be checked
  stays. The trash endpoint checks again right before the move; the listing only decides what is
  offered.
- **The keeper is not chosen by it.** A keeper that stays is a good keeper, and a copy that stays can
  be kept by hand.

## Options considered

- **Check the whole library in the grouping:** exact order by saving and exact folder-pair totals, but
  a node per copy of the library on every page.
- **A second endpoint the page asks per group:** the batch would have to wait for it, and a group
  would change after it is shown.
- **`locked` for these copies too:** it means *belongs to Selection folders*, offers the hand-off and
  refuses a whole request; a read-only copy needs none of that.

## Consequences

- The list is sorted, and the folder pairs are summed, by the saving before the check, so a group
  with a copy that stays can stand higher than what it frees. The preview of a pair rule counts
  before the check too: a group that follows the rule may have no copy that may go.
- A page answers later by the look-up of its files; the grouping itself is unchanged. The room in the
  trash bin is read once per folder, not per file.
- A read-only copy can still be the suggested keeper. When the merge has to write to it, that write
  fails and the group is skipped, as before.
