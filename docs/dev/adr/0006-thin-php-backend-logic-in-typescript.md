# 0006 – A thin PHP backend, the logic in pure TypeScript modules

- Status: accepted
- Date: 2026-11-09
- Amended by:
  [0134](0134-selection-folder-tags-written-by-a-server-run.md)
  (PHP changes the tags of a sidecar for the selection folders)

## Context

The brief asks for a PHP backend with the Nextcloud App Framework and PHPUnit tests for pairing
(`01-requirements.md`). Nextcloud also offers AppAPI external apps (ExApps), which run in their
own container in any language. Most of honeycomb's rules — pairing, filters, undo, gestures —
act on what the user sees and change with every decision, so a round trip per rule would cost
latency on the iPad and split each feature across two languages. The owner decided on
2026-11-09.

## Decision

honeycomb stays a classic PHP Nextcloud app; no AppAPI ExApp. The backend is as thin as
possible and does only what needs the server:

- **List** a folder: one file-cache query by path prefix and mime type, returned as flat entries
  (file id, path, size, mtime, ETag, mime type) with EXIF basics where Nextcloud has them.
- **Move** and **trash** files, **write XMP bytes** the client produced, through `OCP\Files`.
- **Store** per-user decisions, the resume position and settings.
- **Serve** Nextcloud previews.

It validates every path it gets — owned by the user, still exists, the expected version — and
never trusts the client. Everything else lives in pure TypeScript modules without DOM or
network: pairing, series, filters, sort, name templates and move conflicts, the XMP read and
write mapping, undo, gestures, hotkeys and the header scroll logic. Vue components only wire
those modules to the DOM and the API.

Tests are written first: the failing test lands in its own commit before the implementation,
and the PR review checks the order. CI gates Vitest coverage: logic modules 95 % lines and 90 %
branches, Vue components lower. PHPUnit covers each endpoint's failure paths (a foreign path, a
vanished file, a conflict, no permission). Playwright runs end to end against a real Nextcloud
container. Pairing, XMP and name-template test vectors are shared with Framehive as data files.
No test sleeps or waits on time.

## Consequences

- One language per rule, and almost every rule is unit-tested without a server or a browser.
- The client sees a whole folder's entries; listing stays one query, so 2,000+ pairs remain
  fast, and filtering and sorting cost no round trip.
- Because the client computes pairs and moves, each endpoint takes explicit file ids or paths
  and rechecks them; a stale or forged request fails without touching a file.
- The brief's PHPUnit pairing tests become Vitest tests on the same cases. M5 needs a
  TypeScript XML library instead of the PHP one named in ADR 0005.
- Rejected: an ExApp — a second runtime and container to install, for no gain in the rules.

## Amendment 2026-12-02: what the server may decide

The backend has outgrown "as thin as possible" (review 2026-12-02 A1; the owner decided it is
fine for the server to compute pairs and progress, from one source). The rule is now: the client
owns what the user sees and changes with every decision; the server may decide, and compute from
the file cache, what a screen needs without loading every entry. The server may:

- **Count pictures and orphaned sidecars** per folder for the folder picker, with the pairing
  rules of LISTING-002 but **per physical folder**: it does not apply the *Separate subfolders*
  folder mode, so such subfolders count apart (LISTING-003).
- **Summarise a folder**: photos, bytes, bursts, shot days and previews (FOLDERS-005), and the
  progress and done status of a folder (FOLDERS-003, FOLDERS-006).
- **Hold derived per-file data** it stores: series links (ADR 0027), RAW header values and
  visual hashes.
- **Validate** every request: paths, extension lists, expected versions.

It does not decide the pairs of the grid, filters, sort, undo or name templates; those stay pure
TypeScript. Pairing exists in two implementations, so they share one source:

- The default extension lists live in `lib/Domain/pairing-extensions.json`, read by
  `PairingExtensions` (PHP) and `src/logic/pairing.ts`.
- `tests/fixtures/pairing/vectors.json` runs in Vitest (`tests/js/logic/pairing.test.ts`) and in
  PHPUnit (`tests/php/Domain/PairingVectorsTest.php`). PHP checks every vector per folder; for
  *Separate subfolders* vectors it checks only that the folders count apart.
