# 0083 – The entries listing reads file cache rows, not nodes

- Status: accepted
- Date: 2026-12-06
- Amends: [0082](0082-the-entries-endpoint-caps-pictures.md)

## Context

`ListingService` walked the folder set with `Folder::getDirectoryListing()`: one call per folder,
one `Node` per file, each with its `FileInfo`, mount lookup and owner. Over the nightly fixture of
50,000 files in 500 folders the listing cost 792 queries and 179 MiB, and both grew with the
number of folders, not with the files the user gets (arch review H09b).

## Decision

- **One reader.** `FileCacheListing` (`lib/Db/`, behind `Domain\Store\ListedFiles`) reads the
  listed files of the picked folder straight from `filecache`, one storage subtree at a time.
  It filters as `FileCachePictures::rows()` does: the listed types (image mime part, `.xmp`, the
  untyped RAW extensions), no hidden path, no partial row (size `-1`).
- **Paged by file id.** Each subtree is read in pages of 1,000 rows by keyset on `fileid`, never
  `OFFSET`; a page costs one query whatever the number of folders. `ListingService` stops at the
  first page over the listed file limit (LISTING-001.21).
- **Folders once.** Per subtree one query reads its folder rows; a folder is read when its parent
  is, it is neither hidden, excluded nor another mount's point, and the user has READ on it.
- **Mounts resolved once per request.** `IMountManager::findIn()` names the mounts below the
  folder (only direct children without subfolders); one `IN` query finds their root rows. A row's
  permissions are its cache permissions masked by its mount root's, as Nextcloud's share cache
  does; a mount root takes Nextcloud's root bits (a movable mount may be renamed and deleted, any
  other may not), SHARE is dropped when sharing is off for the user, and a Team folder with
  advanced permissions asks its storage per folder. A home storage masks nothing, so its root row
  is not read.
- **Entries from rows.** `EntryFactory::create()` builds an `Entry` from a `ListedFile` (id, path,
  size, mtime, etag, mime, folder permissions, own); metadata, hashes, flags and quality stay read
  in batches of 1,000. The RAW header backfill queues only the user's own files, from the row.
- **A cache read failure is a storage error.** A `\OCP\DB\Exception` becomes
  `GenericFileException`, answered `500` `{"error": "storage"}` and logged (LISTING-001.23).
- **The node walk stays as the test oracle** (`tests/php/Service/NodeListedFiles.php`); a database
  test lists the same folder sets both ways and expects the same files.

## Consequences

- The listing over the fixture costs 344 queries and 83 MiB, and four fifths of it fit the same
  budget (LISTING-001.22, `docs/dev/performance.md`).
- The listing shows what the file cache holds. A file put on a storage behind Nextcloud's back
  appears after the next scan, not on the next listing, as in the picker count
  (`FileCachePictures`).
- A mount whose folder has no cache row is not listed.
- `HiddenPath` drops hidden paths in PHP after the query: Nextcloud's `notLike` carries no `ESCAPE`
  on SQLite and Oracle, so it misses them below a folder named with `_` or `%` (2026-12-26).
- A Team folder's advanced permissions are checked per folder, not per file; a file the ACL hides
  inside a readable folder would be listed.
- The entries come in listing order (subtree by subtree, then file id), not in walk order.
