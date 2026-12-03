# 0058 – One picture source adapter for folders and Immich

- Status: accepted
- Date: 2026-11-24
- Amends: [0041](0041-immich-as-an-external-picture-source.md), [0044](0044-immich-source-api.md)

## Context

A cull's source is a closed union, `OpenedSource = FolderSource | ImmichSource`
(`src/logic/opened-source.ts`), and each kind has its own cull: `useCull` (`src/cull/cull-flow.ts`)
holds the
whole listing client side and decides through flags, sidecars, tags and series; `useImmichCull`
(`src/immich/immich-cull.ts`) pages the server's listing and keeps its own decided map, counts, undo
history and save queue with roll back. Deciding, undo, saving with roll back and moving the counts
along exist twice, and a third source (an Immich album, ADR 0049 phase 2) would add a third cull.
The review of 2026-11-24 asked for an adapter per source and one cull core; the owner approved the
measure on 2026-11-24.

## Decision

- **`PictureSource<S>`** (TypeScript, `src/logic/picture-source.ts`) is what a cull asks of its
  source; `S` names the source's entry, page, queries, counts and decision row:
  `capabilities` (the existing `SourceCapabilities`), `list(query, cursor)` returning a page,
  `counts(query)`, `imageUrl(entry, size)` and `decide(rows)` (save the decision rows).
  The folder adapter answers `list` with one page holding the folder set's whole listing and counts
  client side; the Immich adapter (`src/immich/immich-picture-source.ts`) pages and counts on the server
  (ADR 0044).
- **One cull core** (`useCullCore`, `src/cull/cull-core.ts`) owns the decided map, the undo history
  of decision steps, saving with roll back of what no later save stored, and tells the cull each
  shown decision so it moves its counts along. Source-specific stay the listing, its paging and
  filters, and the image URL; the folder-only steps (tags, series, sidecar write-through, access
  gate) hang on the core where `capabilities` allow them.
- **PHP**: a `PictureSource` interface (`listing`, `counts`, `image`, `decide`) implemented by a
  folder and an Immich class; the controllers keep their routes and bodies and delegate to it, so the
  API shape does not change.
- **Staging**, each PR behaviour-neutral with green e2e: (1) this ADR, the TS interface, the Immich
  adapter and the core with `useImmichCull` on it; (2) the folder adapter and `useCull`'s decision
  steps on the core; (3) the PHP interface behind the existing routes.

## Staging

The owner chose the staging on 2026-11-24 (issue #187) over one PR for all of it and over
TypeScript only.

Step 2 (2026-11-25) split the core in two layers. `useCullSteps` holds the decided map and the undo
history of every step kind and hands each shown row step to a `write`; `useCullCore` puts the
queued save with roll back on it for a source that saves whole rows (Immich). The folder cull uses
`useCullSteps` directly: its write saves the flags through `folderPictureSource.decide` and writes
the other fields through to the sidecars, each taken back field by field (`useCullWrites`), which
one queued row save cannot express. `PictureSource` gained a `saved` type, so the folder adapter
answers the flag save's skipped ids. A follow-up (2026-11-28) routed the listing flows through
it: *Recent*, the folder picker's count and the fresh check list and count through `folderListing`
(`src/folders/folder-count.ts`), the folder source's `list` and `counts` alone, as `folders` and
`shared` may not import `cull`; the picker builds it on its cached listing, so a folder is still
listed once. The grid's and the loupe's image URLs come from the folder source's `imageUrl`.

Step 3 (2026-11-25) put the PHP interface behind the routes. `PictureSource`
(`lib/Domain/PictureSource.php`) has `listing`, `image` and `decide`; `CountedPictureSource` adds
`counts`, as only a source that lists page by page counts on the server. Each method takes the
source it acts on (the user for their folders, a connection for Immich) and one query value, both
typed by Psalm templates. `FolderPictureSource` (`lib/Service/Source`) serves `entries`, the image
tiers and the flag save; `ImmichPictureSource` (`lib/Immich`) the four Immich routes. The image
route still finds the file and answers *not modified* itself, and the flag take over and sidecar
ETags stay on `FlagService`, as no other source has them. Step 1's re-exports from
`src/immich/immich-cull.ts` are gone.

## Consequences

- A new source is an adapter and its capabilities, not a new cull.
- `OpenedSource` stays the value naming a source; the adapter is what acts on it.

## Result

Review of 2026-12-02 (A6): the decision steps were one core, saving was not. The folder cull kept its
own promise chain for flag saves, so it neither coalesced rows nor waited out a `429`. It now sends
its flag saves through the same `saveQueue` as `useCullCore` (`src/cull/cull-flags.ts`): one save at
a time, rows queued meanwhile coalesced to the newest per file, a limited save waits and is sent
again. The counts of a save (STATS-001) are summed per file before they go out, so coalescing loses
none.

Deliberately different:

- **Roll back.** The Immich core puts back whole rows (`useCullCore`); the folder cull takes back
  field by field (`useCullWrites`), as a flag save has a second layer, the sidecar write.
- **Sidecars** stay the second layer after the flag save, with their own ETag record
  (`record`), ordered behind the flag saves still outstanding.
- **Flush.** Delete and Move wait for the flag saves to answer (`flush`, DELETE-002.28), which an
  Immich cull has no use for.
- **Skipped ids.** The folder save answers the ids the server skips; the Immich save fails whole.
- Settings (review F5) use the same queue, one key per list and one for the object, each save sending
  what the settings hold when its turn comes (`src/settings/settings-flow.ts`).
