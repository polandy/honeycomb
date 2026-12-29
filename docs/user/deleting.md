# Deleting photos

Every photo you delete goes to the Nextcloud trash bin, with all its files (JPEG, RAW and their
sidecars), where you can restore it until the trash bin empties itself. Keep a backup all the same.
honeycomb deletes a file for good only after you confirm a warning that names it (see
[Files the trash bin would not keep](#files-the-trash-bin-would-not-keep)).
An admin can turn deleting and moving photos off for everyone
([protect the originals](admin/apps-and-commands.md#protect-the-originals)). While it is off,
honeycomb shows no command that deletes: no **Review rejects**, no **Delete…** in the action bar or
the loupe, no **Remove RAWs**, no move of orphaned sidecars to the trash, and `Delete` and
`Ctrl+Backspace` do nothing. Rejecting still works.
The settings say *Deleting and moving is turned off by the administrator.*, and so does the message
when the admin turns it off while you have honeycomb open; **Reload folder** then hides the commands.

A photo restored from the trash bin comes back without a decision of its own. If a sidecar of its
files states a pick, reject or *Keep RAW*, honeycomb takes it over again the next time it sees the
photo, so it comes back; only when no sidecar of its files states one (it was never written, or is
not readable) does it come back without its pick, reject or *Keep RAW*.

A whole folder goes to the trash bin with **Delete folder…** in its ⋯ menu on *Folders* (see
[Browsing your library](choosing-folders.md#browsing-your-library)). **Restore** in its toast
puts it back where it was. When a folder of that name is in its place again, or its parent folder
is gone, it stays in the trash bin and the toast says so: restore it there.

## Delete every rejected photo

Reject the photos you do not want (`X`), then open the ⋯ menu and choose **Review rejects**, or
press `Ctrl+Backspace` (`⌘+Backspace` on a Mac). From 600 px window width the toolbar has the same
command as a trash icon with the number of rejects. It works like Lightroom's *Delete Rejected
Photos* and takes every rejected photo of the folders you cull, even the ones the filter hides.

1. The review shows every rejected photo. Tap one to rescue it: it is no longer rejected. A tile
   reads **Series** instead of **Rejected** when its series has one picked photo and all the others
   rejected, as after *Pick this, reject the rest*.
2. **Continue** opens the summary: how many photos and files go, from which folders, and the list
   of every file.
3. **Move … files to trash** sends them. Before that honeycomb lists the folders afresh, and the
   server moves a photo, as a whole or not at all, only while it is still rejected there. A photo
   someone picked in between stays, and the report says *No longer rejected*. When a folder cannot
   be listed just then, nothing of it is deleted and the report lists its photos as skipped; when
   the request fails, nothing is deleted and the toast says so.
   The moment you press it, the dialog turns into a progress view: *Moving 340 photos to trash*,
   a bar and *0 of 340 photos*. It counts as each answer arrives, with the files moved, the space
   freed and the time left (from 30 photos on). Each moved photo leaves the grid at once, the
   photos still waiting are dimmed, and one that could not move stays with a red *Not moved*
   badge. After 10 seconds without an answer a calm note says it is still working and nothing is
   lost.
   **Stop** ends the run after the photo in progress: *Stopped after 12 of 340*,
   with *Move the remaining 328*. **Run in background** (or the ✕) closes the dialog and lets the run
   go on as the job *Moving to trash* in the navigation, where *Open* brings the dialog back;
   keep the tab open until it ends (the delete of rejected photos across folders and the move of
   orphaned sidecars run on the server and go on with the tab closed, see
   [below](#delete-rejected-photos-across-folders) and
   [Clean up orphaned sidecars](sidecars.md#clean-up-orphaned-sidecars)).
   At the end a toast offers **Open trash bin** or **Show
   report**. There is no undo: restore photos from the trash bin.
   Each file takes the server a moment, so a large delete takes a while; the toast says how many
   photos moved, and the report lists every file that could not move, with the reason.

## Delete rejected photos across folders

On *Folders*, the progress card offers **Delete rejected…** for the shown level, and the ⋯ menu of
a folder offers **Delete 96 rejected…** for that folder. Both open the same dialog:

1. **Which rejected photos?** *Only <folder>*, *<level> and subfolders* or *Whole library*, each
   with its count. **Include folders shared by you** is off: a folder you share loses its photos
   for everyone you share it with too, and the dialog names it. **Only folders marked done** is off
   and says how many photos would stay with it on. A folder you may not delete in is skipped and
   named. Rejects saved only in XMP sidecars are not included.
2. **Review the rejected photos**, grouped by folder. Tap a photo to rescue it: it is saved as
   unflagged at once and stays, also when its sidecar still says rejected, and it keeps its *Keep
   RAW*. **Continue: delete N** counts without the rescued ones.
3. The summary says how many photos and files go, how much space is freed once the trash bin is
   emptied, how many pairs, singles and XMP sidecars, from which folders, and what is not touched.
   *Cancel* has the focus, so Enter deletes nothing. The whole library, or more than 1,000 photos,
   needs the word `delete` typed, in any case, before **Move N files to trash** works.
4. The dialog closes and the server moves the photos, each photo as a whole and only while it is
   still rejected; the job strip at the bottom shows the progress. On a phone the grid scrolls on
   past its last row, so the strip never covers the buttons there. The run goes on on the server
   when you leave the view, reload, close the tab or the browser; when honeycomb opens again, on
   this or another device, the strip shows the run or how it ended. With every honeycomb page closed
   it goes on at the next background job run (within five minutes with system cron; with *AJAX* cron
   only while someone uses Nextcloud). Nextcloud's activity lists these files as deleted by you,
   as it does with the page open. **Stop** ends the run after the photos in progress; what
   moved stays in the trash bin. A photo you rescue meanwhile stays where it is.
5. The result names what moved, the photos that stayed because someone changed them meanwhile, and
   the files that could not move, with the reason; each reason has its own words, and a delete the
   server did not take says so for the whole run. When a step of the run moves no file, the server
   logs a warning with the count of each result, for the administrator. A file Nextcloud deleted
   without keeping it in the trash bin counts as not moved, and the server logs an error with its
   file id. **Restore N** brings the
   moved photos back from the trash bin, rejected again; the toast after **Close**
   offers *Restore* too.
   honeycomb sends a large delete, and a large move of orphaned sidecars, in parts of at most
   16 KiB, so a limit on the request size in a proxy in front of Nextcloud does not stop it. A part
   that does not reach the server is named in the result (*Could not reach the server, so the
   delete did not start*); those photos stay rejected in their folders for a next delete.

While your admin protects the originals, the card shows a lock line instead and no menu offers
the delete. Immich photos are not part of it.

## Remove RAWs across folders

On *Folders*, under the chip **RAWs to decide** ([Cleaning up the library](cleaning-up-the-library.md#raws-to-decide)),
the card offers **Remove RAWs…** for the shown level, and each folder's **RAWs…** for that folder.
Only folders marked done take part, and only the RAWs of pairs that are neither rejected nor marked
*Keep RAW*; a RAW without a JPEG is never taken, and rejected photos go only through *Delete
rejected…*.

1. **Which RAWs?** *<level> and subfolders* or *Whole library*, each with its count. **Include
   folders shared by you** is off.
2. **Choose the folders**: each with its RAWs, their size and its photos marked *Keep RAW*;
   uncheck one to leave it out, or **Review…** it to move single photos between *RAW will be
   removed* and *RAW stays (Keep RAW)*. A folder you may not delete in is shown and left out.
3. The summary says how many RAWs and files go, how much space is freed once the trash bin is
   emptied, and what is not touched. The whole library, or more than 1,000 RAWs, needs the word
   `remove` typed first, in any case.
4. The dialog closes and the server moves each RAW with its own sidecar, as *Delete rejected…*
   does, in the job strip. The JPEG, its sidecar and its decisions stay. A JPEG without a sidecar
   of its own first gets one from the RAW's, so no values are lost; a photo where that fails keeps
   its RAW, and a message says how many.
5. A photo marked *Keep RAW* never loses its RAW: the server checks *Keep RAW* again on each photo
   right before it moves its RAW, so marking it during the run, here or on another device, still
   keeps it. A RAW whose JPEG was deleted or moved away meanwhile stays too, because it is then the
   only file of the photo. The result counts both among the photos that stayed in place. **Restore
   N** brings the RAWs back with the decision of their JPEG.

**⋯ → Remove RAWs…** inside a folder keeps such a RAW too
([Culling photos](culling.md)), and the delete report lists it as skipped.

While your admin protects the originals, none of this shows.

## Files the trash bin would not keep

A storage without a trash bin (for example some external storages), or a file larger than the
trash bin allows (`trashbin_size`, by default the free quota left), cannot go to the trash bin.
Instead of the report, a warning opens first: *N files will be deleted permanently*, each file
with its reason. The focus is on **Cancel**: it sends nothing more, the files stay and the
report lists them with the same reasons.
No key confirms the warning: `Enter` acts on the focused **Cancel**.
**Delete permanently** deletes them for good, with the other files of their photos; they cannot be
restored. The toast then also counts the files deleted permanently. Team folders have their own
trash bin and keep every file.

If your administrator turned permanent deletion off, the dialog is *N files cannot be deleted*:
it lists the files with their reasons, says *Permanent deletion is turned off by the
administrator.* and offers only **Close**. The files stay, and replacing a file in a move that
the trash bin cannot keep is refused the same way.

## Delete the photos you choose

Select photos and choose **Delete…** in the action bar, or press `Delete` on the focused photo or
in the loupe. The same summary opens, without the review.
