# Duplicates

The **Duplicates** page finds copies of the same photo in your library roots. In this version it
only lists them: it removes, moves and writes nothing.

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
