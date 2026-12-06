# 0085 – Immich decisions outlive a removed connection by 30 days

- Status: accepted
- Date: 2026-12-06
- Amends: [0043](0043-immich-decisions-per-connection-and-asset.md), *Lifecycle*

## Context

The daily sweep deleted the decision rows and the position of a connection the moment the
connections file no longer named it for the row's user (IMMICH-003.10). An admin who renamed a
connection id, moved a connection to another user or edited the wrong line lost every Immich
decision of it with the next daily job, and no sidecar holds them (arch review H19b).

## Decision

- **A record, not a delete.** The new table `honeycomb_immich_retired` (connection id, user id,
  retired at; unique per user and connection) holds the time the sweep first found a connection
  that still has rows gone from the file for their user. Later runs keep that first time.
- **30 days.** `ImmichConnectionSweep::RETIRED_GRACE_SECONDS` (30 days, clock through
  `ITimeFactory`): within it the rows and the position stay; the first run past it removes them,
  then the record (IMMICH-003.32).
- **Back in the file.** A connection the file names again for the user loses its record and keeps
  its rows; a record whose rows are gone goes too.
- **Moving rows is an admin step.** `occ honeycomb:immich:adopt <user> <old> <new> [--dry-run]`
  re-keys the user's decision rows, facet rows and position from a connection the file no longer
  names for the user to one it does, in one transaction. An asset the new connection has a row of
  already stays under the old id, as the unique index allows one row per connection and asset;
  a second run moves nothing. `occ honeycomb:immich:retired` lists the records with their rows and
  days left (IMMICH-003.33). No automatic matching of old and new connections: an id says nothing
  about which server or account a connection meant.
- **The fingerprint stays as it is.** It is the URL and the Immich account id (IMMICH-003.29), not
  the API key: rotating the key of the same account changes nothing. A new URL or another account
  under the same id still removes the rows at once, as they belong to another library. To move a
  server, give the connection a new id, then adopt.
- **A user row store.** `ImmichRetiredMapper` is a `UserRowStore`, so a deleted user's records go;
  the table is in `AppDataMapper::TABLES`, so `honeycomb:cleanup --all`, `--drop` and app removal
  cover it.

## Consequences

- A connection removed by mistake costs nothing within 30 days: put it back or adopt.
- Rows of a removed connection count in nothing a user sees, but take space for up to 30 days.
- One more table and one more migration (ADR 0055, amendment 2026-12-06).
