<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0116 – The save order of a page

- Status: accepted
- Date: 2026-12-17
- Extends: [0040](0040-flags-per-picture-in-the-database.md) (one flag per file),
  [0058](0058-picture-source-adapter.md) (the shared save queue sends one flag save at a time),
  [0055](0055-one-baseline-migration-before-the-first-deployment.md) (a new table)

## Context

The cull sends one flag save at a time, but when the page hides it sends the waiting rows at once
as `keepalive` while the save in flight still runs (XMP-008.20). Both requests then reach the
server together, and `FlagMapper::save` stores the last one to commit. In the release acceptance of
0.16.0 and in 1 of 30 e2e runs without a route, *Reject* then *Pick* on one photo ended rejected:
the save in flight, `rejected`, took 72 ms and committed after the flush, `picked`, which took
18 ms. The client cannot wait for the first one, since the page is gone.

## Decision

- **Save order.** Each flag save of the cull carries `order: {session, seq}`: `session` is a
  random id of the page (32 hex characters, made once per page from `crypto.getRandomValues`),
  `seq` counts the page's saves in the order they are sent, from 1. A save sent again after a rate
  limit keeps its number; the repeat of a save in flight as the page hides (XMP-008.20) takes a new
  one, harmless since it carries the same states and only files no newer row waits for.
- **Table.** `honeycomb_save_order` (`file_id` unique, `session` `string(32)`, `seq` `bigint`,
  `seen_at` `bigint`, index on `seen_at`) holds the last order that wrote each file. It is its own
  table because the decision row may go (a clean-up; until 2026-12-26 also a save back to
  *unflagged*, DECISIONS-001.47), and the order must outlive that.
- **Claim.** In the save's transaction, before any decision row is written, an `UPDATE` sets the
  order of the save's files where the stored one is of another session or not newer
  (`session <> :s OR seq <= :q`), then the rows are read back and the missing ones inserted. The
  update locks each row, so a second save of the same file waits for the first to commit and then
  sees its number; two inserts of the same file meet the unique key and `RetryOnConflict` runs the
  save again. SQLite takes its write lock at the first statement.
- **Superseded.** A file whose stored order is of the same session with a higher `seq` keeps its
  state: the save does not write it, and answers it as saved, since a newer save of the same page
  holds it. Its counts (STATS-001) are counted, as they are changes the user made.
- **Other sessions and other callers.** A save of another session, or one without `order` (the
  Library runs, the duplicates, an older client), writes as before: the last to commit wins
  between pages and users.
- **Clean-up.** Each ordered save removes the order rows older than one hour (`seen_at`), longer
  than any save waits (`FLAG_SAVE_TIMEOUT_MS`).

## Consequences

- A late save of a page never overwrites a newer decision of the same page, whatever the order the
  requests reach the database.
- No client clock is trusted, and two devices still decide as before.
- One more table and one write per saved file; the clean-up keeps it to the files saved in the
  last hour.
