<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0110 – The duplicate list comes in pages, computed afresh, with a band-pair index

- Status: accepted
- Date: 2026-12-15
- Amends: [0097](0097-duplicates-content-hashes-and-server-visual-hash.md) (finding pairs, the answer)

## Context

The 0.12.0 prod probe waited about 50 s for `GET /api/v1/duplicates`. Measured with
`scripts/measure-duplicates.sh` (50,000 hashed photos, 500 folders, SQLite, the e2e container):
17.1 s and 114 queries. The queries took under half a second; the rest was `DuplicateLinks`. Its
index put each visual hash into eight buckets of one 8-bit band, so 50,000 random hashes fill
each bucket with about 200 leads and the check compared about 40 million pairs.

The task suggested a cache of the grouping per scan, invalidated at the end of a run and on a
dismissal, and paging the answer.

## Decision

- **Key the index on pairs of bands.** Two hashes within 6 of 64 bits differ in at most six of the
  eight bands, so they agree in at least two whole bands. Each hash is keyed on each of its 28
  pairs of bands (16 bits), one table at a time, sorted rather than bucketed in arrays; a pair is
  checked in every table it shares but counted only in the first pair of bands it shares. No pair
  within the distance is lost, and random hashes meet about three times per lead. The request
  took 1.0 s at 50,000 photos (17.1 s before), at about 100 MB peak memory for the index.
- **No cache.** A group's keeper and status depend on flags, the XMP cache, the folder priority,
  the pairing extensions, dismissals and every file's etag, not only on the hashes a run writes.
  A cache invalidated at the run's end and on a dismissal would show stale keepers after a cull
  decision or a file edit; one that tracks every source costs more than the one second it saves.
- **Page the answer:** `offset` (default 0) and `limit` (1 to 500, default 500), and `total` in
  the answer. Each page is computed afresh. The page asks for pages of 500, shows the first at
  once and appends the rest, so tabs, sort, the filter and *Select all suggested* see the whole
  list once it has arrived; a newer listing drops the pages of an older one.
- **Guards without a clock:** `DuplicateLinks::compared()` counts the pairs the index hands to the
  check, and a test bounds it for a seeded library; a finder test proves each store is read once
  per request whatever the library's size.

## Consequences

- Most libraries need one request; a library of more than 500 groups shows the first 500 after
  one request and the rest one request each, every one paying the full grouping again.
- Between two pages the list can change (a run, a dismissal in another tab): a group can then
  show twice or be missed. The page drops a repeated id; the next listing shows the missed one.
- A heavily skewed library, many leads sharing 16 bits of their hash, still compares more pairs;
  those are near each other anyway, so the work stays close to the number of real links.

## Note 2026-12-18: the folder pairs

`GET /api/v1/duplicates/folders` (DUPLICATES-008, ADR 0119) follows the same decision: it derives
the folder pairs from the same grouping on every page, caches nothing and pages with the same
`offset`, `limit` and `total`. The pairs add one read of the user's folder-kind overrides and a pass
over the groups, linear in their copies. `scripts/measure-duplicates.sh` measures the action
`pairs` next to `list`: at 50,000 photos 99 pairs in 976 ms and 115 queries, against 956 ms and
114 queries for the groups.
