# Cleaning up the library

*Folders* is honeycomb's start screen. It lists the folders of your library, suggests the ones
worth culling first and shows how far you have come. Marking a folder done is a note for you: it
changes nothing in your files.

## Library roots

The list shows the folders below your **library roots**: folders of your own Nextcloud files that
hold your photos, for example `/Photos`. On the first run honeycomb asks *Where is your library?*:
tick one folder in the tree and press *Add as root*, repeat for more, then press *Show folders*.

- A root cannot lie inside another root or be added twice. Your home folder itself is no root;
  choose a folder in it.
- Once you have roots, the folder pickers of *Open folder*, the similarity scan and the orphaned
  sidecar scan offer only folders inside them; the rest shows *Outside your library roots*.
- The folder summaries behind *Folders* are refreshed by the server every hour, whether or not a
  tab is open, so a changed folder shows up without visiting the page; opening *Folders* also
  scans at once. Visual hashes are not part of that: they still need an open tab.
- Shared folders, group folders and external storage cannot be roots. They are not listed yet.
- Change the roots later in **Settings → Library**: add one the same way, or remove one with
  its ✕ button. Removing a root only takes its folders off the list; it deletes nothing.
- The first time, honeycomb counts the photos of every folder. The strip *Updating n folders*
  shows while it does; the list fills in as it goes.

## Suggested

*Folders* opens on the chip *All*, the folders of the level you see (see *Levels*). *Suggested*
lists the folders with undecided photos, the most worthwhile first. A folder ranks higher with
more undecided photos, with photos taken in series and with large (RAW-heavy) files. Each row
says why in words, for example *63 % undecided · 18 in series · 2019*. A folder where
every photo is decided, and not yet done, comes first with *Mark done* in its row.

Each row shows the folder's size at the right, with a bar against the largest folder listed, and
the title row shows how many folders are listed and their size together.

The third chip is *New photos*; *Suggested* and *New photos* sort by *Name*, *Size*, *Progress*
(the share of decided photos), *Most undecided*, *Oldest* or *Newest* too. The button next to the
sort turns *Name*, *Size* and *Progress* around: *A–Z* or *Z–A*, *Largest* or *Smallest* first,
*Least done* or *Most done* first. On a wide screen the header row above the list sorts by *Name*,
*Progress* and *Size* as well; clicking the active one again turns it around. Each chip lists
only the folders of the level you see, and opening a level shows *All* again.

## Levels

*Folders* shows one level of your library at a time, starting at your root. The top row stays
in view while you scroll: **Up** goes one level up, and the breadcrumb names the levels above;
tap one to go there. On a phone *Up* is a back arrow and the breadcrumb shortens a deep path to
its first and last levels. With several roots it starts at *Library*, where *All* lists the
roots. Below it the title row names the level, counts its folders and offers **Cull this
folder**.

On *All*, a folder with subfolders opens its level: tap the row or its arrow. The row *Photos
directly in* holds a level's own photos, without its subfolders. A chain of single subfolders
shows as one row, for example *2019 / Trip*.

The switch **Include subfolders**, on by default and kept for you, decides what a row and *Cull
this folder* cover: on, a folder counts and culls its subfolders too; off, only its own photos.

*Cull* opens the folders in the grid, at the place you stopped. *Back to folders* in the cull
returns to the same level, which keeps its scroll, filter and sort.

## Hide done

The chip **Hide done** in the *Filter* group hides the folders you marked done from *All*; a
folder with subfolders hides once everything inside it is done. A line below the list says how
many it hides, with **Show** to bring them back, or *Every folder here is done* when nothing is
left. Done rows that show carry the *Done* badge. The chip is kept for you. *Suggested* always
hides done folders and *New* never does, so the chip is fixed there.

## Mark done and Reopen

Press **Mark done** in a folder's row, left of *Cull*, when you are finished with it; the ⋯ menu
offers it too. No dialog asks first; a toast says *Marked … done*, with how many photos stay
undecided, and offers *Undo* for a few seconds. A folder where every photo is decided shows *Mark
done* in place of *Cull*, and the *Cull finished* card offers it for the folder you just culled. A
read-only or done folder shows no *Mark done*; *Reopen* is in the ⋯ menu.

The grid of a single folder offers **Mark done** right of the progress too. While photos are
undecided it still marks the folder, and the toast says how many stay undecided. Once you decide the
last photo, the button turns blue and a banner asks *Mark this folder done?*; **Not yet** hides it
until you open the folder again. A done folder shows *Done · date* next to its name, **Reopen** in
the toolbar (on a phone both are in its ⋯ menu) and a band with the next suggested folder and **Open
next folder**. The grid offers none of this for several folders, a folder with subfolders, a
read-only folder or a folder cut to the first 20,000 photos.

A done folder moves out of *Suggested*. **Reopen** in its ⋯ menu takes it back; a toast says
*Reopened …*. A folder you are not allowed to change (a read-only share) offers neither.

A folder with subfolders does it for all of them at once. Its ⋯ menu offers **Mark all done**,
which marks every subfolder you may change and skips the read-only ones; the toast says how many it
marked and skipped, with *Undo*. Its row offers *Mark all done* too, left of *Cull*, as a folder
without subfolders offers *Mark done*; with **Include subfolders** off only a subtree where every
photo is decided offers it there. **Reopen all** in the same menu takes every done folder of the
subtree back.

The status belongs to the folder, not to you: everyone who may change the folder sees it done.

Marking a folder done decides its unflagged photos: the folder counts as complete, and the library
progress and your statistics count them as decided. Nothing is written for them; they stay
unflagged for every other program. *Reopen* makes them undecided again.

## RAWs to decide

A folder marked done may still hold the RAW files of the photos you keep. The chip **RAWs to
decide N** in the *Filter* group lists the done folders with such RAWs: pairs of a RAW and a JPEG
that are neither rejected nor marked *Keep RAW*. It shows only while there is one, and never while
your admin protects the originals. Each row shows *RAW 334 · 8.2 GB* and **RAWs…**, which opens
the photos of that folder in two groups, *RAW will be removed* and *RAW stays (Keep RAW)*. Tap a
photo to move it to the other group; this saves *Keep RAW* at once. **Keep all RAWs** takes the
folder off the list until you mark it done again; **Remove RAWs of N photos** moves those RAWs to
the trash bin. For many folders at once use **Remove RAWs…** on the card
([Deleting photos](deleting.md#remove-raws-across-folders)).

## New photos

A done folder remembers how many photos it held when you marked it done. When photos arrive later
it shows the badge *n new* and **Cull new** in its row. *Cull new* opens the folder with the filter
*Unflagged*, so you see just the photos you have not decided. The new photos count as undecided
until you mark the folder done again.

## Library progress

The card on top of *Folders* says in one sentence how many photos are still open and how many
folders are done, for the
whole library and, with several roots, for each root. Below it: how many folders are done, how
many you marked done this month, and the share of photos decided, as a cross-check: it can be
higher than the share in done folders while folders are still open. Marking a folder done raises
the number at once.

The same card sits on the [statistics](statistics.md) page, with a link to *Folders*. While you
have no library roots it says *Choose your library*.

On *Folders* the card also names the rejected photos of the shown level, for example *812 rejected
photos · about 31.4 GB in 4 folders*, with **Delete rejected…**; see
[Deleting photos](deleting.md#delete-rejected-photos-across-folders).

## What is never written to a sidecar

Marking a folder done, reopening it and the library roots never write an XMP sidecar, never
touch a photo and move nothing to the trash bin. They live in honeycomb's own tables
([your files and privacy](your-files-and-privacy.md)). A cull writes to the sidecars: stars,
colour labels and tags always, and the flag and *Keep RAW* by default ([sidecars](sidecars.md)).
