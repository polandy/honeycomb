# Duplicates

The **Duplicates** page finds copies of the same photo in your library roots and moves the copies
you do not keep to the Nextcloud trash bin. Nothing is removed without your confirmation.

## Scan the library

Open **Duplicates** in the navigation and press **Scan library**. The server hashes your photos in
the background, a few hundred at a time, so you can leave the page or close the tab; the job shows
under **Background jobs** and goes on. The card reads "Hashing 12,480 of 48,200 photos" with the
count of each phase. The first run on a library with many RAW-only photos can take hours; later
runs read only what changed. **Stop** takes the job away; **Scan library** goes on where it stopped.

Without a library root in the settings there is nothing to scan.

## The groups

Each row is one group of copies: a thumbnail, **Exact copy** (the same bytes) or **Same image**
(the same picture in another file), the number of copies, how much the other copies would free, and
the copy honeycomb would keep with the reason, for example "Keeps IMG_2041.jpg: has a RAW". A
group the rules cannot decide reads **Needs a decision**; one with a copy that lacks a capture
time reads **Check this one**.

Use the tabs to show one kind, **Sort** by most saved or by tier, and **Needs a decision** to list
only the groups that need you. **Near-duplicates and bursts** is a tab that explains why those are
not copies: *Series* groups them.

## Clean up a group

Open a group, choose which copies to keep (the suggested one is kept at first) and press **Move 2
copies to trash…**. The dialog lists the copies, files and space, and what the kept copy takes over
from the others: the pick or reject they agree on, *Keep RAW*, the highest rating, a colour label
and every tag. **Cancel** has focus; only **Move 2 copies to trash** goes on.

The cleanup runs in the background (**Cleaning up duplicates** under **Background jobs**). For each
group honeycomb first writes the merged rating, colour label and tags into the kept photo's XMP
sidecar (it creates one if needed) and saves its flag, then moves the other copies, their RAWs and
sidecars included, to the Nextcloud trash bin. Before it does, the server checks that the kept copy
has not changed since the scan; a group whose kept copy changed is skipped and stays in the list.
The kept photo itself is never moved, renamed or rewritten, and the last copy is never removed.

At the end the card reads, for example, "Cleaned 38 groups, 41 copies, 612 MB; 2 groups skipped:
changed since the scan" and lists the skipped groups. **Restore all** puts every moved copy back
where it was (restored photos come back marked rejected); the merged metadata of the kept photo
stays. **Try again** retries the groups that failed. You can also restore files from Nextcloud's
own trash bin.

**digiKam:** let digiKam rescan the folders afterwards. It sees the removed copies as gone and reads
the merged tags and rating from the kept photo's sidecar. A copy restored from the trash bin
reappears on its next scan.

If your admin switched on *protect originals*, the page still scans and lists, and says "Removing
is switched off by your admin" in place of the button.
