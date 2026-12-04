# 0069 – A stateful Immich stub and a nightly contract run

- Status: accepted
- Date: 2026-12-03
- Extends: [0041](0041-immich-as-an-external-picture-source.md), [0044](0044-immich-source-api.md)

## Context

The e2e stub Immich answered the same fixtures on every call: a trashed asset stayed listed, the
statistics were a constant, no asset was in an album and it never answered 429, 5xx or late. A
flow that depends on what Immich remembers after a write could not fail in any e2e test, and the
stub itself was never checked against a real Immich.

## Decision

- **The stub remembers.** `tests/e2e/upstream/immich-state.php` keeps the trashed, archived and
  favourite uploads in a locked JSON file in the container's temp directory. Search honours
  `trashedAt` and `visibility`, statistics count the same filter, and the read-back fields
  (`isTrashed`, `isFavorite`, `visibility`) follow the writes.
- **The stub has a control route.** `/__stub/state` (outside the pinned schema) reads
  the state, resets it, puts uploads in an album and switches the error mode: `429` with
  `Retry-After` or `5xx`. The route checks no address: the stub only listens on 127.0.0.1. An
  e2e spec resets it before it writes.
- **A nightly contract run.** `scripts/immich-contract.sh` starts a throwaway Immich of the pinned
  schema's release from `tests/contract/immich/compose.yaml` (images pinned by digest, bound to
  loopback, volumes removed after), uploads one photo and checks trash, restore, archive,
  favourite, listing and statistics. The `Nightly` workflow runs it with `continue-on-error`, so
  a new Immich release shows up as a reported result and never blocks a pull request.
- **Never a production Immich.** The script takes neither a URL nor a key; it creates its own admin
  and key in the throwaway container.

## Consequences

- A test that writes to the stub resets it first; a state file is per port, so parallel runs stay apart.
- The nightly run needs Docker and pulls three images; its digests move with the pinned schema.
