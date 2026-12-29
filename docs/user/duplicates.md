# Duplicates

The **Duplicates** page finds copies of the same shot saved more than once in your library roots
and moves the copies you do not keep to the Nextcloud trash bin. Nothing is removed without your
confirmation.

## Scan the library

Open **Duplicates** in the navigation and press **Scan library**. The server hashes your photos in
the background, a few hundred at a time, so you can leave the page or close the tab; the job shows
under **Background jobs** and goes on. The card reads "Hashing 12,480 of 48,200 photos" with the
count of each phase. The first run on a library with many RAW-only photos can take hours; later
runs read only what changed. **Stop** takes the job away; **Scan library** goes on where it stopped.

A file the server cannot read or render a preview of, for example a damaged JPEG, is skipped and
remembered, so the scan still reaches its total and later scans do not try it again until the file
changes. An admin can make every such file be tried again by clearing the cache
([Clearing the cache](cache.md)).

Without a library root in the settings there is nothing to scan.

## Where your copies are

The page opens on **By folder**: one row for every two folders that hold copies of the same
photos, the pair that frees the most space first. A row shows both folders with their whole path
(a long path loses its middle, `Photos/…/Camera`; hold the pointer over it for the rest; rows that
would read alike show the folder in which they differ, and then a long path may take two lines),
what each folder is, how many copies and how much space they take, and "98 % of this folder are
copies".

Each folder is labelled with a **kind**, found from its name: **Trip** (`2020-08 Gardasee` in the
folder `2020`), **Backup**, **Export**, **Import**, **Selection folder**, **Slideshow folder** or
**Other**. The label is a word, not only a colour. A pair that has a selection or slideshow folder
reads **Handled in Selection folders**: those copies are dealt with there. **Needs a decision (3)**
counts the groups in the pair that honeycomb cannot settle alone, and "also in 1 more folder" says a
copy lies in a third folder as well.

Narrow the list with **Kind**, the folder search, **Needs a decision** and, with more than one
library root, **Library folder**. Press a row to see only the groups of that pair under **By
group**; **Show all groups** brings the rest back. **By group** is the list of groups described
below. Nothing on **By folder** removes a file.

## The groups

While the groups load the page reads "Loading groups…". The scan button reads **Scan again**
once a scan has hashed photos, also when it found no copies.

Each row is one group of copies: a thumbnail, **Exact copy** (the same bytes) or **Same image**
(the same picture in another file), the number of copies, how much the other copies would free, and
the copy honeycomb would keep with the reason, for example "Keeps IMG_2041.jpg: has a RAW". A
group the rules cannot decide reads **Needs a decision**; one with a copy that lacks a capture
time reads **Check this one**.

Use the tabs to show one kind, **Sort** by most saved or by tier, and **Needs a decision** to list
only the groups that need you. Shots of one scene are not copies. Next to the tabs, the link
**Near-duplicates and bursts: see the series in the cull** takes you back to the cull, where a
*series* (shots of one scene to choose among, see [similarity](similarity.md)) is compared and
never cleaned up here.

## Choose the folder you keep: a rule per folder pair

By default honeycomb picks the copy to keep from its RAW, whether it looks like an export, its size
and its age. If you keep your trips in one folder and backups or exports in another, tell it per
folder pair: in **By folder**, press a pair, and under **Rule for this pair** pick **Keep the copies
in …** for one of the two folders, or **Decide per group** for no rule. The folder kinds suggest
one side (*Suggested*), usually the trip. Arrow keys move between the three choices. The rule is
saved at once; it writes nothing to your files and removes nothing, so you can save it even while
your admin has switched removing off.

Below the rule, a preview counts what it does: how many groups **follow the rule**, how many still
need a **decision** (a pick and a reject, burst frames, or nothing tells the copies apart) and how
many need a **check**, and what the merge writes into the kept copies ("37 ratings, 12 tag sets").
A group's line then reads "Keeps IMG_2041.jpg: is in the folder your rule keeps".

These counts can be incomplete or wrong, since the preview reads no files: a folder you never
opened has ratings and tags honeycomb has not read yet. The confirmation before anything moves reads
the files and names what is really merged.

A rule never keeps the smaller copy: when the other copy has more pixels, or a RAW the kept one
lacks, the group says *Check this one* and the other rules pick the keeper. Without a rule, too, a
group whose suggested copy has fewer pixels than another one says *Check this one*, and so does one
where a copy to remove has a RAW that is not the same file as the kept copy's; if nothing else tells
such copies apart, the group **Needs a decision**. A rule never removes a
copy in a selection or slideshow folder either; those belong to *Selection folders*.

### Clean up a pair by its rule

Once a pair has a rule, a bar below its groups reads, for example, "398 groups follow the rule" and
"412 copies (430 files) to the Nextcloud trash bin · saves 1.9 GB · 14 stay". **Review and move…**
takes exactly the groups that follow the rule; a group that needs a decision or a check, or whose
kept copy lies in a third folder, stays for you. The bar hides while you tick groups yourself, and
while your admin has switched removing off.

## Selection and slideshow folders

Copies in a selection or slideshow folder are **locked** here, because *Selection folders* first tags
the trip into the originals and only then moves a verified copy to the trash bin. Open such a pair
and it reads "Locked: selection folder" with **Open in Selection folders**, which takes you to that
folder there (see [Selection folders](selection-folders.md)). In a group the copy reads **Locked:
selection folder**; the other copies can still go, so a backup copy beside a trip copy and a
slideshow copy is removed while the slideshow copy stays. The space a group frees never counts a
locked copy, and the server refuses to move one.

Once *Selection folders* moved copies out of the folder and you settled every copy left in it with
**Exclude** or *Not a copy*, those copies are not locked any more and are treated like any other
copy. When in doubt, the folder stays locked. These photos keep it locked, each with its own way out:

- **A photo your last scan does not list although a scan can,** such as one added since: scan the
  folder again in *Selection folders* and settle the photo there.
- **A hidden photo** (its name, or the name of a folder above it, starts with a dot) **or a photo in
  a subfolder you may not open.** Every scan leaves these out, so scanning again changes nothing
  while the photo stays hidden or closed to you. Move the photo out of the folder or delete it; in a
  subfolder you may not open, someone with access has to do that. Or make the photo visible, or get
  access to the subfolder, then scan the folder again and settle the photo.
- **A copy without an original you can open,** also an excluded one: move it out of the folder, for
  example into its trip folder. If its original is only hidden or closed to you, you can also make
  the original visible or get access to it, then scan again and settle the copy.

Without the *Selection folders* page in your installation the lock stays, and the pair reads
"Selection folder: keep or remove it in Files."

If you had **Preferred folders** in the settings before, they became rules: each folder still wins
over every other folder, the first over the later ones. To set one aside for a pair, pick a rule or
**Decide per group** on that pair.

## Clean up a group

An open group lists its copies one below the other on every screen, with no sideways scrolling: the
full path of the copy, its verdict (**Keep**, **Remove**, **Locked: selection folder** or
**Kept: …**, with an icon and a word), why it is the suggested one, and its size, pixels, rating,
flag and tags. A long path is shortened in the middle.

Open a group, choose which copies to keep (the suggested one is kept at first) and press **Move 2
copies to trash…**. The dialog lists the copies, files and space, then the same per folder: "From
Photos/Handy-Backup 2020/DCIM/Camera: 398 copies, 412 files" with its space, and the folder the
kept copies stay in. It says what the kept copy takes over from the others: the pick or reject they
agree on, *Keep RAW*, the highest rating, a colour label and every tag. honeycomb reads these from the
photos' sidecars, or from inside a JPEG without one, at that moment, also in folders you never opened
in the cull; with many groups that takes a little while, and the button waits for it. If the ratings
of a group cannot be read, the dialog says so, and the group keeps its copies. **Cancel** has focus;
only **Move 2 copies to trash** goes on.

### Copies that always stay

Some copies are not for this cleanup. honeycomb never offers them for removal and says why where the
verdict stands:

- **Version, kept.** digiKam saved this photo as an edited version of another one. It is an edit you
  made on purpose, so it stays, without a button. If honeycomb would have kept only the version, it
  keeps the original instead, or asks you which copy to keep.
- **Kept: its edit history could not be read.** honeycomb could not tell whether the photo is such a
  version, for example because the file is damaged.
- **Kept: you may not delete it.** You have no right to delete one of its files, as in a folder
  that is read-only on the server. (Folders others shared with you are never searched for duplicates.)
- **Kept: the trash bin would not keep it.** Nextcloud's trash bin is off, or the storage the copy lies
  on has none, so deleting would be for good.
- **Kept: too large for the trash bin.** One of its files is larger than your trash bin or your free
  space allows.

The other copies of the group can still go. You can still choose such a copy as the one to keep,
except for a digiKam version and a photo whose edit history could not be read. The server checks
all of this again right before it moves a file.

## Clean up many groups at once

Each row has a tick. **Select all suggested** ticks every group of the tab you are looking at that
honeycomb is sure about: a group that **Needs a decision** or says **Check this one** has a
disabled tick and never joins a batch, and neither does a group in which no copy is left to
remove, because you keep them all or the others always stay.
A group where you picked another copy to keep in its detail is cleaned as you set it.

While groups are ticked a bar reads, for example, "Keep suggested in 24 groups" and "31 copies (45
files) to the Nextcloud trash bin · saves 612 MB". **Review and move to trash…** opens the same
confirmation as for one group, with the number of groups added; **Cancel** has focus and changes
nothing. After you confirm, the groups are cleaned one after the other as the background job below,
and the ticks are cleared.

## The cleanup job

The cleanup runs in the background (**Cleaning up duplicates** under **Background jobs**). For each
group honeycomb first writes the merged rating, colour label and tags into the kept photo's XMP
sidecar (it creates one if needed) and saves its flag, then moves the other copies, their RAWs and
sidecars included, to the Nextcloud trash bin. Before it does, the server checks that the kept copy
has not changed since the scan and, for exact copies, that every RAW that goes is also in the kept
copy; a group that fails the check, or whose ratings and tags cannot be read, is skipped and stays in
the list.
The kept photo itself is never moved, renamed or rewritten, and the last copy is never removed.

The card shows "Moving to trash: 3 of 24 groups" with a bar and **Stop**, which ends the job after
the group in hand, never inside one. At the end the card reads, for example, "Cleaned 38 groups, 41
copies, 612 MB; 2 groups skipped: changed since the scan" and lists the skipped groups. **Restore
all** puts every moved copy back where it was (restored photos come back marked rejected); the
merged metadata of the kept photo stays. **Try again** retries the groups that failed. You can also
restore files from Nextcloud's own trash bin.

### Recent cleanups: Restore after a reload

honeycomb notes on the server what each cleanup moved. Under the folder pairs, **Recent cleanups**
lists your cleanups of the last 30 days, newest first, for example "41 copies from
Photos/Handy-Backup 2020/DCIM/Camera · 612 MB · Dec 19, 2026, 1:00 AM". **Restore** brings back
every copy of that cleanup still in the trash bin, also after a reload, on another device or days
later; the row then reads **Restored**. If some copies could not come back, the line says how many:
"Restored 38 of 41 copies. 2 are no longer in the trash bin. 1 could not be restored…". A copy whose
place is taken stays in the trash bin, and **Restore** tries it again. Nextcloud empties its trash
bin after 30 days by default, so a cleanup older than that is no longer listed.

### Remove an empty folder

When a cleanup left a source folder with nothing in it, hidden files included, the card offers
**Remove empty folder Camera…**. It asks first ("Move the empty folder … to the trash bin?", with
**Cancel** in focus) and moves only that folder to the trash bin. A folder is never removed
automatically, and one that received a file in the meantime stays. A folder that still holds something
you cannot see, such as files a Team folder's permissions hide from you, is not empty and stays too.

**digiKam:** let digiKam rescan the folders afterwards. It sees the removed copies as gone and reads
the merged tags and rating from the kept photo's sidecar. A copy restored from the trash bin
reappears on its next scan.

If your admin switched on *protect originals*, the page still scans and lists, and says "Removing
is switched off by your admin" in place of the buttons and ticks.
