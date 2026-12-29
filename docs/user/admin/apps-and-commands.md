# Apps and commands

What honeycomb needs from the server and what an admin can run. Installation:
[installing](installing.md).

## Nextcloud apps

honeycomb declares no app dependency and runs on Nextcloud 35 with PHP 8.3 or newer. Two of
Nextcloud's own apps switch features on:

| App | Needed for | Without it |
|---|---|---|
| Versions (`files_versions`) | Undoing a sidecar write from the file's versions | Sidecars are written all the same; an earlier state cannot be restored from the Files app. |
| Deleted files (`files_trashbin`) | Deleting, *Remove RAWs* and a move that replaces a file | Nothing is deleted or replaced: *The Nextcloud trash bin is off, so nothing was deleted.* |

Core's file locking (`filelocking.enabled`, on by default) locks a file's preview renders
(IMAGES-001.18). Without it honeycomb renders without the lock, as Nextcloud itself does, and
renders that run at the same time can leave broken tiles.

Versions count per folder: external storage never keeps versions, but honeycomb writes its
sidecars there too. Keep the Versions app on for folders with sidecars: a save is in place and
cannot see a write that lands inside its own request, so the version is the way back ([ADR
0080](../../dev/adr/0080-sidecar-write-guarantees.md)). The trash bin size (`trashbin_size`)
decides which files are too large for the trash bin; such a file is deleted for good only after
the user confirms a warning, else its photo stays whole. Each file deleted for good leaves a
warning in the Nextcloud log, *A file was deleted permanently* (or *A file was replaced
permanently*, when a move replaced it), with its file id and the user, never its path. Recommended
apps for RAW previews and faster first visits: [installing](installing.md#recommended-apps).

## occ commands

honeycomb has these commands:

| Command | Does |
|---|---|
| `occ honeycomb:cache:clear [<user>]` | Clears what honeycomb read from sidecars and photos, for one user or every user ([cache](../cache.md)) |
| `occ honeycomb:stats:reset <user>\|--all [--dry-run] [--force]` | Deletes the statistics of one user or of every user after a question, or without one with `--force`; prints the rows each user lost; with `--dry-run` only prints the counts. Photos, sidecars and decisions stay ([statistics](../statistics.md#switch-it-off-or-reset-it)) |
| `occ honeycomb:jobs` | Shows, for each background job (sweep, warm-up, hashes), its status, the time of its last run and its last error; changes nothing |
| `occ honeycomb:hashes <user> <path>` | Computes the similarity (visual hashes) of the user's photos below the folder that have none for their current version, in the foreground until the folder is done, and prints the counts as it goes. It does not wait: it exits with `1` while another run of that user goes, or when the folder cannot be read. It only reads previews and never changes a photo file ([similarity](../similarity.md#on-the-server)) |
| `occ honeycomb:move:recover <user>\|--all [--dry-run]` | Renames the files a move that replaced a file left under a hidden `.honeycomb-` name, when its process ended half-way, back to their name in their folder, or to `<name> (recovered <file id>)` when that is taken; prints file id, folder file id and path of each and exits non-zero when one could not be renamed. `--all` covers every user who opened honeycomb, `--dry-run` only lists. It never deletes, so it runs also while the originals are protected. Run it when the log shows the daily sweep's warning ([troubleshooting](troubleshooting.md#a-move-that-stopped-half-way)) |
| `occ honeycomb:delete:state <user> [<path>]` | Lists the sidecars a delete that stopped half-way left without their photo, with file id and path; changes nothing ([troubleshooting](troubleshooting.md#a-delete-that-stopped-half-way)) |
| `occ honeycomb:immich:adopt <user> <old> <new> [--dry-run]` | Moves a user's Immich decisions and position from a connection no longer in the connections file to one in it, skipping assets the new one has a decision of; prints the counts; with `--dry-run` only prints them ([Immich](immich.md#changing-a-connection)) |
| `occ honeycomb:immich:retired` | Lists the Immich connections gone from the connections file, with user, decision rows and the days left before the daily sweep removes them; changes nothing ([Immich](immich.md#changing-a-connection)) |
| `occ honeycomb:cleanup --non-photos [--dry-run]` | Removes the picks and rejects of files that are no photo, such as XMP sidecars, and prints how many rows went; `--dry-run` only counts them |
| `occ honeycomb:cleanup` | Removes the picks and rejects of files that no longer exist or lie in a trash bin, for every user, and prints how many rows went |
| `occ honeycomb:cleanup --unflagged [--dry-run]` | Removes the flag rows that state *unflagged* without *Keep RAW*, kept when a pick or reject is taken back. A photo whose sidecar still states the old pick or reject shows it again the next time its folder is opened, so open the folders of rescued photos first, with *Write picks, rejects and Keep RAW to XMP sidecars* on. With `--dry-run` only prints how many would go |
| `occ honeycomb:cleanup --all [--dry-run] [--force]` | Deletes every honeycomb row of every user and their honeycomb settings after a question, or without one with `--force` (needed in a script); with `--dry-run` only prints the row counts ([removing](removing.md#deleting-the-data-on-purpose)) |
| `occ honeycomb:cleanup --all --drop [--dry-run] [--force]` | After a question, or with `--force`, drops the honeycomb tables and deletes its migrations, settings, background jobs and app config, so the app can be removed or installed fresh ([removing](removing.md#deleting-the-tables-too)) |

Database migrations run with Nextcloud's own `occ app:update` or `occ upgrade`
([updating](updating.md)).

## Protect the originals

To run honeycomb only for rating and writing XMP, with the guarantee that it never trashes,
deletes or moves a photo or RAW file, turn on the switch:

```sh
occ config:app:set honeycomb protect_originals --value=yes
```

While it is on, honeycomb refuses, for every user, deleting photos (to the trash bin or for good),
moving photos, a write to Immich that moves an asset to Immich's trash, and *Move to Nextcloud*'s
removal of copied photos from Immich (which is then not offered); such a request answers `403` and
touches nothing. Everything else still works: picks, rejects, ratings, tags, sidecar
writes, new folders, a write to Immich without a trash, and trashing orphaned sidecars (they hold
no photo). Only the value `yes` turns it on; `occ config:app:set honeycomb protect_originals
--value=no` or `occ config:app:delete honeycomb protect_originals` turns it off. If Nextcloud cannot
read the value, honeycomb treats the originals as protected and logs an error. There is no setting
in the web interface; it hides the commands that delete or move for as long as the switch is on.

To forbid only the irreversible part, turn off permanent deletion:

```sh
occ config:app:set honeycomb allow_permanent_delete --value=no
```

When the trash bin cannot keep a file (too large, or no trash bin on its storage), honeycomb
normally asks the user and may then delete the file for good, also when a move replaces a file.
While the value is `no`, those requests are answered per file as if the user had not agreed (*larger
than the trash bin allows*, *no trash bin on this storage*) and nothing is deleted; the dialogs
offer no *Delete permanently* or *Replace permanently* and say *Permanent deletion is turned off by
the administrator.* Files the trash bin keeps are trashed as before, and Immich's trash is never
permanent. The default is `yes`; any other value, or one Nextcloud cannot read, counts as `no` and
logs an error. With `protect_originals` on as well, that switch wins. `occ config:app:delete
honeycomb allow_permanent_delete` restores the default.

## Report browser errors

When something in the page fails unexpectedly, the user's browser reports the error to the server,
which writes it to the Nextcloud log as the warning `honeycomb client error` with the user id, the
error's name, message and stack, the app version and how often it repeated. The server removes
web addresses, queries and paths before it logs; nothing is stored in the database. A user
can send at most ten reports a minute. To turn it off:

```sh
occ config:app:set honeycomb client_error_log --value=no
```

Then the browser sends nothing and the server logs nothing. Only `no` turns it off; if Nextcloud
cannot read the value, the reports stay off and an error is logged.
`occ config:app:delete honeycomb client_error_log` restores the default `yes`.

## Background job

`occ honeycomb:jobs` shows whether the jobs ran and the class of their last error;
the Nextcloud log has the details.

An hourly background job queues a scan of each user's library roots, so the folder summaries of
*Folders* stay current without an open tab; each scan job summarises up to 500 folders and queues
itself again while more are stale.

The same hourly job queues a similarity run of each library root: it computes the visual hashes of
the photos that have none for their current version from their 256 px preview, 100 photos per page,
and stops starting pages after 60 s, then queues itself again, so a large library finishes over
several cron runs. It goes on after a restart where it stopped and never runs twice at once for one
user. A root where nothing changed since its last finished run is not walked again. It renders the
small preview of every photo once, which the grid needs anyway, and writes only honeycomb's own
tables; photo files and sidecars are never touched. A photo whose preview fails is logged and
tried again in the next run. `occ honeycomb:hashes` runs one folder at once. The sharpness values
are still measured in the browser, only while a tab is open.

Another job reads ahead for *Selection folders*: for each user who has folders that look like
selection folders, it reads the photo data a scan compares, so the scan itself takes seconds. One
cron run reads for at most two minutes for all users together, so a large library finishes over many
cron runs; it pauses while the user scans, tags or copies, while rejected photos are deleted or
orphaned sidecars removed, and while a similarity run works. It reads each file once per version,
writes only honeycomb's own tables and never touches a photo file. A user without such folders costs
one look an hour.

Two more jobs go on with what a user started on *Selection folders* and left: the scan, which only
reads photos, and **Tag photos** or **Remove these tags**, which write the XMP sidecars of the
photos the user confirmed and never a photo file. Each works for at most four minutes per cron run,
for all users together.

For each [Immich connection](immich.md) an hourly job looks for screenshots and messenger images. It
reads at most 20,000 assets per job run and queues itself while more are left, only reads Immich
and goes on where it stopped.

A daily background job removes honeycomb's rows of files that were deleted for good. Deleting a
user removes all of their honeycomb data at once. Nextcloud's background jobs must run (cron is
recommended). The picks and rejects of files in a trash bin stay until an admin runs
`occ honeycomb:cleanup` or *Clean up orphaned data* in honeycomb's settings. A file in a group
folder's trash bin keeps its row until it is deleted for good.

## The honeycomb API

The routes under `/apps/honeycomb/api/v1` belong to honeycomb's own screens and use your Nextcloud
session. They are an internal API: not for scripts or other apps, and they can change with any
release.
