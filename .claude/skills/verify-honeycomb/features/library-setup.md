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
- Folders screen of the root with its progress summary
- The app passes whether a root is still scanning to the search (SEARCH-002.2); search itself is
  not part of this journey (see `cull-grid`)

## How to get to it (user POV)

Log in, open the app from the app menu (`/index.php/apps/honeycomb/`). With no root chosen the
library question shows; after choosing a root, *Show folders* opens the Folders screen.

## Driving it with Playwright (journey `cull-grid`, first half)

Preconditions: a fresh instance (Launch), a folder with photos in the admin's files (the journey
puts it there over WebDAV).

1. `drive.sh cull-grid` logs in at `/index.php/login`; observable: redirect to `/apps/`.
2. Open `/index.php/apps/honeycomb/`; observable: heading "Where is your library?", the uploaded
   folder listed with its photo count `2` (`01-app-first-open.png`).
3. Click the `treeitem` named after the folder, click *Add as root*, click *Show folders*;
   observable: the Folders screen text "2 of 2 photos open" (`02-folders-screen.png`).

## Gotchas

- Only the first journey on an instance sees the first-use screen; a second one fails at step 3 with
  a timeout on the folder `treeitem`. That is a stale instance, not a regression: start a fresh one.
- The folder row is a `treeitem`, not a `radio`, although it looks like one.
