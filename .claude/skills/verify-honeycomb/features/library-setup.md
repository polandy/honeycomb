---
name: library-setup
paths:
  - "src/folders/**"
  - "src/api/library*.ts"
  - "src/api/folder*.ts"
  - "src/components/Folders*.vue"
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
   observable: the Folders screen text "2 of 2 photos open" (`02-folders-screen.png`).

## Gotchas

- Every run of the journey is a new user, so it sees the first-use screen on any instance; the
  library question also lists the skeleton folders (*Documents*, *Photos*, *Templates*).
- The folder row is a `treeitem`, not a `radio`, although it looks like one.
- The rotation change (LOUPE-004) adds a nullable `orientation` column to the XMP cache and a turn on
  tiles; the first-use screen and the Folders screen read neither, so this journey stays true.
- The loupe's context line (LOUPE-001.41) touches `src/app/App.vue` only to hand the open Immich
  album's name to the Immich screen; the first-use screen and the Folders screen show no loupe, so
  this journey stays true.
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
- The grouped row menu, *Delete folder…* and *Check as selection folder…* (FOLDERS-007.12,
  DELETE-007, SELFOLDERS-001.13) appear only after *More for ⟨folder⟩* is pressed. The journey
  never opens that menu, so it stays true. To check them by hand, open the menu of the uploaded
  folder, choose *Delete folder…* and then *Restore* in the toast: the row leaves and comes back.
