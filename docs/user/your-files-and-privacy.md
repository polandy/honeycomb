# Your files and privacy

What honeycomb changes in your files, why you keep a backup, and what it stores about you. Read
this before you use it on photos you cannot replace.

## What honeycomb changes in your files

honeycomb reads your photos and changes files only through Nextcloud's file API, so permissions,
file versions and the trash bin apply.

- **Deleting** moves every file of a rejected picture (JPEG, RAW and sidecars) into the
  Nextcloud trash bin. It needs the trash bin to be on and refuses otherwise. A file the trash bin
  would not keep (a storage without a trash bin, or a file larger than the trash bin size
  `trashbin_size`) is deleted for good only after a warning that names it; cancelled, its picture
  stays ([deleting photos](deleting.md)).
- **Moving** renames and moves the files of a picture into the folder you choose, by a name
  template (see [settings](settings.md#moving-photos)). A picture is moved whole or not at
  all, and the move can be undone. A *Replace* goes to the trash bin; a file it would not keep is
  replaced for good only after a warning that names it. It stays on its storage: honeycomb does
  not move files out of or into a share, a group folder or external storage.
- **Exporting** adds a new JPEG to the folder you choose and never replaces a file
  ([exporting a copy](export.md)).
- **XMP sidecars** (`<file>.xmp`) receive your stars, colour labels and tags, and by default the
  flag and *Keep RAW* too, so digiKam, darktable and Lightroom see them. An existing sidecar is
  merged, so what other programs wrote stays, and it is only replaced while Nextcloud's file
  versions are on. When and what honeycomb writes:
  [sidecars and digiKam](sidecars.md). The photos themselves are never modified.
- **Everything else** lives in honeycomb's own tables, not in your files: the master copies of
  the flag and *Keep RAW* (mirrored into the sidecars by default), series, positions, similarity
  and statistics.

## Back up first

honeycomb is pre-release software and moves, trashes and writes files. Keep a backup of photos you
cannot replace before you cull them. The trash bin keeps files only for its retention time
(`trashbin_retention_obligation`) and empties itself sooner when space runs short, so a deleted
photo is not safe there for ever. The [licence](../../LICENSE) excludes any warranty.

## Privacy

honeycomb sends nothing out: no telemetry and no outgoing requests. It stores in the Nextcloud
database:

- for photos in your Nextcloud folders: flags and *Keep RAW* per picture, one set for everyone who
  reaches it;
- for an Immich upload, per user: the whole decision (rating, colour label, flag and *Keep RAW*)
  with its capture time and camera model;
- per user: what honeycomb read from your photos' sidecars and embedded XMP — ratings, colour
  labels, tags, the flag and *Keep RAW* — your tag list, the position where you stopped a cull,
  your series, settings and view state, which holds the path of the folder you last browsed and of
  the one you last exported to, and the honeycomb version whose news you saw last.

For every user who reaches a photo in a Nextcloud folder it stores the photo's visual hash and, for
a photo in a series, its sharpness; deleting a user leaves them while the photo exists.

While a move runs, your browser keeps its progress in the tab's session storage: each file's id
and whether it moved, failed or was not started, no names or paths. A finished move removes it,
closing the tab clears it, and honeycomb ignores it after a day.

When something in the page fails unexpectedly, your browser reports it to your own Nextcloud
server, never anywhere else: the error's name and message, where in honeycomb's code it happened
(the stack), the app version and how often it happened. Nothing is stored in the database; the
server writes one line with your user id to the Nextcloud log, after removing every web address,
query and folder or file path from the message and stack. A file name written without a folder
can remain. Each error is sent once per page load, its repeats when you leave the page. Your admin
can turn this off; see [apps and commands](admin/apps-and-commands.md#report-browser-errors).

It stores file ids and Immich asset ids, not file names. The Nextcloud log can contain full file
paths when a sidecar cannot be saved, so remove them before you share a log. Deleting a user
deletes their honeycomb data. There is no per-user export. `occ app:remove` leaves the tables in
place; see [removing](admin/removing.md) to delete them.

Report a security problem privately: [`SECURITY.md`](../../SECURITY.md).
