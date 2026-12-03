# 0067 – A nightly canary on the next Nextcloud major and the support window

- Status: accepted
- Date: 2026-12-03
- Extends: [0049](0049-folders-to-cull-summaries-and-library-progress.md)

## Context

Until the first release honeycomb supports Nextcloud 35 only (`min-version` and `max-version`
35). The app reads Nextcloud's `filecache` with raw SQL in seven places and `TrashBinGuard`
mirrors the rules of `files_trashbin`. Neither is public API, so a new major can break them with
no warning; the first sign would be a user's update (review 2026-12-02, owner decision 5).

## Decision

- **Nightly canary.** The `Nightly` workflow runs the `canary` group of `tests/php-db` against the
  Docker image of the next major (`max-version` + 1), through `HONEYCOMB_DB_IMAGE` in
  `scripts/php-db-tests.sh`. It may fail and never blocks a pull request. A red run is the early
  warning; the job summary names the image and the result. While no image of that major exists the
  job says so and passes.
- **Contract test.** `tests/php-db/TrashBinGuardContractTest.php` runs `TrashBinGuard` against the
  real `files_trashbin` of every image the canary covers: the storage class it names, the wrapped
  home storage and the `trashbin_size` setting. The canary runs it on the oldest and the newest
  image, so every supported major is covered.
- **Support window.** Until the first release: the one major 35. After it: N and N+1, the
  major the release was made for and the next one. N+1 is added to `max-version` once the
  nightly canary and CI pass on its first stable image; N drops when it reaches end of life, and
  N+1 becomes the new N (owner decision, review 2026-12-02).

## Consequences

- A failing nightly is a task, not a flake: fix the cause in honeycomb or note the upstream change.
- The nightly cannot pin by digest: it tracks a moving tag on purpose.
