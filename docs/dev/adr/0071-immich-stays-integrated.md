# 0071 – Immich is an additional data source of honeycomb and stays integrated

- Status: accepted
- Date: 2026-12-04
- Extends: [0041](0041-immich-as-an-external-picture-source.md),
  [0043](0043-immich-decisions-per-connection-and-asset.md)

## Context

The architecture review of 2026-12-02 (finding A4, decision 1) asked whether Immich should be
extracted into a separate app, because it adds a second storage shape, a second id type and an
exception to rule 1. The owner corrected the premise: Immich is not a second product but an
additional data source of honeycomb, the same cull over more pictures.

## Decision

1. **Immich stays in honeycomb.** No extraction into a separate app, no plugin boundary, no
   second release. ADR 0041 option A stands unchanged.
2. **One decision table for the cull.** The decision of an Immich asset stays a `Decision` of
   `src/logic/decision.ts`; the Nextcloud sidecar and the Immich table (ADR 0043) are two storage
   shapes behind one shape. A new field of `Decision` is added for both sources or the spec says
   why not. Review checks this; no test or gate does. The shared logic never branches on the
   source.
3. **The cull core is source-neutral.** Grid, loupe, filters, keys, selection, undo and the
   decision logic work on `PictureId` and the source's capabilities (ADR 0041). A source adds
   data and switches capabilities off; it never forks a screen.
4. **Immich code is kept apart.** In PHP the `Immich` package is fenced by the package rules of
   `docs/dev/03-coding-standards.md` (ADR 0059). In the frontend the components live in
   `src/immich/` and the logic modules are flat `immich-*.ts` files in `src/logic/`. The shared
   core must not import them; the one known exception is `src/logic/view-state.ts`, which imports
   `StoredImmichFilters`. The frontend rule is a target that no gate enforces yet.

## Consequences

- Rule 1's one exception (ADR 0041) stays bounded to the Immich API and the admin's read-only
  files; no `OCP\Files` code depends on Immich.
- The cost of the second source (type alias, two storage shapes, a stub) is accepted and is
  paid in tests, not in a split of the app.
- A later source (the review's shared folders, other libraries) follows the same shape:
  capabilities and a decision store, no fork of the cull.
