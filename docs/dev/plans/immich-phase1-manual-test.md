<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Immich Phase 1 hand test (read only)

The owner's test on the test server with two real Immich accounts and read-only keys
(ADR 0041, IMMICH-001 to IMMICH-003). Phase 1 writes nothing to Immich; check that too.

## Preparation

1. The server configuration renders the connections file with two connections of your user
   (own and spouse), each key with `asset.read`, `asset.view` and `asset.statistics` only
   ([admin guide](../../user/admin/immich.md)). Set `connections_file` with `occ`.
2. Note, per account, the number of uploads in Immich and the trash and favourite counts.

## Steps

| # | Step | Expected result |
|---|---|---|
| 1 | Open honeycomb. | The source switcher shows *Nextcloud* and *Immich*. |
| 2 | Choose *Immich*. | The navigation lists both connections by label, each *Connected as …*. |
| 3 | Open *Immich connection*. | Label, URL and state are shown read only; no field is editable. |
| 4 | Open the grid of one connection. | Upload previews appear while scrolling; external-library photos are absent; more load on scroll. |
| 5 | Read the counts and compare them with Immich. | The upload and filter counts match Immich. |
| 6 | Filter by time, camera model and kind. | The grid and counts narrow to match; *Clear filters* resets. |
| 7 | Open a picture in the loupe; step with the arrow keys. | The preview shows; stepping continues past the first page. |
| 8 | Rate (1–5), pick and reject with the keys. | Each shows at once on the tile; with auto-advance on, the next picture opens. |
| 9 | Select several tiles and decide on them. | All selected pictures take the decision. |
| 10 | Reload the page. | The source, filters, decisions and position are kept. |
| 11 | Open *Recent*. | The pictures you decided last are listed. |
| 12 | Switch to the second connection, decide there. | Its decisions are apart from the first one's. |
| 13 | Look at the tools of the Immich view. | No series, tags, move, delete or XMP actions. Do not use *Write to Immich* in this test. |
| 14 | Open Immich itself. | Ratings, favourites, archive and trash are unchanged. |
| 15 | Break one key file (or stop Immich) and reload. | The connection shows its state with a hint; the Nextcloud source still works; decisions are kept. |
| 16 | Restore it and reload. | The connection works again with the earlier decisions. |

## Report

Per step: ok, or what you saw instead. A failure becomes a `TODO.md` item.
