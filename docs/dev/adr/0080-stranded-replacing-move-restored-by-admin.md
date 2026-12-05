# 0080 – A replacing move left half-way is found and restored by an admin command

- Status: accepted
- Date: 2026-12-06
- Amends: [0048](0048-replace-for-good-on-a-move-after-an-explicit-warning.md)

## Context

A move that replaces a file first moves its own file aside under a hidden temporary name in the
target folder, then sends the old file to the trash bin or deletes it for good (ADR 0048), then
renames its file to the target name. Until now the temporary name was `.honeycomb-<file id>`. When
the PHP process ends between those steps (timeout, restart, out of memory), the file stays under
that name: hidden in the Files app, without its name or extension, and nothing in honeycomb finds
it again (issue #142).

## Decision

- The temporary name keeps the target name: `.honeycomb-<file id>-<name>`. A name over 250 bytes
  is cut in its base name, at a whole character, never in its extension (MOVE-002.18).
- `StrandedMoves` finds the files of a user under a temporary name of either form through the
  file cache's name search, and renames each in its folder to its name, or to
  `<base> (recovered <file id>).<extension>` when that is taken. The older form gets
  `recovered-<file id>` and the first extension Nextcloud maps to its MIME type. It only renames,
  never deletes or overwrites, so the file keeps its file id, versions and decisions
  (MOVE-002.19, MOVE-002.20).
- `occ honeycomb:move:recover <user>|--all [--dry-run]` runs it; `--all` covers the users who
  opened honeycomb. It runs while the originals are protected (ADR 0079), since a rename back
  takes nothing away. Logs carry the file id and its folder's file id, never a path.
- The daily sweep counts such files read-only and logs one warning with the count, so an admin
  learns of them without a user reporting a missing photo.

## Consequences

- No file of an interrupted replace is lost silently; restoring it stays an admin's decision.
- A user's own file named like `.honeycomb-12-x` would be listed and renamed by the command; the
  `--dry-run` list shows it first. `.honeycomb-notes` and other names without the id do not match.
- The sweep runs one name search per user who opened honeycomb each day.
