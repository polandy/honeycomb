# Choosing folders

honeycomb culls a *folder set*: one or more folders you tick in the folder picker. It opens from
*Folder* in the navigation and by the folder set's name in the grid's toolbar; the start
screen is *Folders* ([culling a shoot](culling.md)).

## When the library does not load

The *Folders* screen shows dashes instead of numbers while the folders load or when they could
not be loaded, and "Counting…" while honeycomb is still summarising folders, so a total never
changes under your eye. After a failure, **Try again** reads the folders again, and the cull
button of a folder stays disabled until they are read.

## Videos

A folder's videos are listed beside its photos and counted as photos: on *Folders*, in the picked
and rejected counts and in the confirm of **Delete folder…**. A video is always a picture of its
own, also beside a photo of the same name. A folder that holds only videos shows on *Folders* too.

## A large library

The *Folders* screen shows the first 40 folders of a filter, a sort or a level at once and adds
40 more each time you scroll near the end, so switching between *All* and *Suggested* stays quick
on a library of thousands of folders. Every folder is reached by scrolling, and the counts on the
filters and headings always count every folder.

Next to *All*, *Suggested* and *New photos*, the chip **RAWs to decide** shows while a done folder
still holds RAWs you could remove; see
[Cleaning up the library](cleaning-up-the-library.md#raws-to-decide). A folder you finish culling and
mark done from the *Cull finished* card asks about its RAWs first, so it only shows there if you
chose *Decide later*.

On a phone the header (*Up*, the breadcrumb, the name and *Cull this folder*) slides out of view while
you scroll the list down and comes back as soon as you scroll up or reach the top, so the folders get
the room. It stays on a desktop and above a list that fits the screen.

A folder you open shows from its top, whatever the list above was scrolled to; going back up brings
that list back where you left it.

## Browsing your library

*Browse* and *Cull* in the navigation, below *Folders*, are the two views. With a folder open
either switches it in place, keeping the folder, the photo and your place in the grid; `V` does the
same, and so does *Switch to … view* in the loupe's ⋯ menu. The word and icon at the top of the
toolbar and the loupe say which view you are in. Elsewhere *Browse* opens the folder and photo you
last browsed, on any device (the first folder of your library the first time), and *Cull* your
newest cull from **Recent** where you left it. Looking at a folder in *Browse* does not add it to
**Recent**; that starts once you decide in *Cull* or open a photo there. A folder's ⋯ menu on
*Folders* has **Browse** for that folder. From 1000 px wide a folder tree of your library
stands beside the grid, in the *Browse* and the *Cull* view alike. Choosing a folder in it opens
that folder and keeps the view; **Include subfolders** adds the photos below it, and **Folder
tree** in the toolbar hides and shows the tree. With the keyboard, ↑ ↓ move, → ← open and close,
and Enter shows the folder.

### A folder's ⋯ menu

The ⋯ menu of a folder on *Folders* groups its actions: **Cull** (*Cull with subfolders*, *Mark
done*), **Look** (*Browse*, *Open in Files*), **Organise** (*Move folder…*, *Check as selection
folder…*), and below a line *Delete n rejected…* and **Delete folder…**. An action that does not
apply stays in the menu, greyed, with the reason below it.

**Delete folder…** moves the whole folder to the Nextcloud trash bin: its photos, sidecars, other
files and subfolders. The confirm names what is in it, how many photos you picked, and the shares
that end; a shared folder needs a tick first. The toast offers **Restore** and **Open trash bin**.
honeycomb never deletes a folder for good: a library root, a folder shared with you, a folder you
may not delete and one the trash bin would not keep stay where they are, and the toast says why.
While your admin protects the originals the entry is not shown.

**Selection folders** in the navigation finds the folders of copies you made for others and
matches them to their originals; see [Selection folders](selection-folders.md).

The address in the browser names the folder, the view and the photo open in the loupe, or the search
whose results show, so you can reload or bookmark it. The browser's Back and Forward step through the
folders you opened and the searches you ran: from a folder opened out of the results, Back returns to
the results where you left them. A reloaded search runs again.

In **Cull**, at the end of a folder, the loupe's last card and the grid's last row offer **Mark done
and open next ›** (`Alt+Shift+↓`), **Mark done** and **Next folder: … ›**. *Mark done and open next*
marks the folder done and opens the next one; if the write fails the folder stays open. After the
last folder only **Mark done** is offered. A done folder shows its done line and **Reopen** there
instead; undo is in the toast. **Browse** offers none of these and the key does nothing, so looking
at photos never marks a folder done; it keeps **Next folder: … ›**. With **Include subfolders** on,
*Mark done* there marks the open folder and every subfolder below it done at once, and the done line
reads "All 3 folders done". Marking a folder done counts its unflagged photos as decided, in the
progress too; they stay unflagged, and *Reopen* makes them undecided again. **Previous folder: … ‹**
(`Alt+↑`) stands just before *Next folder*, except at the first folder.

The next folder at an end, in *Mark done and open next*, *Open next folder* in the done band and
`Alt+Shift+↓`, is the next one in the tree that is not done yet; done folders are skipped. When
only done folders follow, the card and the row say "No open folder is left." `Alt+↓` outside the end
still steps to the next folder of the tree, done or not.

Narrower than 1000 px, the toolbar shows a folder button with the open folder's name in place of
its path. It opens the tree as a drawer from the left, or on a phone as a sheet from the bottom.
Choosing a folder closes it and opens that folder; Esc, a tap beside it or the hide button closes
it without a change. On a phone *Mark done* and *Reopen* are in the toolbar's ⋯
menu.

## The folder tree

The picker shows your Nextcloud folders as a tree, starting with the folders in your home
folder, shared folders included. A folder with subfolders has an arrow before it:

- **Expand or collapse:** tap or click the arrow. The subfolders are loaded the first time you
  expand a folder; if they cannot be loaded, expand it again to retry.
- **Tick:** tap or click the folder itself. Tick several folders to cull them together; the
  picker shows how many photos they hold before you open them.
- **Ticked below:** a folder with ticked folders somewhere inside it shows "*n* inside" after its
  name, also while it is collapsed, so you can find your ticks. The move dialog's folder tree marks
  the folders above the chosen one the same way.
- **Pictures:** the number at the end of a folder's row counts its pictures. A RAW and a JPEG of
  one shot count as one picture, by the file types in your settings, so it matches the grid once
  you tick the folder. While a folder is collapsed it counts the pictures in it and in all its
  subfolders; once you expand it, it counts only those directly in it, and each subfolder shows
  its own (as in digiKam). Folders without pictures show no number. The count of a collapsed
  folder comes from Nextcloud's file index, so files Nextcloud has not scanned yet are missing
  from it. Where the number may be incomplete, because files are not scanned yet or the folder is
  a team folder with advanced permissions, it starts with "~" (for example "~123").
- **Orphaned sidecars:** a folder with sidecar files (.xmp) that have no picture shows a small
  note such as "3 orphaned sidecars" before its number, counted the same way as the pictures.
- **Include subfolders:** the switch above the tree adds every subfolder of a ticked folder, at
  any depth. Hidden folders (starting with a dot) are always skipped and cannot be ticked. With
  the switch on, ticking a subfolder of a ticked folder changes nothing: **Recent** keeps one
  entry and one position for both. While it is on, the folders below a ticked one show a dashed
  tick and "included".
- **Continue:** at the start level of the Folders screen, a card names the folder set you culled
  last that still has undecided photos, shows how many photos are decided, and **Continue** opens
  it at its first undecided photo. It is hidden once everything in that set is decided. Its count
  is the one *Recent*, the folder picker and the toolbar show: the toolbar's count from the last
  time you culled that set, read again when you come back to the tab. While the toolbar cannot
  count, because the folders could not be read, the stored count stays as it was, and
  a folder set without one is added to *Recent* only once the folders can be read.
- **Exclude a subfolder:** with **Include subfolders** on, tap an included folder to leave it
  out, with everything inside it. It shows a minus, its name struck through and "excluded"; the
  folders above it show "*n* excluded", and the photo count below the tree drops its photos. Tap
  it again to include it again. A folder you tick inside an excluded one is back in. The photo
  file counts beside the folders do not change. With the switch off, nothing is excluded.

- **More than 20,000 photos:** the grid shows at most 20,000 photos, the earliest by capture
  time. The picker warns before you confirm, and the grid shows "Showing the first 20,000 of
  *n* photos by capture time – pick fewer folders to see the rest". The server does the cut, so
  the count in the notice is the whole set's. The progress counts the shown photos only, its
  tooltip says "shown", and the card at the end offers no **Mark folder done** for a cut set. Open
  fewer folders to cull the rest.

<!-- ## Screenshots: the notice and the progress tooltip for a set over 20,000 photos (to add). -->
- **Too large:** a folder set of more than 120,000 files cannot be listed. The page then says
  "Could not open … it is too large, pick fewer folders", with **Try again** and **Choose a
  folder…**. The same page shows any other failed listing, instead of "No folder chosen".

While a folder set opens, the page names the step, for example "Listing photos: 1 of 3
folders…", with a bar of the folders listed so far and **Stop** beside it. **Stop** goes to the
folders screen and opens nothing; so does choosing *Folders* in the navigation or opening another
folder set. The cull you had open before stays as it was, and no error is shown. The photos'
sidecars are read after the grid shows; a photo whose sidecars are not read yet shows as loading.

When you reopen the picker from a cull, the folders above the ticked ones start expanded, so you
see what you culled.

## A new folder for a move

The move dialog's *Destination* step has a **New folder** button above the folder tree. It creates
a subfolder in the chosen folder, or in your home folder when none is chosen:

1. Tap **New folder**, type a name and press Enter (or tap **Create**). Escape or **Cancel**
   closes the field without creating anything.
2. The folder is created in Nextcloud and chosen as the target at once, so *The photos will land
   in* and the new names follow.

A name may not be empty, contain `/ \ : * ? " < > |`, start with a dot or a space, or end with a
space, and a folder with that name must not exist there yet; the field says which of these is
wrong. If you may not create folders there, or the parent folder is gone, you get a message too.

## Only Immich

If you cull only in Immich, open the picker from **Folder** in the navigation and tap **I
only use Immich** at its bottom. honeycomb opens your Immich photos and, on later starts, opens them
straight away instead of *Folders*. The button shows only while no cull is open and an Immich
connection is set up; it stays disabled, with the reason below the tree, until the connection that
would open works. If Immich stops working, honeycomb starts on *Folders* again and keeps your choice
for when it works again. Opening a folder set ends the choice.

## Keyboard

The tree is one stop in the tab order.

| Key | Does |
|---|---|
| Up, Down | Move to the folder above or below |
| Home, End | Move to the first or last folder shown |
| Right | Expand the folder, or move to its first subfolder when it is expanded |
| Left | Collapse the folder, or move to the folder above it when it is collapsed |
| Enter, Space | Tick or untick the folder; with **Include subfolders**, exclude or include again an included one |
