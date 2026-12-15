# 0110 – Record files that cannot be hashed

- Status: accepted
- Date: 2026-12-15
- Extends: [0097](0097-duplicates-content-hashes-and-server-visual-hash.md) (library hashing),
  [0098](0098-visual-hashes-computed-in-a-server-job.md) (server hash run)

## Context

The 0.12.0 probe of *Similarity* and *Duplicates* found files that no hash run ever finishes: a
`.jpg` without a preview, a preview that does not decode, a file that cannot be read. Both runs
skip such a file and log it, but nothing remembers the failure. The library hashing (ADR 0097)
counts the file as not done, so the Duplicates run never reaches its total and every scan reads the
file again; the server hash run (ADR 0098) loads it again in every new pass. A failure is a fact
about one file version, like a hash: the same bytes fail the same way until the file changes.

## Decision

- **A table `honeycomb_hash_failures`** (`id`, `file_id`, `kind` `string(16)`, `etag`
  `string(40)`, unique on `file_id, kind`): one row per file and kind of hash, without a user, like
  `honeycomb_content_hashes`. `kind` is `content` (the SHA-256 of DUPLICATES-001) or `visual` (the
  method 1 visual hash, which the `rendered` and `raw` phases and the server hash run all compute
  the same way). Created by `Version000211Date20261215120000`, guarded by `hasTable`.
- **Recorded on `HashFailedException` only.** That is what `HashSource` throws for a file it cannot
  read, render or decode. A database or other error says nothing about the file and records
  nothing, so the next run tries again.
- **A recorded failure of the current etag is as good as a hash for planning.** `LibraryHashing`
  does not take the file again in that kind, and its progress counts it as done and failed; the
  server hash run does not load it, and counts it as failed with its path. A new etag, a clear of
  the cache or the sweep of a deleted file makes it due again. A new failure replaces the row.
- **The row follows its file** like every file row (`FileRowStores`): the daily sweep drops it with
  the file, a move to a new file id carries it, and `occ honeycomb:cache:clear` without a user
  removes every row, which is how an admin retries every failed file.
- **The APIs report it.** `GET /api/v1/duplicates/run` gains `failed` per phase and for the run, and
  the first 20 `failedPaths`; `GET /api/v1/visual-hashes/runs` keeps its shape and its `failed` and
  `failedPaths` now include the recorded failures.

## Options considered

- **Keep the failure in the run state or user config:** no table, but the library hashing has no
  per-file state, a failure would be the user's and not the file's, and it would not follow a move
  or a delete.
- **A column on `honeycomb_hashes` and `honeycomb_content_hashes`:** both have a `notnull` hash
  column that a failure has no value for; changing them means the add-copy-drop of ADR 0055.
- **Key by file id, kind and etag:** a file that changes and fails again would leave one row per
  version; one row per file and kind, with the etag a column, keeps the table as small as the
  number of broken files.

## Consequences

- A file that cannot be hashed costs one read per version instead of one per run, and the
  Duplicates run reaches its total.
- A file whose preview provider is fixed later (for example an admin installs one for a format)
  stays failed until its etag changes or an admin clears the cache.
