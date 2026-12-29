# Selection folders

Many photo libraries hold old *selection folders*: folders such as `selektion-trip-asia-2009` or
`Auswahl 2011` into which the best photos of a trip were once copied, and *slideshow folders* such
as `Diashow Rom 2015` into which photos were copied for a slideshow. The **Selection folders** page
finds those copies, names the original each one came from, and shows how sure that is. It writes
nothing while it scans. **1 · Tag photos** then writes the trip tag into the originals' sidecars,
and **2 · Trash copies** moves only the copies verified unedited to the Nextcloud trash bin, each
step only after your confirmation. honeycomb never deletes a photo for good.

## Choose the folders

Open **Selection folders** in the navigation. The page lists the folders below your library roots
whose name contains `selekt`, `auswahl`, `selection`, `best of`, `diashow` or `slideshow` (also
`dia-show` or `Slide Show`), with their photo counts, all unticked so you go through the folders one
at a time. **Select all** and **Select none** above the list tick or untick every row. Each folder
shows where it lies: "2019/2019-07 Sardinien / Selektion", so several folders named *Selektion* are
told apart. A long path is shortened in the middle; hover over it, or press and hold, for the whole
path. The list is in the order of the paths, and **Filter by path** keeps the folders whose path
holds the words you type; ticked folders the filter hides are still scanned. A folder whose name
says only *best of* reads "not a selection?", a slideshow folder reads "Slideshow". **Add a
folder…** opens the folder tree and adds any other folder, ticked; it counts as a slideshow folder
when its name says so, otherwise as a selection folder. **Scan 3 folders** starts the scan; with
nothing ticked it is off and says "Tick at least one folder".

You can also start from *Folders*: a folder's ⋯ menu has **Check as selection folder…** (with
"Looks like one" when its name looks like a selection folder), which opens this page with only that
folder ticked and **Scan 1 folder** ready. A folder that holds selection folders further down shows
**Selection folders inside (2)…** instead, which opens the page filtered to that folder with
nothing ticked.

## Reading ahead

A scan has to read data from every photo it compares, which takes minutes in a large library. So
honeycomb reads it ahead in the background as soon as your library holds a folder found by name,
even when no page is open. Under "Found by name in your library" one line says how far it is:
"Reading ahead for a faster scan: 12,400 of 50,800 files" (photos and their sidecars), or "Reading
ahead for a faster scan starts soon". Once everything is read the line is gone, and a scan takes
seconds. New and changed photos are read later in the same way.

You need not wait for it: a scan started earlier reads what is still missing itself and finds the
same matches. The reading ahead pauses while you scan and never changes a photo. It stops at a
library of more than 1,000,000 photos and sidecars. It also stops when the copies, their possible
originals and the folders it lists at one time (about 5,000 files, or one larger folder) together
hold more than 120,000. A scan then reads what is missing itself.

## The scan

The scan reads the copies first. Then it looks for their originals beside each selection folder:
in the folder that holds it, and all folders below that one ("Searching beside the selection folders
120 of 400 photos…"). Only while copies of a selection folder are still unmatched does it go one
folder higher ("Searching 1 folder level higher…"), up to your home folder. A folder whose originals
lie next to it is done after reading only its trip; one copy that has no original anywhere makes the
scan read the whole library once. Where a copy matches a photo nearby and another one farther away,
the nearby one is its original. The page shows "Matching 1,240 of 2,010 photos…" with the counts
per rule. **Pause** waits and **Resume** goes on; **Stop** ends the scan,
and the folders it did not finish read **Not scanned**. **Keep culling** goes back to the cull while
the scan goes on; it shows under **Background jobs** on every honeycomb page.

The scan runs on the server, so you can close the window and find it finished later. With every page
closed it goes on when Nextcloud's background jobs run: about every five minutes with system cron;
with *AJAX* cron only while somebody uses Nextcloud. An open honeycomb page moves it on faster. You
see the same scan, with **Pause**, **Resume** and **Stop**, on every device you sign in on. A
finished scan stays under **Background jobs** until you press **Dismiss**; its result stays.

A photo that cannot be read does not stop the scan. If the scan itself fails, the page reads "The
scan failed at … photos." and **Resume** goes on from there.

A copy is matched to its original by the document id Lightroom or digiKam wrote, by the same bytes,
or by the capture time, camera serial and image number. Only photos outside the ticked folders,
below your library roots and not in hidden or shared folders, count as originals. In a Team folder
with advanced permissions, the scan leaves out every subfolder you may not open.

## The preview

The top shows the ticked folders and their photos, one bar and its legend:

- **Identical**: the same bytes as the original.
- **Re-encoded**: other bytes, the same pixels (saved again).
- **Edited**: cropped, rotated, retouched or exported differently, or the pixels could not be
  compared.
- **DNG only**: the original exists only as a RAW file.
- **No original**: nothing matched, more than one original matched, or the file could not be read.

Each folder row has its own bar; unticking a folder leaves it out. Press a row to open its detail:
the trip, its kind, the tag the originals will get (`Selektion/<trip>`, or `Diashow/<trip>` for a
slideshow folder, with **Edit tag**), the folders that
hold the originals, and the pairs, which the class chips filter. Each pair shows the copy, the
original, the class and why. Press a pair's thumbnails to compare the copy with its original side by
side, or, without an original, to see the copy large. Both only look: nothing can be picked, rejected
or changed there, and closing returns to the same place. If a file is gone since the scan or you
cannot read it, the page says so; **Scan again** updates the list. Under **More**, **Exclude** leaves
a pair out of every later step and **Not a copy** treats it as having no original; both can be taken
back and are kept with the scan.

**Kind** switches a folder between **Selection** and **Slideshow**, for a folder whose name does not
say what it is: the tag changes between `Selektion/<trip>` and `Diashow/<trip>` at once, and the
trip stays. Once the folder's tags are written the switch is off, like **Edit tag**.

On a phone the detail opens as its own view with **Back to Selection folders**; on a tablet in
landscape and on a desktop it stands beside the list.

**Scan again** scans the same folders and reads only the files that changed; **Choose folders** goes
back to the list of folders.

## Step 1: tag the originals

At the bottom of the page a footer shows the steps, *1 Scan · 2 Tag originals · 3 Trash copies*, and
the button **1 · Tag 2,010 photos**. Step 2 stays locked until step 1 ran over every ticked folder
("Step 2 unlocks when the tags are written.").

While a scan or a step runs, the footer shows it: a moving indicator, how far it is ("Tagging 120 of
432 photos…"), a bar and **Stop**. At the end it says what happened and what comes next, for example
"Next: step 2 moves 969 copies to trash". When photos were left behind, **Details** lists each one
with the reason and what you can do.

The button opens a confirm that counts what gets the folder's tag, `Selektion/<trip>` or
`Diashow/<trip>`:

- the originals of identical and re-encoded copies;
- the originals of edited copies, and those copies too, which also get `Derivative`;
- the originals of DNG-only copies, in their RAW's sidecar;
- copies without an original, which get the tag themselves.

Excluded pairs and unticked folders take no part. No file moves in this step: honeycomb writes the
tag into `digiKam:TagsList`, `lr:hierarchicalSubject` and `dc:subject` of each photo's sidecar and
creates a missing sidecar beside the photo; the JPEG itself is not changed. It also works with
*protect originals* on.

The step runs on the server as the job **Tagging photos**; the first frame already reads "Tagging 0
of 2,010 photos…". You can close the window and find the tags written later. As with the scan, an
open honeycomb page moves it on faster, and with every page closed it goes on when Nextcloud's
background jobs run. **Background jobs** shows it with **Pause**, **Resume** and **Stop** on every
device you sign in on; a paused run also has **Resume** in the footer. Which photo gets which tag is
fixed when you start.

A photo that has the tag already counts as done and is not tagged again. It ends as "Tagged 2,010
photos", or "Tagged 1,990 photos · 20 failed" with **Details** (each file and why: *changed since it
was read*, *read only*, *could not be saved*, *its folder cannot be read*, *its sidecar cannot be
changed safely*) and **Try failed files again**, or "Stopped: tagged 400 of 2,010 photos".

A photo you moved or renamed since the scan is found and tagged where it lies now, TIFF and PNG
files too. A photo that is gone reads *no longer in your files; scan again*: **Scan again** brings
the page up to date. A failed photo never blocks the rest; only its own copy stays out of step 2. A
sidecar that is damaged or is no XMP is left exactly as it is; repair or remove it, then try again.

If the step itself fails, the footer reads "Tagging failed at … photos." and **Resume** goes on from
there. Step 2 stays locked until step 1 reached every photo of the ticked folders; after **Stop**
press step 1 again to tag the rest.

While the tags are written or the run is paused, no scan starts and a folder's trip and kind stay as
they are; the page says so. In the same way step 1 waits until a scan has ended.

### Remove these tags

**Remove these tags** stands beside **Scan again** at the top of the page and on the result card. It
takes off exactly the tags step 1 added for the ticked folders, however often you ran it, from
exactly those files; tags a photo had before stay, and a tag you removed meanwhile is skipped. It
runs on the server like step 1, so you can close the window. Until
you press it, the folder's **Edit tag** is disabled ("Remove these tags first to change the tag").

## Step 2: move the verified copies to the trash bin

Once the tags are written, **2 · Trash 969 copies** counts the *Identical* and *Re-encoded* copies
whose original got its tag in step 1, in this run or an earlier one; a copy whose original failed in
step 1, already had the tag before, or is a TIFF or PNG, whose sidecar the check below does not
find, is not counted and stays. The button opens a confirm, a sheet from the bottom on a phone:
"Move 969 copies to trash?" with the identical and re-encoded counts and what stays in place (edited
exports, copies of DNG-only originals, selection-only photos, copies without a checked tag on their
original). **Cancel** has the focus; the red **Move 969 copies to trash** starts the step.

Right before a copy moves, the server checks its original again: it must still exist outside the
selection folders, still hold the tag in its sidecar, and its bytes (or, for a re-encoded copy, its
pixels) are read again and must still equal the copy's. The copy itself must be unchanged since the
scan. A copy that fails any check stays where it is. The copy goes with its sidecar, through the
same trash code as the rest of honeycomb, and never for good: a copy the trash bin would not keep
"could not be moved" and stays.

The step runs as the job **Moving copies to trash** with **Stop**; the copies being moved are dimmed
in the folder detail. It ends as:

- "Moved 969 photos to trash · 4.1 GB freed" with **Open trash bin**; there is no Undo, the trash
  bin restores each copy to its selection folder, where the next scan finds it again;
- "Moved 966 photos to trash · kept 3 copies: their original changed since the scan", which stays
  until closed, with **Details** (each kept copy and why) and **Scan again**;
- "Stopped: moved 400 of 969 photos to trash";
- "No answer in time: it may have run on the server" with **Reload folder**;
- "Could not move the copies to trash. Nothing was moved. Try again."

Afterwards the preview no longer counts the moved copies. When your admin has switched on *protect
originals*, the button reads "Moving and removing is switched off by your admin" instead, and
the footer names no next step; the scan and step 1 still work.

## Step 3: move the photos that stayed

Once step 2 ended for a folder, the result card above the footer reads "Resolved 23 folders" with
what was tagged, moved to trash and what stayed. A folder whose photos are all edited, DNG only or
without an original has nothing to trash: it gets there right after step 1, and the card reads "No
copies to trash in this folder." with what stays and why. Photos that exist only in a selection
folder (*No original*, also the ones you marked *Not a copy*) are never trashed. If they carry their
tag, the card offers **Move into trip folders…**. The edited copies and the copies whose original is
only a DNG are offered with them, so the selection folder can end up empty. Nothing moves until you
confirm, and the move is never on by default.

The confirm, a sheet from the bottom on a phone, lists each selection folder with its photos and
where they go: "96 into Trips/2009 Asia". The target is the deepest folder that holds all of the
folder's matched originals. A folder without a matched original asks you to **Choose a folder**;
its photos wait for that choice. **Choose another folder…** changes any line.

Below its line each folder lists its edited and DNG only copies with the picture, the name and why
the copy stayed. All are ticked; take the tick from a copy to leave it in the selection folder, or
use the tick beside **Edited** or **DNG only** for all of them. The counts and the button follow.
Photos without an original always go along; **Exclude** one in the preview to keep it where it is.

An edited copy often has the name of its original. The confirm says how many names are already taken
in the trip folders; those photos stay where they are. honeycomb renames nothing.

A **DNG only** copy that lands in the same folder as its DNG, with the same name before the
extension, becomes one pair with it: from then on you rate, tag and delete the two as one photo.

A photo that already had the tag before step 1 is not offered, as honeycomb did not write that tag.

The step runs as the job **Moving photos** with **Stop**, each photo with its sidecars. A name
already taken in the target is never replaced: that photo stays and is reported "name taken". The
originals are not touched and nothing is deleted. It ends as:

- "Moved 585 photos into their trip folders" with **Undo**, which puts them back where they were;
- "Moved 580 of 585 photos into their trip folders · 5 stayed", which stays until closed, with the
  photos that stayed and why, and **Try again**;
- "Stopped: moved 200 of 585 photos".

Afterwards the page scans the folders again, so the moved photos no longer show in the selection
folder.

## Resolved and empty folders

A folder row reads "Resolved 2026-12-14 · 3 left in folder" once step 2 moved copies out of it;
**Scan again** covers it again. A folder that had nothing to trash reads "No copies to trash in this
folder · 3 left in folder". A folder with either line that holds nothing, hidden files included,
offers **Remove empty folder…**. A folder with a hidden file such as `.nomedia` is not empty and
does not offer it, nor does one that still holds something a Team folder's advanced permissions hide
from you.

The confirm "Move the empty folder selektion-trip-a-2010 to trash?" has **Cancel** in focus and the
red **Move folder to trash**. The server checks again right before: if anything was added since the
page loaded, the folder stays and the page says so. The folder goes to the trash bin, never for
good; the toast offers **Open trash bin**. Nothing removes a folder on its own.

## Coming from Duplicates

The *Duplicates* page never removes a copy in a selection or slideshow folder: it shows such a copy
as **Locked: selection folder**, and a folder pair with such a folder offers **Open in Selection
folders**. That button opens this page on the folder: its detail when the last scan covered it,
otherwise the folder list with only that folder ticked and **Scan 1 folder** ready. Once step 2
moved copies out of a folder and none waits in it any more, the copies still in it are no longer
locked on *Duplicates*. A copy waits as long as the scan found an original for it and it is still in
the folder, also an edited one; **Exclude** or **Not a copy** settles it. A folder that had nothing
to trash, or that your last scan left out, stays locked there. These photos keep a folder locked
too, each with its own way out:

- **A photo your last scan does not list although a scan can,** such as one added since: scan the
  folder again and settle the photo.
- **A hidden photo** (its name, or the name of a folder above it, starts with a dot) **or a photo in
  a subfolder you may not open.** Every scan leaves these out, so scanning again changes nothing
  while the photo stays hidden or closed to you. Move the photo out of the folder or delete it; in a
  subfolder you may not open, someone with access has to do that. Or make the photo visible, or get
  access to the subfolder, then scan the folder again and settle the photo.
- **A copy without an original you can open,** also an excluded one: move it out of the folder, for
  example into its trip folder. If its original is only hidden or closed to you, you can also make
  the original visible or get access to it, then scan again and settle the copy.

With *protect originals* switched on by your admin, neither the move nor **Remove empty folder…**
is offered.
