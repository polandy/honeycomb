---
name: browse
paths:
  - "src/browse/**"
  - "src/components/Browse*.vue"
  - "src/components/browse-tree.css"
  - "src/components/*ModeLabel.vue"
  - "src/app/app-modes.ts"
  - "src/cull/cull-back.ts"
  - "src/cull/cull-location-flow.ts"
  - "lib/Controller/PositionController.php"
  - "lib/Controller/ViewStateController.php"
---
# Browse

The user switches a folder from *Cull* to *Browse*: every photo shows, decided ones too, with a
count line instead of the cull progress (specs BROWSE-002, GRID-002.16).

## Sub-features

- The navigation entries *Browse* and *Cull*, `V`, and the loupe's ⋯ entry *Switch to … view*
- The mode label at the start of the toolbar: icon and word, the icon alone on a toolbar under
  1060 px (BROWSE-002.18), as in the journey's screenshots; on a phone below 390 px it is hidden
  while *Resume* is offered (GRID-001.30, `tests/e2e/toolbar-path.spec.ts`)
- Browse shows the rejected photos the Cull filter hides, and the count line "2 photos · 1 decided"
- While the count is read, the count line is an empty placeholder, and the photos alone after a
  failed folder-row read (DECISIONS-002.26): not part of the journey, covered by
  `tests/js/components/GridToolbar.view.test.ts`
- The loupe's end card while the folder tree is read (BROWSE-003.29 to .31): not part of the journey,
  covered by `tests/e2e/end-card-reading.spec.ts`
- The Browse tree, the drawer, the address and stepping between folders: not part of the journey,
  covered by `tests/e2e/browse-*.spec.ts`; Back and Forward after a loupe, which add no history
  entry (BROWSE-006.14), by `browse-history.spec.ts`

## How to get to it (user POV)

Open a folder in the Cull view (see `cull-grid`), then press *Browse* in the app
navigation.

## Driving it with Playwright (journey `cull-grid`, steps 4-5)

Preconditions: as `cull-grid`; the journey continues after it rejected `IMG_0002`.

1. Click the link *Browse* in the navigation "honeycomb navigation"; observable: 2 tiles,
   `IMG_0002, JPG only` among them, the text "2 photos · 1 decided" (`04-browse.png`).

## Gotchas

- In Cull a just-rejected tile stays in place, dimmed, until the page reloads (GRID-002.14); the
  journey reloads before it counts the Cull tiles, so the Browse count is not the only proof.
