---
name: immich-albums
paths:
  - "src/immich/**"
  - "src/api/immich.ts"
  - "src/components/Immich*.vue"
  - "lib/Immich/**"
  - "lib/Controller/ImmichController.php"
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

## Gotchas

- Only `alice` has connections; any other user sees no *Immich* button.
- Without the fixed clock the default time filter may not hold the stub's uploads.
- The stub keeps its state for the container's life; the journey only reads, so a second run on the
  same instance sees the same albums.
