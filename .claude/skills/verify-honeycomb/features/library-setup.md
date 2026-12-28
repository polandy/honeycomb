---
name: library-setup
paths:
  - "src/folders/**"
  - "src/api/library*.ts"
  - "src/api/folder*.ts"
  - "src/components/Folder*.vue"
  - "src/logic/folder-*.ts"
  - "src/components/Library*.vue"
  - "lib/Controller/LibraryController.php"
  - "lib/Controller/FolderController.php"
  - "lib/Controller/PageController.php"
  - "lib/Service/**"
  - "appinfo/**"
  - "src/app/**"
---
# Library setup

A first-time user opens honeycomb and is asked where the library is; they choose a folder as a
library root and see the Folders screen for it (specs FOLDERS-004, FOLDERS-007).

## Sub-features

- First-use screen "Where is your library?" listing the top-level folders with photo counts
- Choosing and adding a library root
- The photo counts include videos as pictures (LISTING-001.26); the stand-in library holds none, so
  the journey is unchanged, covered by `tests/php/Domain/PictureTallyTest.php`
- A root with photos and no subfolders lists one row, *Photos directly in ⟨folder⟩* (FOLDERS-009.33)
- *Continue* on the Folders screen shows a placeholder while the open set's count is read
  (DECISIONS-002.26): not part of the journey, covered by `tests/js/components/ContinueCard.test.ts`
- Folders screen of the root with its progress summary; it shows nothing of Immich, even with a
  connection (journey `immich-albums`)
- A row's ⋯ menu, grouped under *Cull*, *Look* and *Organise*, with *Delete folder…* in red
  last, after a separator (FOLDERS-007.12)
- *Delete folder…*: a confirm that names what is in the folder ("Move folder and n photos to
  trash", with *Cancel* focused), then a toast "Moved ⟨folder⟩ to trash" with *Restore* and
  *Open trash bin* (DELETE-007, ADR 0118)
- *Check as selection folder…* in *Organise*, from the selection-folders module: it opens the
  *Selection folders* scope with only that folder ticked (SELFOLDERS-001.13)
- The app passes whether a root is still scanning to the search (SEARCH-002.2); search itself is
  not part of this journey (see `cull-grid`)
- A folder's cover shows the edit of an edited photo, without the *Edited* mark, once honeycomb
  has listed that folder (EDIT-007, FOLDERS-005.35)

## How to get to it (user POV)

Log in, open the app from the app menu (`/index.php/apps/honeycomb/`). With no root chosen the
library question shows; after choosing a root, *Show folders* opens the Folders screen.

## Driving it with Playwright (journey `cull-grid`, first half)

Preconditions: an instance from Launch. The journey creates its own user `verify-<id>` through the
OCS provisioning API as the admin and puts a folder with photos into that user's files over WebDAV.

1. `drive.sh cull-grid` logs in as that user at `/index.php/login`; observable: redirect to `/apps/`.
2. Open `/index.php/apps/honeycomb/`; observable: heading "Where is your library?", the uploaded
   folder listed with its photo count `2` (`01-app-first-open.png`).
3. Click the `treeitem` named after the folder, click *Add as root*, click *Show folders*;
   observable: the Folders screen text "2 of 2 photos open". The root has photos and
   no subfolders, so *All 1* lists one row, "Photos directly in ⟨folder⟩" (FOLDERS-009.33;
   `02-folders-screen.png`).

By hand, not part of the journey: *More for ⟨folder⟩* on that row opens the `dialog` named after the
folder, with *Delete folder…* disabled and "A library root stays; remove it in the library setup
first". *Cancel* closes it.

## Gotchas

- The motion-part question before an Immich removal (IMMICH-009.8) is server code under
  `lib/Service/ImmichCopy/`; this journey removes nothing from Immich, so it stays true.
- Every run of the journey is a new user, so it sees the first-use screen on any instance; the
  library question also lists the skeleton folders (*Documents*, *Photos*, *Templates*).
- Hidden folders are left out of counts and rows, also below a folder named with `_` or `%`
  (FOLDERS-005.12); the journey's folder holds none, so its counts stay true.
- The folder row is a `treeitem`, not a `radio`, although it looks like one.
- The rotation change (LOUPE-004) adds a nullable `orientation` column to the XMP cache and a turn on
  tiles; the first-use screen and the Folders screen read neither, so this journey stays true.
- The loupe's title row (LOUPE-001.41) names the source; the first-use screen and the Folders
  screen show no loupe, so this journey stays true.
- The Settings dialog no longer has a *Duplicates* section (SETTINGS-001.42 removed): the preferred
  folders list became a pair rule on the Duplicates page (DUPLICATES-007.8 to 007.13), and the old
  setting moves into the rules on their first read. The Settings dialog keeps the library roots, and
  neither the first-use screen nor the Folders screen reads pair rules, so this journey stays true.
- *RAWs to decide* (FOLDERS-007.34, DELETE-006) adds a fourth filter chip, a row badge and
  *RAWs…* on the Folders screen only while a done folder still holds a removable RAW; the
  first-use screen and the new root's Folders screen have no done folder, so this journey stays
  true. The rows now carry `rawRemovable`, `rawRemovableBytes` and `done.rawsKeptAt`, which the
  journey does not read.
- The *Cull finished* card's RAW section (FOLDERS-008.26 to .34) shows only after a cull and only for
  a folder with a removable RAW; the first-use screen and the Folders screen do not show it, so this
  journey stays true.
- A library root shows *Delete folder…* disabled (DELETE-007.1), so the journey's only row cannot
  be deleted. To check the delete by hand, upload a subfolder with a photo, reload *Folders*, open the
  subfolder's ⋯ menu, choose *Delete folder…* and then *Restore* in the toast: the row leaves and
  comes back. Not part of the journey.
