<!-- markdownlint-disable MD013 -- one line per item, as the /todo skill writes them -->

# Open work

One line per item. A finished item is deleted in the pull request that finishes it; Git keeps
the history. `## Milestones` is ordered — take the first open item that is not in progress and
has no open `needs-owner` issue and no `needs-owner` tag. Details and open questions: [`docs/dev/plan.md`](docs/dev/plan.md).
Add items with `/todo`.

## Milestones

- [ ] Immich (M10, ADR 0041): owner: Phase 1 hand test on the test server with two real accounts and read-only keys, steps in `docs/dev/plans/immich-phase1-manual-test.md` (2026-11-19)
- [ ] Immich (M10, ADR 0041): PR 13 Phase 2 (done: the write plan `src/logic/immich-write-plan.ts`, the check `POST write/check`, the write-back endpoint `POST write` and the stored written state, *Write to Immich* with its dialog: check, counts, reject choice, conflicts, write, result, the pending count on the button, the thumbnail strips of a small write, *Keep Immich's* saved in honeycomb with the `updatedAt` conflict check, the scope check of `asset.delete` with the trash as default reject, the scopes in `docs/user/admin/immich.md`, the listing answering the written state with the pending mark on the tile, the reason of each failed asset, the undo of a trash from its toast, Immich decisions in the statistics): the loupe's written state line (2026-11-19)
- [ ] Immich growth (M10, ADR 0077): owner: sign off ADR 0077, IMMICH-005, IMMICH-006 and the albums and kinds mockup (`docs/dev/mockup/immich/index.html`), answer the questions of the sign-off list in `docs/dev/plan.md` M10 (the PR description of #81 repeats it), then drop `needs-owner` from the four items below in the pull request that records the approval (2026-12-05)
- [ ] Immich growth 1 (M10, ADR 0077 item 3): `albumId` through TypeScript and PHP with the stub serving albums, behaviour-neutral for the library; spec IMMICH-005.1-3, 5, 22-24; mockup `docs/dev/mockup/immich/index.html`; after Phase 2 write; `needs-owner` (2026-12-05)
- [ ] Immich growth 2 (M10, ADR 0077 item 1): the album list and the picker, albums open as a cull; spec IMMICH-005.4, 21, 25-34; mockup `docs/dev/mockup/immich/index.html`; after growth 1; `needs-owner` (2026-12-05)
- [ ] Immich growth 3 (M10, ADR 0077 item 2): album rows in *Folders* and `honeycomb_album_done` with its migration, schema fixture, `AppDataMapper::TABLES` and `docs/user/admin/removing.md`; spec IMMICH-005.6-20; mockup `docs/dev/mockup/immich/index.html` (no *Folders* row mockup yet, see the sign-off list); after growth 2; `needs-owner` (2026-12-05)
- [ ] Immich growth 4 (M10, ADR 0077 item 4): the classification job, the classifier table and the kinds *Screenshots* and *Messenger images* in the *Kind* facet, replacing the old *Immich kinds* line; spec IMMICH-006.1-14; mockup `docs/dev/mockup/immich/index.html`; after growth 3; `needs-owner` (2026-12-05)

## Later

- [ ] Series analysis in the cull (SERIES-004 out of scope): analyse one series on demand from the cull and let the run go on inside the cull page, instead of a second tab on the similarity page (2026-12-06)
- [ ] Protect the originals (ADR 0079, APP-001.29): render `protectOriginals` on the app element and hide or disable Delete, Move and an Immich trash while the switch is on, instead of answering `protected` after the click (2026-12-05)
- [ ] Review rejects: a tile for a picture rejected with its series shows the reason *Series* (mockup `ui-polish.html` section 2); the review holds no series data yet, so the pairs need it first (DELETE-002.30, PR #552)
- [ ] XMP-003.52 (gap): in a folder with shared sidecars (`IMG.xmp`) a new sidecar is not seeded from the JPEG's embedded XMP, because `created` no longer holds `IMG.jpg.xmp`; seed the shared sidecar from it (2026-12-04)
- [ ] Red e2e on #433 (CI run 45878288778, newest Nextcloud 35.0.3, desktop Chromium; the test's `@webkit` tag misled the first reading): `tests/e2e/move.spec.ts:10` saw the `POST /api/v1/move` unanswered after 5 s with no server log line; the trace shows it issued with no send or wait timing and nothing else in flight, and a move emits no write or metadata event; find why the request stalls (2026-11-26). Not reproduced in 55 local runs (move.spec alone and in CI order, on 35.0.3, also with the container at 0.4 CPU; the move takes 97-278 ms). The next red run names where it stalled through the `[request-start]`, `[request]` and `[slow-request]` lines (`docs/dev/02-workflow.md` §2.3) (2026-11-29)
- [ ] Folders phase 2 (M12, ADR 0049): shares, group folders and external storage as library roots, with a done status that survives the owner's permissions; the walker of ADR 0025 and the roots check of FOLDERS-005 list only the home storage today (2026-11-22)
- [ ] Add a `main` ruleset (pull requests only, CI required), with a bypass for `nextcloud-bot` if issue #17 says so, and the `RELEASE_PLEASE_TOKEN` secret; Dependabot auto-merge stays off until then — owner (2026-11-09)
- [ ] Publish to the Nextcloud App Store: request the certificate, register the app and add the secrets `APP_SIGNING_KEY`, `APP_SIGNING_CERT` and `APPSTORE_TOKEN` ([`docs/dev/releasing.md`](docs/dev/releasing.md)) — owner (2026-11-09)
