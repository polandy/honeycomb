---
name: immich-albums
paths:
  - "src/immich/**"
  - "src/api/immich.ts"
  - "src/components/Immich*.vue"
  - "lib/Immich/**"
  - "lib/Controller/ImmichController.php"
  - "lib/Controller/ImmichCopyController.php"
  - "lib/Service/ImmichCopy/**"
  - "src/api/immich-copy.ts"
  - "tests/e2e/upstream/immich.php"
  - "tests/e2e/nextcloud/post-installation/upstream-stubs.sh"
  - "tests/fixtures/immich/e2e/**"
---
# Immich albums

A user with an Immich connection switches the source to *Immich*, sees the library and its albums in
the navigation and culls one album (spec IMMICH-005).

## Sub-features

- The source switch *Nextcloud* / *Immich* and the connection list (*Family phones* connected,
  *Anna's phone* with a refused key)
- The album list: *Library* first, each album with its count, undecided count and newest day, a
  shared one marked *Shared*, an empty one *Empty*
- An album opens as a cull over its whole time; an empty album has its own line
- The same albums as rows in *Folders* under *Family phones*: *Mark done* with *Undo*, *Reopen*, the
  *Done* badge and the *Immich albums done* line of the progress card
- *Move to Nextcloud…* in the selection's action bar (spec IMMICH-008, phase 1): choose a target
  folder with the preset *By month and event* and the switch *Keep the event in one folder*, check
  the new names, copy; each original is verified by size and SHA-1, a pair lands all or nothing,
  an identical file is skipped, a different one gets a suffix. The job runs in the job strip and
  ends done, partial or stopped. Its panel then offers *Remove N from Immich…* (spec IMMICH-009):
  a red confirmation with *Cancel* focused, each picture rechecked in Nextcloud before Immich's
  trash, never `force`; *Keep in Immich* leaves *In Nextcloud* tiles to remove later. Not part of
  the journey, covered by `tests/e2e/immich-copy.spec.ts` and `tests/e2e/immich-remove.spec.ts` at
  desktop and phone width
- Writing decisions to Immich, the filter pills, keys and resume: not part of the journey, covered by
  `tests/e2e/immich-*.spec.ts`

## How to get to it (user POV)

The administrator's connections file gives the user a connection (here `alice`, from
`tests/fixtures/immich/e2e/connections.json`). Log in, open the app, press *Immich* at the top of
the navigation.

## Driving it with Playwright (journey `immich-albums`)

Preconditions: an instance from Launch; its post-installation hook starts the stub Immich on the
stub port with 3,660 uploads. The journey creates `alice` and fixes the browser clock at
2026-11-20, a day after the stub's newest upload.

1. Press *Immich*; observable: "3,660 of 3,660 photos", tile `PXL_E2E_0001` (`01-immich-library.png`).
2. Observable: the navigation rows *Library* "All phone uploads", *Favourites 2026* "12 photos · 12
   undecided · Nov 18, 2026", *Family summer* "Shared" "Empty".
3. Click *Favourites 2026*; observable: "12 of 12 photos", `PXL_E2E_0012` shown, `PXL_E2E_0013` not
   (`02-album-open.png`).
4. Click *Family summer*; observable: "This album has no photos yet.". Click *Library*; observable:
   "3,660 of 3,660 photos" (`03-back-to-library.png`).
5. Press *Nextcloud* (the page reopens on the source last chosen, so press it before any
   reload), open *Folders* of a library root; observable: below the folders the one
   heading *Family phones* (no extra "Immich" word), at the folder rows' indent, with the rows *Library*
   "3,660 photos" with its undecided count and split bar, *Favourites 2026* with its cover
   thumbnail, "12 photos · 12 undecided" with *Mark done*, *Family summer* "Shared" "Empty"; the card
   shows "Immich albums done: 0 of 2" (`04-folders-album-rows.png`).
6. Click *Mark done: Favourites 2026*; observable: toast "Marked Favourites 2026 done" with *Undo*,
   the row shows the *Done* badge and *Reopen*, the line reads "Immich albums done: 1 of 2"
   (`05-album-done.png`). Reload; the row is still done. Click *Reopen Favourites 2026*; observable:
   *Mark done* is back and the line reads 0 of 2.

## Gotchas

- Expected console noise: eight `502` console errors in `result.json`, one per load of *Anna's phone*,
  whose key the stub refuses on purpose. Any other `console error` step is a finding.
- Only `alice` has connections; any other user sees no *Immich* button.
- Without the fixed clock the default time filter may not hold the stub's uploads.
- The loupe over an album shows the source in its title row after the name
  (`Immich › Albums › Favourites 2026`, LOUPE-001.41, `tests/e2e/loupe-context.spec.ts`); the journey
  opens no loupe, so its steps stay true. The album's name reaches the loupe through `immich-app.ts`,
  which the album list reads.
- The stub keeps its state for the container's life; steps 1 to 4 only read, so a second run sees the
  same albums. Steps 5 and 6 write the user's Done state: end with *Reopen* so a rerun starts clean.
