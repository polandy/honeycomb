# Troubleshooting

For Nextcloud admins. honeycomb logs to Nextcloud's own log (`nextcloud.log`, app `honeycomb`),
never a path or a file name: a line names a file id, and `occ` or the Files app turns that into a
file. Raw error text never reaches a user, so the log is where to look when a user reports
*Something went wrong*. [Apps and commands](apps-and-commands.md) lists the `occ` commands used
below; Immich lines are explained in [Immich](immich.md).

## Find a reference in the log

When a request fails in a way honeycomb does not know, the failure toast shows *Reference:* and
eight characters, for example `a1b2c3d4`. Search `nextcloud.log` for that text: the `error` line
*A route failed unexpectedly* holds the same `ref`, the route and the exception with its trace.
The user never sees more than the reference.

## Which log lines mean what

`warning` lines name something that went wrong for one file and was handled; `error` lines name
something that left data behind or failed a whole request.

| Log line | Level | Meaning | What to do |
|---|---|---|---|
| `Allowed memory size of … exhausted` | error (app `PHP`) | PHP's `memory_limit` was too small for the request or cron run. | [How much memory it needs](installing.md#how-much-memory-it-needs). |
| `The library is too large to read ahead for the selection folders` | warning | Too many files to read ahead; scans still work. | [When it was too little](installing.md#when-it-was-too-little). |
| `A route failed unexpectedly` | error | A request hit an error honeycomb does not know and answered *Something went wrong* with a reference. The line names the route and the same `ref`. | [Find a reference in the log](#find-a-reference-in-the-log). |
| `A route failed in the storage` | error | A request hit a storage error (unreachable external storage, a full disk) and answered *Something went wrong*. | Fix the storage; the user retries. |
| `A file could not be moved to the trash bin` | warning / error | The delete of one file failed; the picture stopped there and its other files were *skipped*. | [A delete that stopped half-way](#a-delete-that-stopped-half-way). |
| `A file could not be checked for the trash bin` | warning | The check before a delete failed for one file; nothing of its picture was touched. | Retry the delete; check the storage. |
| `Could not read the size of a file to count it` | warning | The trash bin size check could not read a size, so the file counts as not kept. | Retry; check the storage. |
| `A file was deleted permanently` | warning | A file was deleted for good after the user confirmed a warning (no trash bin on its storage, or too large for it). Names the file id and user. | None; this is the audit trail. |
| `Could not remove the flag rows of trashed files` | error | The picks and rejects of trashed files stayed in the database. | `occ honeycomb:cleanup` removes them. |
| `An orphaned sidecar could not be moved to the trash bin` | warning | *Clean up orphaned sidecars* failed for one sidecar. | Check its permissions; run the clean-up again. |
| `A file could not be moved`, `A file could not be checked for a move` | warning / error | A move of one file failed; the picture stays where it was or was moved back. | Check permissions and locks of the target folder. |
| `A file stays under its temporary name` | warning | A move that replaces a file moved its file aside and could not put it back. The file id is logged. | `occ honeycomb:move:recover <user>` ([a move that stopped half-way](#a-move-that-stopped-half-way)). |
| `Files of a replacing move wait under their temporary name; restore them with occ honeycomb:move:recover` | warning | The daily sweep found files a replacing move left under their temporary name; logs their count. | [A move that stopped half-way](#a-move-that-stopped-half-way). |
| `Could not look for files a replacing move left under their temporary name` | warning | The daily sweep could not search one user's folder; logs the user. | Check that the user's storage is available. |
| `A stranded file could not be restored` | warning | `occ honeycomb:move:recover` could not rename one file; logs its file id, its folder's file id and the reason. | Check the file's lock and permissions, or free one of its names, and run the command again. `locked` also means that a honeycomb request was using the name just then. |
| `A moved file could not be moved back` | warning | A failed move could not undo its first files, so a picture is split over two folders. | Move the files of the picture together again. |
| `honeycomb client error` | warning | An unexpected error in a user's browser (the *Something went wrong* message). The data names `userId`, `errorName`, `errorMessage`, `stack`, `appVersion` and `count` (how often it repeated), with paths and web addresses replaced by `<path>`, `<url>` and `<query>`. | [*Something went wrong*](#something-went-wrong-reload-the-page-before-you-continue); include the line when reporting the problem. |
| `honeycomb file action` | info | The audit line: one per file the app trashed, deleted, moved or wrote. | [What the app did to a file](#what-the-app-did-to-a-file). |
| `A file was replaced permanently` | warning | A move replaced a file the trash bin would not keep. | None; audit trail. |
| `The rows of a file could not follow it to a new file id` | error | A move gave a file a new file id and its picks and rejects stayed with the old one. | The user flags the file again; `occ honeycomb:cleanup` removes the old rows. |
| `A folder the move created could not be removed` | warning | An empty folder from a failed move stays. | Delete it in the Files app. |
| `A folder could not be read, so it is not removed as empty.` | warning | The check before a folder is removed as empty failed (*Duplicates*, *Selection folders*, a failed move or Immich copy); the folder stays. Names the folder's file id. | Check that its storage is available; remove it in the Files app if it is empty. |
| `A sidecar could not be saved` / `read` | warning | A write or read of an `.xmp` failed for one file (locked, read-only, not valid XMP). | Check the file's permissions and lock; the user sees it as *not saved*. |
| `The embedded XMP of a JPEG could not be read`, `Could not read the header of the RAW file …`, `Could not open the RAW file …` | warning | One photo could not be read for its rating, date or camera. The grid shows it without. | None, unless many files fail: check the storage. |
| `Rendering previews without the lock another request holds` | warning | Two renders of one photo ran at once after a 30-second wait; a tile can be broken. | Check that `filelocking.enabled` is on and the lock backend (Redis) answers. |
| `Refused an embedded RAW preview: its pixel size is unreadable or above the limit` | debug | A RAW's embedded JPEG declares over 120 megapixels or a frame header that cannot be read, so it is not decoded; the next smaller one is used, and a RAW with none left has no preview (a placeholder in the grid). | None for a broken or crafted file; a genuine camera file above the limit is not previewed. |
| `The warm-up stopped at its time budget` | warning | A warm-up request ended early; the remaining previews render when opened. | None. |
| `Could not count the pictures below a folder.`, `Could not count the statistics.` | warning | A count failed; the overview shows the folder without a number. | Check the database. |
| `Library scan job …`, `Render job …`, `RAW header job …` | warning | A background job got a bad job argument or a root it cannot scan; it ends. | Check that the user and their folder exist; `occ honeycomb:jobs`. |
| `Could not remove the series without members`, `Could not remove the Immich decision rows …` | error | A step of the daily sweep hit a database error; the sweep is `failed` in `occ honeycomb:jobs`. | Check the database; the next sweep retries. |
| `The Immich connections file cannot be read` / `is invalid`, `The key file of the Immich connection … is missing or empty`, `The Immich connection …` | error / warning | The connections file or one connection is broken. | [Immich](immich.md). |
| `honeycomb … is not from before …` | warning | The reinstall opt-in for an old install ran on a newer one and dropped nothing. | [Release notes](release-notes.md). |

## What the app did to a file

After an incident, `honeycomb file action` tells what the app did to which file. It is one `info`
line per file, written after the outcome is known, for a success and for a failure; it holds file
ids, never a path or a file name:

| Field | Value |
|---|---|
| `action` | `trash`, `delete` (for good, after the user's warning), `move`, `replace` (the file a move replaced, trashed or deleted for good), `sidecar-create`, `sidecar-replace`, `sidecar-trash` `immich-copy` (a file *Move to Nextcloud* copied from Immich and verified) or `copy` (a copy *Copy…* made; its half copies and *Undo* log `trash`) |
| `user` | The user who asked; for `occ honeycomb:move:recover` the owner of the file |
| `fileId` | The file; `0` for a sidecar that failed to be created, as no file exists. A move that fails halfway logs a `move` line with `result` `movedBack` for each file it brought back |
| `result` | The wire result of the file, for example `trashed`, `deleted`, `moved`, `saved`, `copied`, `notPermitted`, `locked`, `failed` |
| `targetFolderId` | Only a `move` that moved a file: the folder it went to |

Turn up the log to see it. Nextcloud's default level is `warning`, which hides these lines:

```sh
occ log:manage --level=info
```

A request with 1,000 sidecars writes 1,000 lines, so the cost shows only while the level is lowered
(set it back with `occ log:manage --level=2`). Look up a file id with `occ info:file <id>` or in
the Files app. To stop the lines even at `info` level:

```sh
occ config:app:set honeycomb audit_log --value=no
```

`occ config:app:delete honeycomb audit_log` turns them on again; any value but `no` keeps them on.
A failing log never changes the result of the file operation.

## *Something went wrong. Reload the page before you continue.*

honeycomb shows this error message once when something in the page failed that it did not expect
(a bug, not a failed request, which has its own message). Repeats of the same error do not show
it again. The page may no longer save what the user decides, so they press *Reload* before they
continue. The details are in the browser's developer console (the line *Unhandled error in the
honeycomb UI*), and the same error reaches the Nextcloud log as the line `honeycomb client
error` unless [its report is turned off](apps-and-commands.md#report-browser-errors); include
either when reporting the problem.

## A move that stopped half-way

A move that replaces a file first renames its file to a hidden `.honeycomb-<file id>-<name>` in the
target folder, then sends the old file to the trash bin, then gives its file the name. When the PHP
process ends between those steps, the file stays hidden under that name; older versions named it
only `.honeycomb-<file id>`. The daily sweep logs their count. List them with
`occ honeycomb:move:recover <user> --dry-run` (or `--all`), then run it without `--dry-run`: each
file gets its name back, or `<name> (recovered <file id>)` when that is taken, and an old-form file
gets `recovered-<file id>` with an extension that fits its type. The file keeps its file id, so its
decisions stay. Nothing is deleted; compare a recovered file with the one that took its name and
delete the one you do not want in the Files app.

## A delete that stopped half-way

A delete trashes a picture's members first and its sidecars last, and stops at the first failure
(DELETE-001). What stays behind is traceable:

1. The log has the failing file's id (`A file could not be moved to the trash bin`).
2. The user's trash bin holds the files that went; *Restore* in the Files app brings them back.
3. `occ honeycomb:delete:state <user> [<path>]` lists the sidecars whose photo is gone, one line
   with the file id and path each, and changes nothing. A sidecar is orphaned when its photo or
   video was trashed and it was not.
4. The user trashes them with *Clean up orphaned sidecars* in honeycomb's settings, or restores
   the photo.

The picks and rejects of trashed files are a separate leftover: `occ honeycomb:cleanup` removes them
([apps and commands](apps-and-commands.md#occ-commands)).

## Users get banned while a grid loads

Intrusion-detection rules that count page requests per client IP (for example CrowdSec's
`crowdsecurity/http-crawl-non_statics`) see every thumbnail honeycomb loads as a request. A grid
of a few hundred pictures sends that many in seconds. honeycomb serves all images from one fixed
path, `/apps/honeycomb/api/v1/image` with the file id in the query, so the default scenario counts
one file name and does not trigger. If a rule still does, for example one that counts whole URLs,
whitelist that path (`/index.php/apps/honeycomb/api/v1/image`, and `/index.php/apps/honeycomb/api/v1/images/`
from releases before this change) for logged-in users in the reverse proxy or in the rule's
whitelist, or exempt the networks your users work from.
