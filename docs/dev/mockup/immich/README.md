<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Immich mockup: albums and kinds

Open `index.html` in a browser; there is no build. The scenario bar on top switches the states
below. It extends the Immich source mockup (IMMICH-001 to IMMICH-004) with the albums of
[IMMICH-005](../../specs/immich/IMMICH-005-immich-albums.md) (accepted 2026-12-07, ADR 0077).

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

## Kinds

The *Kind* facet of the source list shows the chosen scope of
[IMMICH-006](../../specs/immich/IMMICH-006-immich-kinds.md) (draft): *Photos*, *Motion photos*,
*Videos*, *Screenshots* and *Messenger images*, which add up to the total. The classified assets
show the matched rule in the loupe's info panel. Two scenario selects and five checkboxes in the
bar reach the states.

| State | How to reach it |
|---|---|
| Counts and filter of the two classified kinds | Default; tick *Screenshots* or *Messenger images* |
| *Not available yet* (first run not finished, options disabled, assets count as photos) | *Classification*: *First run still classifying* |
| Classification job failed (*Could not classify*, *Try again*) | *Classification*: *Job failed* |
| Empty kind (`0`, *None found*, not `null`) | *Classification*: *Finished, no messenger image* |
| Each candidate further kind (*Screen recordings*, *RAW and other formats*, *Has a sidecar*, *Downloads and web images*, *Edited exports*) as a *Proposed* option | The *Offer* checkboxes toggle each one |
| Further kinds empty, loading (spinner, disabled) or failed (*Could not count*, the listing fails) | *Further kinds*: *Empty*, *Loading*, *Error* |

The further kinds are options, not specified: the owner picked none on 2026-12-07 (best later
candidate: *RAW and other formats*), and they overlap each other and the
kinds above, so their counts do not add up, and the facet says so.

Tile, filter, chip and banner components are the ones of the library view; the only new pieces
are the small status pills (*Shared*, *Done*, *Complete*, *Could not count*),
which take their colours from the
mockup's tokens.
