# 0076 – The API is internal, statistics keep ten years, the trash bin is a runtime dependency

- Status: accepted
- Date: 2026-12-05
- Extends: [0039](0039-statistics-as-daily-counters.md)

## Context

Review 2026-12-02 (A9) listed four small architecture findings.

## Decision

- **`/apps/honeycomb/api/v1` is an internal API.** Every route is a frontpage route with the
  Nextcloud session and its CSRF token, written for the honeycomb frontend only. It is not a public
  API: there is no app-password or OCS route, no stability promise across releases, and third-party
  clients must not use it. The `v1` marks the frontend's contract with the server of the same
  release, not a version a client can pin. A route that is meant for other clients needs its own ADR.
- **Statistics keep ten years.** `PruneStatistics`, a daily `TimedJob`, removes every row whose day
  is before today (UTC) minus ten years (`StatsStore::deleteBefore`). At about 7,700 rows per
  user and year, a user stays near 77,000 rows. No new table or column. All-time totals (the
  `total` sums) count the last ten years from then on (STATS-001.92).
- **`honeycomb_immich_assets` stays as it is.** It holds one row per *decided* Immich asset, not
  per asset of the library: about 150 bytes of data (connection id, asset id, user, time, camera,
  kind, update time, written values) plus the unique key and two indexes, so roughly 10 to 20 MB at
  50,000 decisions. The join and sort cost named in `docs/dev/performance.md` stays measured, not
  guessed: 19–150 ms a page at 50,000 decisions, with the plan to keep the sort key in the table
  only once a measurement past several hundred thousand decisions says so.
  *Changed 2026-12-29 (ADR 0077):* the classification job keeps one row per asset of the library.
- **`files_trashbin` stays a runtime check.** `info.xml` has no element that declares a dependency
  on another app, so none can be added. Deleting checks the user's trash bin and answers
  `trash-bin-disabled` (409) without touching a file when it is off (ADR 0030, ADR 0036); the
  install docs name the Deleted files app as required.

## Consequences

- A user whose history reaches back more than ten years loses the oldest days and their share of
  the all-time totals; the year in review is unaffected for the last ten years.
- The decision on the API needs no code; the docs say it.
