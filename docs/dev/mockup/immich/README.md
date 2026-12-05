<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Immich mockup: albums

Open `index.html` in a browser; there is no build. The scenario bar on top switches the states
below. It extends the Immich source mockup (IMMICH-001 to IMMICH-004) with the albums of
[IMMICH-005](../../specs/immich/IMMICH-005-immich-albums.md) (draft, ADR 0075).

## Screens

| Screen | How to reach it |
|---|---|
| Source list: *Library* first, then the albums, each with its photo count, undecided count, newest date and its *Shared*, *Complete*, *Done* or *n new* status | Open the Immich source; on a tablet the menu button shows the list |
| Album cull: the grid and the flag and rating filters of the library, no time, device or kind filter, *Mark done* or *Reopen*, *Back to the source list* | Click an album |
| Done with *n new* | *Best of 2024* |
| Complete, then *Mark done* | *Engadin* |
| Shared album with the reject warning | *Family 2026*; the banner shows in the toolbar, and in phase 2 *Write to Immich* asks about the shared asset |
| Empty album (*Empty*, *Mark done* disabled) | *Winter 2025* |
| Failed album load | Tick *Album Lofoten fails*, open *Lofoten*; the row says *Could not count*, *Try again* reloads after unticking |
| Connection in a bad state | Set *Andy’s phone* to *Immich unreachable*: the album list shows the error and *Try again*, the grid the connection error |
| Another connection's albums | Pick *Family iPad* (one album, *Kids*) |

Tile, filter, chip and banner components are the ones of the library view; the only new pieces
are the small status pills (*Shared*, *Done*, *Complete*, *Could not count*), which take their colours from the
mockup's tokens.
