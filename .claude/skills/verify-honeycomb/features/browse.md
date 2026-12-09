---
name: browse
paths:
  - "src/browse/**"
  - "src/components/Browse*.vue"
  - "src/components/browse-tree.css"
  - "src/components/ViewSwitch*.vue"
  - "lib/Controller/PositionController.php"
  - "lib/Controller/ViewStateController.php"
---
# Browse

The user switches a folder from *Cull* to *Browse*: every photo shows, decided ones too, with a
count line instead of the cull progress (specs BROWSE-002, GRID-002.16).

## Sub-features

- The *View* group in the toolbar (*Browse*, *Cull*); on a narrow screen the ⋯ menu's *Switch to
  Browse view*
- Browse shows the rejected photos the Cull filter hides, and the count line "2 photos · 1 decided"
- The Browse tree, the drawer, the address and stepping between folders: not part of the journey,
  covered by `tests/e2e/browse-*.spec.ts`

## How to get to it (user POV)

Open a folder in the Cull view (see `cull-grid`), then press *Browse* in the *View* group, or *Browse*
in the app navigation.

## Driving it with Playwright (journey `cull-grid`, steps 4-5)

Preconditions: as `cull-grid`; the journey continues after it rejected `IMG_0002`.

1. Click *Browse* in the `group` "View"; observable: 2 tiles, `IMG_0002, JPG only` among them, the
   text "2 photos · 1 decided" (`04-browse.png`).

## Gotchas

- In Cull a just-rejected tile stays in place, dimmed, until the page reloads (GRID-002.14); the
  journey reloads before it counts the Cull tiles, so the Browse count is not the only proof.
