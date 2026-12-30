# Culling Immich uploads

honeycomb can cull the photos and videos your phone uploads to Immich, once your Nextcloud admin
has connected it ([connecting Immich](admin/immich.md)). Choose **Immich** in the navigation; with
more than one connection, switch between them there. The grid shows the
connection's uploads newest first and loads more as you scroll. The Nextcloud source shows
nothing of Immich, not even under **Recent**; the Immich source shows nothing of Nextcloud.
Open a connection again to continue where you left off.

## A pass over your uploads

1. Choose **Immich**, then a time filter, usually the current month. Narrow it by device or kind.
2. Open a photo in the loupe and decide as for folders: stars, colour labels, Pick and Reject, by
   buttons, gestures or [keys](keyboard-shortcuts.md), with undo and redo.
3. Page on. The grid keeps loading as you scroll, and the loupe goes on past what the grid has
   loaded.
4. Filter by **Flag** to review your Rejects once more before you stop.

Every decision is kept in honeycomb's database, per connection and upload.
honeycomb changes nothing in Immich yet: no rating, favourite, archive or trash bin, and nothing
is deleted.
When you delete a photo for good in Immich, honeycomb forgets its decision once the daily check has
found it missing for a week. A photo in Immich's trash bin or archive keeps its decision.
When your admin removes or changes a connection, its decisions are kept for 30 days, so the admin
can move them to the new connection ([changing a connection](admin/immich.md#changing-a-connection)).

The grid shows what the connected Immich account's timeline holds. If it lists photos that are not
yours, the account has partner sharing turned on; ask your Nextcloud admin for an account without
it ([connecting Immich](admin/immich.md#use-an-account-without-partner-sharing)).

## The toolbar

One row above the grid holds the flag chips, the count of photos, then three buttons: **Filter**
(the funnel; its number is how many filters differ from their default), **Select** and **Write to
Immich** (its number is how many changes are waiting; it is greyed out when none is). Below
900 pixels of width (the toolbar's, not the window's) the count is shorter and **Write to Immich**
shows only its icon and number; on a phone the buttons take the first row.

While an admin [protects the originals](admin/apps-and-commands.md#protect-the-originals),
**Write to Immich** sends only favourites, ratings and the archive: rejected photos stay in Immich
and never go to its trash, and the dialog says so.

## Filters

**Filter** opens the filter panel above the grid; it slides open and closed without moving the
toolbar or the photo at the top of the grid. On a screen narrower than 900 px it is a sheet from
the bottom instead: it starts closed, and **Done**, `Esc`, a swipe down on its handle or
scrolling the photos closes it. There a row over the grid names the chosen time, the other
filters and the count; tap it to open the sheet. It slides away while you scroll down.

Each chip shows how many uploads it would show under the other filters; the numbers come from the
server, so they cover the whole library, not only what the grid has loaded. The groups are Time,
Rating, Kind and Device.

- **Time:** a row of years, *Last 7 days*, each year with uploads (newest first) and *All phone
  uploads*, and under it the months of the chosen year, *All of 2014* and *Jan* to *Dec*. A
  month without uploads is greyed out. To jump far back, tap the year, then the month: three
  taps from anywhere. One time at a time; the current month is the default.
- **Device:** the camera models that took the uploads, and *No camera data* for uploads without
  one. Tick any number; none ticked shows every device. A device appears once it has uploads under
  the other filters and then stays, with 0 when none pass.
- **Kind:** *Photos*, *Motion photos*, *Videos*, *Screenshots* and *Messenger images*. Tick any
  number; none ticked shows every kind. honeycomb tells screenshots and messenger images by the file
  name and the missing camera data; the info panel (**I** in the loupe) names the rule that matched.
  It is a hint and is never written to Immich. Right after a connection is set up both kinds say *Not
  available yet*: honeycomb first reads the library in the background, and until then they count as
  photos. A new upload joins its kind within an hour, unless your administrator chose a longer
  interval.
  On a wide screen *Device* and *Kind* are one line each; scroll it sideways for more.
- **Flag:** *Picked*, *Unflagged* and *Rejected* in the toolbar, as for folders.

Chips in one group add up, the groups narrow each other: *Videos* with two devices shows the
videos of either device. When nothing passes the filters, the grid says so.

**Clear filters** puts every filter back to its default; it is greyed out while they are.

A tile's pills, top left, say what the upload is: *LIVE* for a motion photo, ▶ with the length for a
video, and the number of photos in a stack. The grid loads more uploads as you scroll; when a page
fails to load, the grid names why (*Immich unreachable*, for example), keeps the uploads above and
offers **Try again**.

## Deciding and selecting

The grid takes the folder grid's [keys](keyboard-shortcuts.md): the arrow keys move the focus,
`P`, `X`, `U`, `0`–`5` and `6`–`9` decide the focused upload with an *Undo* in the notice, `E` opens
the loupe, and `Ctrl+Z` undoes. A rejected upload leaves the grid at once while the flag filter
hides rejects. `Tab`, `\` and `Ctrl+L` do nothing here: the Immich toolbar and filter
bar always stay shown.

The loupe's info panel says whether the photo is written to Immich: *Not written to Immich yet*,
*Written to Immich* or *Nothing to write*. It follows the decisions you make in the loupe.

The loupe's title row says after the photo's name where the photo comes from: *Immich › Albums › album
name* in an album, *Immich › 2014 › July 2014* for a month of the time filter. Tap *Immich* to go
back to the library (from an album) or its whole time, a year to show that year, the last part to
go back to the grid. Where the row is short, **…** opens the whole path; on a phone, and
in a row beside the info panel without room for the path or **…**, tap the photo's name.

**Select**, a long-press or `Ctrl+A` starts selection mode; the action bar at the bottom then
decides every selected upload in one step that one `Ctrl+Z` undoes. It has no *Keep RAW* and no
tags, since Immich keeps neither. *Select all (loaded)* and `Ctrl+A` take the uploads the grid has
loaded so far, not the whole library. A filter change, `Esc` or **Done** ends selection mode.

## Moving photos to Nextcloud

**Move to Nextcloud…** in the action bar copies the selected photos into a folder of your
Nextcloud, renamed, and checks each copy. Nothing in Immich changes until you confirm the
removal separately (step 4).

1. **Destination:** the target folder (`/Photos` unless you chose another before), the event
   (an open album fills it in) and the pattern. *By month and event* gives
   `2026/07_July/Zoo/20260731-101500_Zoo_0123.jpg`; *Keep the event in one folder* keeps a trip
   across a month boundary in the folder of its first photo. Rejected photos are left out unless
   you switch them in; a live photo takes its video along; a RAW and a JPEG of the same shot move
   as one pair.
2. **New names:** every new name by folder. A photo whose identical file is already there is not
   copied again. Another file with the same name gets a suffix (`-2`), or you choose **Skip**;
   nothing is ever replaced. A photo you moved before says *Copied before* and where that copy is
   now, also if you moved or renamed it since; it is not copied again unless you choose **Copy
   again**, and it counts as verified in step 4. A flag, rating or label you gave it in Immich
   after that copy is not added to the copy: choose **Copy again** for that.
3. **Copy:** the copy runs in the job strip while you go on culling. Each file is written hidden,
   checked against Immich's size and checksum and only then gets its name; a pair is copied whole
   or not at all. A new sidecar carries your flag, rating and colour label; that of a JPEG alone
   also takes over the tags, title and other values the JPEG holds, and any stars, flag or colour
   label you did not set yourself. A photo whose sidecar could not be written stays in Immich, and
   **Try again** writes it. **Stop** ends after the photos in progress; after a reload the copy
   waits with **Resume**. It ends with every photo verified, with some failed (each says why, **Try
   again**) or stopped (**Copy the rest**).
4. **Remove from Immich:** once the copy ends, the panel offers **Remove 8 from Immich…** for the
   photos whose copy is verified (those already in Nextcloud count too), next to **Keep in
   Immich**. A red confirmation, with *Cancel* focused, says that they go to Immich's trash,
   restorable there for 30 days, that pairs and live photos leave whole, that a live photo
   copied without its motion part stays in Immich, and names each shared album they
   disappear from for its other members. Right before each photo leaves, honeycomb
   checks its copy in Nextcloud again: a copy edited or deleted since stays in Immich with the
   reason. A live photo whose motion video has no verified copy stays too, however long ago it
   was copied; to remove it, copy it again with *Include the motion part of live photos* on (not
   with **Skip**, which changes nothing). A skipped or failed photo is never removed. The
   removal runs in the same strip; after a reload it waits with **Resume**. At its end, **Restore
   in Immich** takes the removed photos back out of Immich's trash; the copies in Nextcloud stay.

**Keep in Immich** ends as a copy. The photos then carry an *In Nextcloud* pill in the Immich
grid; select them any time and choose **Remove N from Immich…** in the action bar for the same
confirmation and check. While your admin protects the originals, no removal is offered.

The Immich API key needs the `asset.download` scope for the copy and `asset.delete` for the
removal and the restore ([API key scopes](admin/immich.md#api-key-scopes)).

## Albums

Below a connection, the source list shows **Library**, all your phone uploads, and then your Immich
albums, the most recently changed first; more load as you scroll. Each album row shows how many
photos it holds, how many are still undecided and the day of its newest photo, *Complete* once
every photo is decided, and *Shared* for an album shared with you or by you. Select an album to cull
just its photos: it opens on all of them, whatever month you chose in the library, and keeps its
own filters. Your decisions are the same everywhere, so a photo in two albums is decided once. If an
album is deleted in Immich while you cull it, honeycomb says so and **Back to the source list**
takes you to the library.

When you have been through an album, open it and press **Mark done**. Its row then reads *Marked done*,
its undecided photos count as decided, and the line above the list counts your done albums.
Photos added later show as *3 new* on its row. **Reopen** takes the status back, and the message after
either offers **Undo**. The status is yours alone and nothing is written to Immich.

The **Folders** view of the Nextcloud source shows only your Nextcloud folders, nothing of Immich:
albums are listed and opened in the Immich source. A connection that cannot be reached shows its
state with **Retry** in the source list, and an album whose photos could not be counted shows
**Retry** on its row.

## Kept per connection

honeycomb keeps each connection's filters for you on the server, so they are back the next time you
open that connection, on any device. A year or month you chose stays chosen until it is more than
thirty years back; the current month follows the calendar, so on the first of a month you see the
new one.
