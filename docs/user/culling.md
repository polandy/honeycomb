# Culling a shoot

One pass through a shoot, from choosing the folders to deleting the rejects. Every step also has
keys: [keyboard shortcuts](keyboard-shortcuts.md).

## 1. Before the first cull

No setting needs turning on before the first rating. You can rate a photo when you may change the
folder of every file it has (Nextcloud's *Edit* right, which brings *Create*); in a folder you may
only read it shows a lock and you can look, compare and filter, but not rate. For a photo in a
Nextcloud folder, what lands where: your stars, colour labels and tags go into the photo's XMP
sidecar; a Pick, Reject or *Keep RAW* is kept in honeycomb's database, one per photo for everyone
who reaches it, and by default written into the sidecar too. What that changes in your files:
[sidecars](sidecars.md).

## 2. Choose the folders

Open **honeycomb** in Nextcloud's navigation. The first time, *Where is your library?* asks for
the folders that hold your photos; add them as roots and press *Show folders*. Later, *Folders*
lists the folders below your roots worth culling, and *Cull* opens one; *Back to folders* returns
to the list. At the top, *Continue* names the folder you culled last with how many of its photos
are decided and opens it at the first undecided photo. To cull any other folders, the
navigation's *Folder* opens the folder picker: tick one or more folders,
with or without their subfolders ([choosing folders](choosing-folders.md)).
The folder set's name in the toolbar opens it again (*Change folders*), the house icon *Home*
shows *Folders*, and **Recent** in the navigation lists your last folder sets with how many photos
are decided, the same count as the folder picker, *Continue* and the toolbar, read again when you
come back to the tab. It never lists Immich; in the Immich source you resume a connection where you
left off ([Immich](immich.md)).

The navigation is on every honeycomb page. The button at its top left opens and closes it, and
honeycomb remembers your choice in this browser; on a phone it slides in over the page.

## 3. Look through the grid

The grid shows every photo of the folder set as a thumbnail; a RAW and a JPEG with the same name
are one photo. The toolbar shows the progress (*x of y decided*) and the flag chips **Picked**,
**Unflagged** and **Rejected**; by default rejected photos are hidden. A photo you reject stays
in place, dimmed, until you open another folder set or reload, and the first Reject says once
that rejected photos are hidden. **Filters** opens the filter bar for rating, colour label,
pairing, *Keep RAW*, *Edited*, tags and folder. The ⋯ menu sets the
thumbnail size and the sort order (*File name* or *Capture time*). For a single folder of your
library the toolbar also offers **Mark done**
([Cleaning up the library](cleaning-up-the-library.md#mark-done-and-reopen)).

When you decide the last photo of such a folder and it holds RAWs you could remove, the *Cull
finished* card asks what to do with them before it marks the folder done: **Remove RAWs**, **Keep
all RAWs** or **Decide later**, none preselected, and the button waits for your choice. It shows how
many RAWs go and how much space they take, and what stays: photos marked *Keep RAW* and RAW-only
photos never lose their RAW. **Review photos…** opens the list of the RAWs that would go and comes
back to the card. With protected originals the card only says that the RAWs stay.

An empty grid says why and offers a way out: *Change folders* when the folders hold no photos,
with a pointer to the *File types* setting, *Clear filters* when a filter hides every photo, and
*Show all* when only the flag filter does.

Over search results the flag chips and **Filters** narrow the photos found, not the folder behind
them; *Shake risk* is not offered there, as the search does not read the camera data. The toolbar
says how many of the found photos show, the loupe pages only through those, and *Show all found
photos* clears the filters when none passes. Closing the search drops them.

A tile shows its stars, colour label and flag once you decided it, and a **file kind chip** at
the top left with a *RAW* and a *JPG* slot: a dark *RAW* slot and a white *JPG* slot for the files
present, a grey struck-out slot for a missing one (*RAW only*, *JPG only*), and a honey *RAW ✓*
slot for a pair marked *Keep RAW*. A HEIC photo reads *HEIC*. A grid without any RAW shows no chip;
the loupe shows the chip beside the photo's name, and its filmstrip two small squares.

A photo you edited shows its edited look in the grid, in the loupe's filmstrip and in every other
small picture (series, similar photos, Duplicates, the delete reviews, the compare view), with a
small round **Edited** mark (sliders) in a corner. Folder covers show the edit without the mark, but
not one kept in a sidecar in another folder, such as a RAW subfolder. Outside the folder you culled
a photo shows as edited only once honeycomb has listed its folder. **Filters → Edited** lists only
those photos. A browser that cannot draw edits shows the original
with the mark. Nextcloud Files and Photos always show the original.

A honey **bracket** above the tiles marks every series ([similarity](similarity.md)), like the
frame in the loupe's filmstrip: it spans the gaps between the tiles, continues onto the next row
and has a cap at the series' first and last photo. A series you have finished (every photo flagged,
or *Series done*) keeps a faded bracket; a dashed one may still change while the photos are
compared. The first tile under a bracket shows a badge, *⧉ 5* for a series of five, or *⧉ 2 of 5*
when another sort order or a filter splits it and only two of its photos stand together. A tap on
the badge opens the series compare on that series; in selection mode it selects the whole series,
and a second tap deselects it. `Alt+←` and `Alt+→` move the focus to the previous or next series.

**⋯ → Show file names** (or `Shift+J`) puts each photo's name above its tile; the setting is kept
for your account. With a mouse, rest the pointer on a tile for a moment to see its full name, the
capture time, the camera and the rating; moving away, clicking, scrolling or `Esc` hides it. On a
touch screen, tap the ⓘ button at the end of the name bar instead; tap it again, tap beside it,
scroll or press `Esc` to close it. A long-press on the tile still selects it.

To decide many photos at once, press **Select** (or long-press a tile), select photos and use the
action bar: flag, rating, colour label, *Keep RAW*, **Tags**, **Series…**, **Download**, **Move…**,
**Copy…** and **Delete**. The bar is one row; on a narrow screen the buttons lose their text, then
the stars fold into one rating button, and the rarer actions move into **More**. The selection row
above the grid shows the count (its menu has **Select all (filtered)** and **None**), **Filters**
and **Done**, which leaves the selection.

**Download** saves the selected photos to your device: one file arrives as itself, unchanged,
several as one ZIP named after their count and the date, such as
`honeycomb-12-photos-2026-12-09.zip`. Only the photo files go along, never their XMP sidecars.
In the loupe the ⋯ menu has *Download this photo*; `D` downloads. While
honeycomb counts the files the button says *Preparing the download…*; once your browser receives
the download, a message says what started, for example *Downloading 12 photos · 240 MB*, and your
browser shows the progress. This works the same on an iPad, where Safari may first ask whether to
download the file. If the browser takes nothing within about a minute, an error says nothing was
downloaded; try again. A file
you may not read, or one from a
[share without download](shared-folders.md#shares-without-download), is left out and counted in that
message. Two files with the same name get a
number in the ZIP (`IMG_0001 (2).JPG`). If a file vanishes while the ZIP is sent, the ZIP ends with
`download-problems.txt`, which names it. Downloading only reads your files, so it stays when an
admin protects the originals; it is not offered on an Immich connection.

## 4. Decide in the loupe

Tap a tile to open the **loupe**: one photo full screen.

- **Page** with a sideways swipe, a tap on the left or right edge, or `←` `→`.
- **Position and flags:** in the *Cull* view, with any flag buttons layout, the title row reads
  your place, such as "37 of 120",
  and how many photos of the folder you rejected and picked, such as "22 rejected · 1 picked".
  The place counts the photos your filters show; the flags count the whole folder. On a phone the
  flags sit under the place.
  Where the title row is full, for example beside the info panel, it gives up parts so the others stay
  whole: words become icons, then *Show in folder*, *Fullscreen*, *Nextcloud navigation*, *Photo info
  overlay* and *Export* move into the **⋮** (*More*) menu, and the place shortens to "37" without the
  flags. In the narrowest rows the copies chip is in *More* only (a failed check keeps its warning
  icon, tap it to ask again), and the info panel tells the file
  type and the edits. In a small landscape window the row runs over the open info panel, which then
  starts below it.
- **Where the photo comes from:** the title row shows the folder's path after the photo's name,
  from the library root, such as "Photos › 2026 › Dolomites", the active filter last ("Filter: Rejected"),
  and then the folder's state, *Open* or *✓ Done*; over search results it starts with
  the search. Tap a folder to open it in *Browse*, the last part to go back to the grid. Where
  the row is short, **…** opens the whole path and the state; on a phone, and in a row beside the
  info panel without room for the path or **…**, tap the photo's name.
- **Zoom** with a pinch, a double-tap or `Z`; drag to pan.
  For a picture that is only a RAW file, 100 % shows the *embedded preview* the camera stored in
  the RAW, not a full development of it, and the title row says so (by an eye icon with that
  name where the row is short). That is enough to judge sharpness
  and focus, which is what honeycomb is for; a picture with a JPEG shows the JPEG.
- **No preview:** Nextcloud renders no preview of a very large image (such as 10,000 × 14,000 px).
  Its tile then shows its name, file type and *No preview*; a first tap tries the preview again,
  the next opens the loupe, which shows the original JPEG, PNG, WebP or GIF in its place.
- **Decide** in the *Cull* view with the bar under the photo: **Reject** rejects the photo and
  goes on, **Next** goes on and leaves it unflagged, and **Undo** takes back your last step and
  shows that photo again; press it again for the step before. **Pick** sits at the end of the
  rating row and is pressed while the photo is picked. Pressing *Reject* on a rejected photo, or
  *Pick* on a picked one, unflags it. The keys are `X`, `→` and `P`, and with a mouse the bar
  shows them. Held sideways on a tablet or phone there is no bar: *Reject* sits above *Next* at
  the right edge and *Pick* above *Undo* at the left, in the lower half of the photo, and turning
  the device keeps the photo and the line. The setting *Mirror the loupe controls* swaps the
  sides for the left hand. A line under the title says what the last step did, such as
  "Rejected IMG_0001";
  if it could not be saved it says "Not saved: IMG_0001" with **Try again**, and the photo keeps
  its flag. *Reject* waits until the photo shows, so you never reject a photo you have not seen.
  On the last photo, *Next* or a flag opens the end card over the photo, its buttons inside it.
  While honeycomb still reads your folders, the card shows at once and fills in the next folder when
  it is known. It says "End of the library." only once every folder is read.
  If the card says "Last change not saved", **Try again** beside it saves that change once more.
  It also says how many series are not done, with **Open the first** to compare them; *Details* shows
  how many series there are and how many are done.
  In *Cull* it shows one bar of the folder's rejected, unflagged and picked photos with "n of m
  photos stay"; at the end of several folders opened together it reads "End of n folders." with
  the bar and *Back to the grid*. In *Browse*, over search results and
  with the setting *Flag buttons* at *Pick, Unflag, Reject*, the loupe
  shows the **Pick**, **Unflag** and **Reject** buttons instead. You can also swipe up (pick) or
  down (reject), or use the keys. Below the photo you set stars, a colour label and *Keep RAW*.
  After a pick or reject the loupe goes on to the next undecided photo; the settings change the
  swipes and turn this off.
  When the last photo leaves the view (deleted or moved), or you step into a folder whose
  view shows no photo, the loupe stays open and says *No photos in this folder*; only *Undo*
  can still act.
- **Edit** (`Shift+E`) opens the photo's settings: Light, Colour, Effects and Detail sliders, and
  **Auto**, which sets the Light and Colour sliders for you. **Done** saves and returns to the
  loupe, which then shows the edited photo; **Cancel** drops the changes. The message after *Done*
  has **Undo**; if a sidecar cannot be written back, a message names it and `Ctrl+Z` tries it again.
  The photo file itself never changes: the settings are written to its sidecar. **Copy
  settings** asks which settings to take along, **Paste settings** applies them to another photo,
  and **Copy to next** carries them to the next photo at once; they are in the ⋯ menu (on a phone in
  that of *Edit*) and beside the photo in *Edit*. In the grid, *Paste settings* in the selection's
  **More** menu applies them to all selected photos; its **Undo** leaves a photo edited since as it
  is, also one you edited in another tab or on another device. *Export* in the same menu saves [copies
  of all selected photos](export.md#several-photos-at-once). With the *Reject* and *Next* buttons,
  *Edit* is in the ⋯ menu. A photo you may not change, a video, a search result and a photo in
  Immich have no *Edit*. The keys inside *Edit* are in [keyboard
  shortcuts](keyboard-shortcuts.md#edit).
- **Export** (`Shift+S`) saves a copy of the photo as a new JPEG, with its edit applied, in one of
  your Nextcloud folders or on your device. The button is beside *Info*, on a phone in the ⋯ menu,
  and in *Edit*, which saves your changes first. The original and its sidecar stay as they are. A
  photo that has no *Edit* has no *Export*. The choices are in [exporting a copy](export.md).
- **Info** (`I`) shows the photo's files, its decision and tags.
- The **filmstrip** shows the photos around the current one; a primary frame marks a series.

- **Rotate** (`,` left, `.` right, or the ⋯ menu) turns the photo a quarter turn; see
  [sidecars](sidecars.md#what-honeycomb-writes). It is not a decision and has no Undo toast.

Every other decision shows a message with **Undo**. `Esc` returns to the grid at the photo you saw last.
When you open the folder set again, on any device, the toolbar offers a
**Resume** button (*Continue where you left off*), on a phone as its ▷ icon alone. It goes
once you open a photo, decide or scroll; the ⋯ menu keeps *Resume at …*.

Reloading the browser page opens the same folder set again, and the loupe at the same photo when it
was open; the page address holds both. When a move or delete fails or skips a photo because the folder
changed, the message offers **Reload folder**, which lists the folder set again.

## 5. Compare series

Photos of a burst form a **series** ([similarity](similarity.md)). **Compare series** in the
toolbar, or `N`, shows one series at a time side by side; in the loupe the chip *⧉ Series 2/5*
opens the series of the shown photo. Beside it a second chip, *3 copies · 6 similar*, tells what the
loupe found for the shown photo after it has stayed on it for a moment: copies of it anywhere in
your library and similar photos in its folder, its sibling folders and its parent folder. It says
*Checking…* meanwhile, a little longer when you page quickly or have honeycomb open in a second tab,
as the server looks up one photo at a time for you, and *Check failed* if the look-up failed; tap it
to try again. A tap on the
chip, `S` or *More › Copies and similar…* opens the group over the photo:

- **Copies** lists every copy as the *Duplicates* page does, with its folder, the folder's kind and
  whether it would be kept or removed; the shown photo is marked *This photo*. *Move n copies to
  trash…* moves the copies marked *Remove* after you confirm (*Cancel* is preselected): first their
  picks, ratings and tags go into the kept copy, then they go to the Nextcloud trash bin. A card
  shows how it went, lists any file that could not be moved and offers *Restore all*; *Recent
  cleanups* on the *Duplicates* page restores it later too. When the shown photo itself was moved,
  the loupe shows the next photo once you go back. A copy in a selection or slideshow folder is
  never moved here; *Open in Selection folders* takes you to it. If your admin switched removing
  off, the group says so instead of the button.
- **Similar** shows the shown photo first, then the similar photos, closest first, each with how
  close it is (*Almost the same*, *Very close*, *Close*), how much earlier or later it was taken, and
  marks such as *Series* or *In a done folder*. A large group shows the 24 closest; *Show 24 more*
  adds more.
- Photos that have no comparison data yet show as "145 photos not compared yet" with *Compare
  them*. It starts the server's comparison run for their folders (it shows among the background
  jobs, and goes on if you close the group); the group updates by itself when it is done. If it
  cannot be started, the group says so and you can try again.
- The chips *This folder*, *Sibling folders* and *Parent folder* choose where similar photos come
  from; the device remembers your choice.
- Each similar photo has *Pick* and *Reject*, also when it lies in another folder; press the
  pressed button again to unflag it. `P`, `X` and `U` flag the card the arrow keys moved to, and
  `Shift+P` or *Pick this, reject the other n* picks it and rejects the other cards shown. Photos in
  a selection or slideshow folder are locked and never flagged here; a done folder stays done.
  Each step can be undone once with *Undo* in its message or `Ctrl+Z`. If the flags cannot be
  saved, the cards go back to what they showed before and a message says so. Leaving the page while
  a step is still being saved asks first, as for every other decision.
- The arrow keys move between the copies and between the cards; *Back to the photo*, `Esc` or `S`
  closes the group. Decide the shown photo itself in the loupe.

- Tap a photo to make it the active one, ⤢ or a double-tap shows it full screen.
- **Pick this, reject the rest** (`Shift+P`) keeps the active photo and rejects the others in one
  step. **Skip** goes to the next series.
- In the loupe, **Reject the rest** beside it rejects the other photos of the shown photo's
  series and leaves the shown one unflagged; photos already picked stay picked. One *Undo* takes
  all of them back.
- honeycomb measures the sharpness of each photo of a series and marks the clearly sharpest one
  *Sharpest*; the mark is a hint only, it picks nothing.
- **⋯ → Reduce series to the sharpest…** in the grid takes that step for every series with a
  *Sharpest* photo at once: review the list, tap a photo to leave its series out, and confirm to
  pick each sharpest photo and reject the rest. Series without a clear sharpest stay for you to
  compare; `Ctrl+Z` takes the whole step back.
- **⋯ → Series done** marks a series as dealt with without deciding every photo: its unflagged
  photos stay unflagged but count as decided, and the series leaves the compare. Choose
  *Series done* again, from the loupe's series chip, to reopen it.
- The same ⋯ menu merges a series with the next or previous one or dissolves it. In the grid,
  **Series…** in the action bar corrects series by hand; select photos of one series and choose
  *Series done* there, or *Reopen series* when it is done.

### Compare two photos

When two photos are close, compare them at pixel level. There are three ways in: **Compare** in
the grid's selection bar (or **Compare 2 photos** in its **⋯** menu) with exactly two photos
selected, **Compare 2 photos** in the series
compare (the first two of the series, the rest queue up), and **⋯ → Compare with …** in the loupe
for another photo of the shown one's series. A is the earlier photo, from the loupe the shown one;
**Swap** (`S`) exchanges them.

One row above the photos holds **Close**, the view buttons, the zoom step, **Linked** and **⋯**
(More). **⋯** names the view and where it came from and holds **Keyboard shortcuts** and the tools
below (Histogram, Clipping, Peaking, Sharper hint, Winner mode, Info, Face, Eyes). **Swap** and
**Undo** sit with the decision buttons under the photos; each photo shows its own zoom.

- **Side by side**, **Blink** and **Wipe** (`V` cycles them): blink shows one photo at a time,
  `Space` switches; wipe shows A left and B right of a handle you drag or move with `←` `→`. On
  a phone or a tall window the photos stack, A on top.
- The zoom button steps **Fit**, **100 %** and **200 %** (`Z` cycles them); the wheel, a pinch,
  `+` and `-` zoom, a click or double tap goes to 100 % at that point. A drag or the arrow keys
  pan; a zoomed photo shows a small navigator you can drag.
- Zoom and pan are **Linked** at the start; **Unlinked** (`L`) moves only one photo, to line up
  shifted frames.
- *Pick*, *Unflag* and *Reject* sit under each photo, 44 px high; `P` `U` `X` decide the framed,
  active one and `Tab` switches it. `Ctrl+Z` takes a decision back.
- **Winner mode** (`W`) walks a series: *Pick* keeps a photo and rejects the other if it is still
  undecided, then the next candidate slides in; `N` brings the next one without deciding.
- **Info** (`I`) lists the EXIF of both and marks the rows that differ; **Histogram** (`H`) and
  **Clipping** (`C`) show the tones and the clipped highlights and shadows.
- **Peaking** (`Shift F`) tints the sharp edges of both photos green, measured on the full-size
  image of the part you see. A RAW without its JPEG whose embedded preview is under 2 MP shows
  *No peaking: preview 0.2 MP* instead. **Sharper hint** names the sharper photo in the part you
  see, *Sharper +12 %* under it, or says they are about as sharp.
- **Face ▸** (`J`) zooms both photos to the next face of their XMP face regions, from a sidecar
  or the JPEG; **Eyes ▸** (`Shift J`) to that face's eyes. The status line says which face and
  whether only one photo has it. Without face regions both buttons are off.
- `?` lists the keys. `Esc` returns to side by side, a second `Esc` closes and returns where you
  came from.

## 6. Delete the rejects

Open **⋯ → Review rejects**, or press `Ctrl+Backspace`. Rescue any photo you rejected by mistake,
check the summary, and the rejected photos go with all their files to the Nextcloud trash bin
([deleting photos](deleting.md)).

To keep only the JPEGs of the photos you do not edit, **⋯ → Remove RAWs…** moves the RAW files
(and their own sidecars) of every pair that is neither rejected nor marked *Keep RAW* to the trash
bin.
With photos selected, **Remove RAWs…** in the selection bar does the same for the selected photos
only; the summary says how many RAWs go and how many photos it skips (marked *Keep RAW*,
rejected, no RAW).
A RAW whose JPEG was deleted or moved away meanwhile stays too, because it is then the only file of
the photo; the delete report lists it as skipped. A page left open over an update of honeycomb
removes no RAW until you reload it.

## 7. Move the keepers

**⋯ → Move picks…** moves every picked photo, **⋯ → Move all…** every photo of the open folders, the
hidden ones too, **Move…** in the action bar or `M` the selection. **Move folder…** in a folder's ⋯
menu on *Folders* opens that folder, without its subfolders, and moves all of it the same way. Files
that are not part of a photo and the folder itself stay where they are. The move dialog guides you in
three steps. **Destination:** choose the target folder in the folder tree; your last target is already
chosen, favourites and recent folders stand above the tree as buttons with keys `1`–`9`, and *New
folder* creates one. Beside it choose the subfolders each photo goes into (*Year / Day and job*,
*Year / Month / Job*, *Job only* or *Directly in this folder*; *Advanced* edits the folder pattern)
and type the job code, the shoot's name, holding the last one you used with your recent ones as
buttons; it is needed only when a pattern uses `{job}`, and *Add {job} to the name* puts it in. *The
photos will land in* shows the path and marks each folder that exists or will be new. **New
names:** choose how files are named (*Date, time, job, number*, *Keep names*, *Job and sequence*) or
*Custom pattern*, where token buttons insert at the cursor. Every photo stands under its target
folder with its old and new name; tap the arrow to see each file's path. *All*, *Conflicts* and *Not
moved* filter the list. Decide what happens when a name is taken: *Add suffix*, *Skip* or *Replace*.
**Confirm:** check the summary and press *Move*; with *Remember these patterns for the next move*
on, the patterns become your setting. *Next* and *Move* tell you what is still missing, such as
*Enter a job code first.*, and `Enter` presses them. While the photos are sent the dialog shows *0
of N* at once and a bar that fills; **Stop** finishes the request in flight and leaves the rest
where it is, and **Run in background** closes the dialog and keeps the move in the job list. The
photos being moved are dimmed in the grid, and actions that would collide with the move are disabled
with the reason. A move that ends with failures lists them with **Retry**, which moves only the
failed files and counts those Nextcloud had moved without an answer as moved. Closing the window
asks first. A big move lists 200 photos at a time, *Show 200 more* lists the next; the counts and
*All conflicts:* cover every photo. Every file of a photo moves together, with its decision, also a
sidecar another program added since you opened the folder. A photo whose files changed since then,
or whose folder cannot be read again, stays and is listed. If another file takes a name while the
move runs, that file stays, and the photo goes back and is listed as failed. A file that was
already in place is never listed as moved back. The message after the
move offers **Undo** when a file left its place,
which moves the whole move back; `Ctrl+Z` does not undo a move. A photo stays
where it is when the move would take it out of its share or storage. *Replace* sends the old file to
the Nextcloud trash bin; when the trash bin would not keep it (its storage has none, or it is larger
than the trash bin allows), a warning names it first: *Replace permanently* deletes it for good and
moves the photo, which *Undo* cannot bring back; *Cancel* leaves the photo where it is. If your
administrator turned permanent deletion off, the warning says so, offers only *Close*, and the photo
stays where it is. If a replace stops half-way, for example because the server restarts, a photo can
stay hidden in the target folder until your admin restores it.

If the page is reloaded or closed while a move runs, the next time you open honeycomb in that tab
it says *A move was interrupted: n moved, m failed, k not started*. **Show report** lists the files
that did not move, by name while they are still in the open folders, else as *file no longer
listed*; **Dismiss** hides the message. Nothing continues the move: reload the folder and move the
rest again. The message is gone after a day.

### Copy the photos to any folder

**Copy…** in the action bar (or `C`) puts the selected photos, else the focused one, into any folder
of your Nextcloud files, also outside your library. The originals stay where they are. The dialog
has two steps. **Destination:** your recent and favourite folders from *Move…* stand above the tree
as buttons with keys `1`–`9`; the tree shows the folders of your *Library* or *All files*, *New
folder* creates one, and the folder you choose says *Library* or *Outside the library*; honeycomb
does not show copies outside the library, so open the folder in *Files*. A folder you may not create
files in says *Read only* and cannot be copied to. **What to copy:** *Whole photos*, *RAW only* or
*JPEG only*, with the number of files and their size, the photos that have no file of your choice,
the photos a [share without download](shared-folders.md#shares-without-download) keeps back,
and, when the folder holds a name already, *Add suffix* (`IMG_0412 (2).JPG`), *Skip* or *Replace*
(the old file goes to the trash bin). Press *Copy N files*. *Whole photos* and *RAW only* take the
sidecars along, with the ratings, labels and tags you have just given. With *Replace*, of two
selected photos with the same name only the first is copied; copy the other with *Add suffix*. A
photo whose RAW and JPEG folders each hold a sidecar of the same name is not copied and is listed as
failed.

Nextcloud does the copying on the server, so you may close or reload the page; a photo is copied
whole or not at all, and never over a file that appears in the folder meanwhile. Nextcloud's
activity lists the copies as made by you. Fewer than 20 files finish while the dialog waits and a
message follows; more show a bar at the foot of the screen with the count (tap it for **Stop** and
**Hide**). A message or the panel at the end offers **Open folder** (in *Files*) and **Undo**, which
moves the copies to the trash bin. If a stopped copy could not clear away a half-copied photo, the
message says so; **Undo** removes its files. Photos that failed are listed with the reason; **Try
again** copies only those. When you open honeycomb again the running or finished copy is still there
until you press **Close**. Only one copy runs at a time. If your administrator protects the
originals, **Copy…** stays, because it leaves them alone.

When an admin has turned moving off
([protect the originals](admin/apps-and-commands.md#protect-the-originals)), honeycomb shows none
of these commands, `M` does nothing, and the settings say *Deleting and moving is turned off by the
administrator.*
