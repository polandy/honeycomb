# LOUPE-005 – Copies and similar photos: the look-up flow and the group view

- Status: accepted
- Area: loupe
- Origin: owner decision 2026-12-18, `docs/dev/plans/loupe-similar-concept.md` (steps L2, L4, L5
  and L6)
- Depends on: LOUPE-001, LOUPE-002, DECISIONS-001, DUPLICATES-005, DUPLICATES-006, DUPLICATES-009,
  STATS-001

## Purpose

Finds the copies and similar photos of the photo the loupe shows without costing a request per
page turn. The browser asks `GET /api/v1/photos/{fileId}/lookalikes` only for a photo the user
stays on, and keeps what it learned.

## Behaviour

**States.** One look-up follows the shown photo: *idle* (the loupe is closed), *waiting* (the dwell
runs), *checking* (the request is under way), *ready* (with the server's answer) and *failed*. The
module is pure TypeScript; the clock and the request are injected, so a test advances time by hand.

**Dwell.** A photo is looked up only after it has been shown for 400 ms. Showing another photo
before then restarts the wait and sends nothing.

**Paging on.** Showing another photo, or closing the loupe, does not abort the request under way: the
server would compute on, and only the answer tells the page that it ended. An answer that arrives
after that is dropped and never replaces the state of the photo now shown. Paging back to a photo
whose request is still open waits for that one.

**The bound.** At most two requests of a page are open, also over closing and opening the loupe: one
the server computes and a newer one, which makes the server end the older (DUPLICATES-009). While
both are open, the photo now shown is *checking*, and its request is sent as soon as one of them
ends. The newest photo wins; the ones in between are never asked for.

**Turned away.** An answer `busy` (another tab or device looks up, or a newer request took the
place) is no failure: the state stays *checking*, and the page asks again after 1 s if the photo is
still shown. A request without an answer after 2 minutes failed.

**Cache.** An answer is kept for the session by file id and etag. Showing a photo with a cached
answer of the same etag is *ready* at once, with no wait and no request. A changed etag is a new
look-up. A failure is never cached.

**Failure and retry.** A failed request leaves *failed*. Only an explicit retry asks again, at once
without the dwell; paging on starts the next photo's look-up as usual.

**Invalidation.** When photos are trashed, moved or flagged, the cache forgets the entry of each
and every entry whose answer names one of them. If the shown photo is touched, it is looked up
again from the dwell. The answer of a request under way for it, or for a photo paged away from, is
dropped.

## The group view

**Opening.** The chip, `S` and *More › Copies and similar…* open the group of the shown photo on
the full stage, inside the loupe and dark like it, as the series compare opens. Its title is
"Copies and similar · <name>". *Back to the photo*, the close button, `Esc` and `S` close it and
the loupe shows the same photo again. The group reads the look-up of the loupe (above): it asks
nothing on its own, and a group opened before the dwell ended shows *checking* until the answer
comes.

**States.** While the look-up waits or checks, the group shows a progress bar named "Checking for
copies and similar photos" with the text *Checking…*. A failed look-up shows "The check failed."
and *Try again*, which asks again at once. An answer with neither copies nor similar photos says
"No copies or similar photos found." An answer that lacks the group's fields (an older server)
says "The check failed." without *Try again*, as asking again would bring the same answer.

**Notes.** "{n} folders could not be read. The rest is shown." when the answer counts unreadable
folders, and "{n} photos not compared yet." when it counts photos of the scope without a visual
hash, with the button *Compare them* where the answer names folders to queue (`unhashedFolders`,
DUPLICATES-009.14). It queues the server hash run of those folders (SERIES-011.11, 20 folders a
request) and shows *Queuing…* on the disabled button, then "Comparing {n} photos on the server. The
group updates when it is done." in its place. The run shows in the background jobs like any other
(APP-003). While it waits or runs the group asks for the runs every 10 s; when none of the queued
folders waits or runs any more, the group forgets its stored answers and looks the shown photo up
again, so the count drops. A failed request says "Could not start the comparison. Try again." and
keeps the button. Closing the group stops the asking; the run goes on.

**Copies** (heading "Copies (n)", n the other copies, as the chip counts them) are the copy rows of
DUPLICATES-005: the preview, the path of the lead file shortened in the middle by the window's
width budget (its full path in the `title` and in the text a screen reader reads), the folder's
kind in words, the verdict in words (*Keep*, *Remove*, *Locked: selection folder*, *Kept: …*
for a copy that stays, DUPLICATES-006.27, *Decide*), the *Suggested* mark, the *Why* line and the
facts. The shown photo's own row carries *This photo*. The verdicts are the suggested ones;
overriding them is a later step. Moving copies to the trash bin is below.

**Similar** (heading "Similar (n)", n the cards in the chosen scope) are cards in a fluid grid, the
shown photo first as *This photo*, then the similar photos in the server's order, closest first.
Each card shows the preview, the file name, the folder (shortened in the middle like a copy's
path), the closeness in words, *Almost the same* (at most 4 bits), *Very close* (at most 7) or
*Close* (at most 10), the time offset from the shown photo ("+3 s", "−4 min", "+2 h", "other day"
from 24 hours on; nothing without a capture time), and the marks *Series*, *Locked: selection
folder* (or *slideshow folder*) and *In a done folder*. The flags are below.

**Scope chips.** Above the results, three switches, *This folder (1,208)*, *Sibling folders (11 ·
9,412)* and *Parent folder (37)*, with the counts of the answer's scope. All are on by default; each
switches its part's cards off and on at once, without a new request (each similar photo names its
part, DUPLICATES-009). The choice is kept in the browser (per device) and applies to every group
opened afterwards. With every switch off the section says "Switch on a folder above to see similar
photos." The scope chips show while the answer has any similar photo or not; the chip in the
title row keeps counting the whole scope.

**Large groups.** The similar section shows the 24 closest cards, then *Show n more* (at most 24
each time) with the hint "Narrow the scope above to see fewer." Opening the group or switching a
scope chip starts again at 24.

**Keyboard and layout.** The copy rows are one Tab stop and the similar cards another (roving
tabindex): the arrow keys move to the previous or next row or card, `Home` and `End` to the first
and last. No page scrolls sideways at 360, 390 and 1194 px; rows wrap and the cards' grid is fluid;
every button is at least 44 px high under a coarse pointer.

## Flags in the group

**What a card carries.** Every similar card of an unlocked folder has *Pick* and *Reject*, toggle
buttons (`aria-pressed`) with the glossary's flag icons: pressing the pressed one unflags the photo,
as *Pick* does in the loupe (LOUPE-002.23). The card says *Picked* or *Rejected* in words beside the
flag mark of the grid. The line keeps its room while the photo is unflagged, so no button moves
after a flag (design concept §5.5). The shown photo's card has no flag
buttons: the loupe decides it, with its own controls and undo. A card in a locked folder (*Locked:
selection folder* or *slideshow folder*) has none either, so a later *Delete rejected* cannot reach
it. A card in a done folder can be flagged; the folder stays done (FOLDERS-006).

**Reading the flags.** When the group shows an answer, it asks the server for the flag rows of
every member of the similar photos (`POST /flags/lookup`, DECISIONS-001.45; the answer names each
similar photo's photo `members`, DUPLICATES-009). A photo the open cull holds takes the cull's own
state instead. A picture reads as its members' latest row, *unflagged* without one
(DECISIONS-001.28). While the rows are read the flag buttons are disabled; when they cannot be read
the section says "The flags could not be read." and the buttons stay disabled until the group is
opened again.

**Keys.** `P`, `X` and `U` pick, reject and unflag the focused similar card (the one the arrow keys
moved to). `Shift+P` and the button *Pick this, reject the other n* below the cards pick the
focused card and reject the other cards shown, the shown photo's card and locked cards left out;
on the shown photo's card the button reads *Reject the other n* and rejects only. A card that
already has the flag is not counted and not changed. The button stays in its place: it is disabled,
not hidden, while it would change nothing, the focus is on a locked card or the flags are read.
"The other cards shown" are those of the chosen scope and of the pages shown (*Show n more*), never
a photo the user cannot see.

**Saving.** One press is one step: it saves the whole state (`flag`, and `keepRaw` as it was) of
every member of each picture it changes, in one save (DECISIONS-001.23), and counts it as the cull
does (`pictures_rejected` and the others, STATS-001). It writes the flag rows only; with *Write
picks, rejects and Keep RAW to XMP sidecars* on, the next visit of the folder writes them into its
sidecars by the sync (XMP-003.48). A photo the open cull holds shows the new flag in the cull at
once, without a step in the cull's undo history. The step goes through the cull's flag save queue,
also while an earlier one is unanswered, so it counts as *Saving…*, is asked about on leaving and is
sent when the page hides (XMP-008.19, .20, .22, .27).

**Undo.** A step shows a toast that names it ("Rejected IMG_48213.JPG", "Picked IMG_48213.JPG,
rejected 4") with *Undo*; *Undo* and `Ctrl+Z` in the group take back the latest group step once,
saving each picture's state from before the step. It does so also while
the step is still being saved. The cull's own undo history is not touched.

**Failure.** The card, and the photo in the open cull, show the new flag at once. A save that fails
puts every card of the step back and shows the error toast "Could not save the flags. They were put
back."; a picture the server skips (no right to change it) is put back and named in the toast "{n}
photos could not be flagged and were put back.". A failed undo puts the cards back to what they
showed before it, keeps the step to undo and shows the error toast. A card or photo that a later
step changed keeps that flag.

## Copies to the trash bin

**The action.** Below the copy rows stands *Move n copies to trash…*, n the copies whose verdict is
*Remove*; a locked copy or one that stays is never among them. The button keeps its place while the
section shows: it is disabled while nothing would go (no keeper suggested, every row *Decide*),
while a duplicates cleanup runs (from here or from Duplicates) and after a run of this group until
the group is opened again, as its rows still show what was there before. While the admin protects
the originals (`protect_originals`, ADR 0079) the note "Removing is switched off by your admin"
stands in its place.

**The confirmation** is the one of DUPLICATES-006 for this one group: *Move n copies to the trash
bin?*, the copies, files and space, "From {folder}" per source folder, "Kept in {folder}", what the
merge writes into the keeper, and that everything goes to the trash bin. *Cancel* has the focus;
*Cancel* and `Esc` move nothing.

**The run** is the duplicates cleanup of the app shell (DUPLICATES-006): the merge into the keeper
first (its sidecar and the decision store), then `POST /duplicates/trash` with the keeper's etag and
hash checked again on the server, written to the run log. Its card shows in the group under the
button: progress with *Stop*, then the report with every file that did not move and why, *Restore
all*, *Try again* and *Close*; the job list shows it too. The removed copies count once, on the
server, in `duplicates_removed_*` (STATS-001.101). An answer `400 locked` (a copy's folder became a
selection folder since the look-up) ends the run with "A copy lies in a selection folder now, so
nothing was moved." and moves nothing; `403 protected` ends it with the admin's note.

**Afterwards.** The files the run moved leave the open cull when the group closes, so the loupe
shows the next photo when the shown photo itself went; a run still going then takes them out when
it ends. When *Restore all* brought every copy back, nothing leaves. Closing the group also forgets
the look-up of every file of the group (see *Invalidation*), so the next look-up asks again.
*Recent cleanups* on the Duplicates page keeps *Restore* after a reload (DUPLICATES-006.18).

**Locked copies** (*Locked: selection folder* or *slideshow folder*) carry *Open in Selection
folders*: it closes the loupe and opens *Selection folders* on the copy's folder, as Duplicates
does (DUPLICATES-006.15). While that module is removed (ADR 0104), or the answer names no folder
id, the row reads "Selection folder: keep or remove it in Files." without a button.

## Acceptance criteria

### LOUPE-005.1 – Paging fast asks nothing

- **Given** the loupe pages from photo to photo, each shown for less than 400 ms
- **When** the user stops on a photo
- **Then** no request was sent for any photo paged past, and one is sent 400 ms after the last
  photo appeared

### LOUPE-005.2 – A stale answer is dropped

- **Given** the request of a photo is under way
- **When** another photo is shown and the first answer arrives afterwards
- **Then** the late answer changes nothing

### LOUPE-005.3 – A seen photo answers from the cache

- **Given** a photo was looked up and the user paged away and back
- **When** it is shown again with the same etag
- **Then** the state is *ready* at once and no request is sent

### LOUPE-005.4 – A failure is retried on demand

- **Given** a look-up that failed
- **When** the user retries
- **Then** the request is sent again at once, and its answer is cached; the failure was not

### LOUPE-005.5 – A change clears what it touches

- **Given** a photo's answer is cached
- **When** that photo, or one its answer names, is trashed, moved or flagged
- **Then** the entry is gone and the shown photo is looked up again; an answer asked for before the
  change is never shown

### LOUPE-005.6 – The group opens on the stage and goes back

- **Given** the loupe on a photo with copies and similar photos
- **When** the user presses `S`, then `Esc`; then taps the chip, then *Back to the photo*
- **Then** the group "Copies and similar · <name>" opens over the loupe each time and closes to the
  loupe on the same photo

### LOUPE-005.7 – Checking, failed and empty

- **Given** a group opened while the look-up is under way, one whose look-up failed, and one with
  nothing found
- **When** the group shows
- **Then** it shows the progress bar *Checking…*, then "The check failed." with *Try again* that asks
  again at once, and "No copies or similar photos found."

### LOUPE-005.8 – Copies are the duplicate copy rows

- **Given** an answer with the shown photo and two copies, one in a selection folder
- **When** the group shows
- **Then** "Copies (2)" lists three rows with the verdicts in words, the kind of each folder, the
  shown photo's row marked *This photo*, and each path shortened in the middle with the whole path
  in its title and accessible name

### LOUPE-005.9 – Similar cards say how close in words

- **Given** similar photos 3, 6 and 9 bits off, one 4 seconds after the shown photo in its series,
  one in a locked folder and one in a done folder
- **When** the group shows
- **Then** the shown photo's card comes first, the others read *Almost the same*, *Very close* and
  *Close*, "+4 s" with *Series*, *Locked: selection folder* and *In a done folder*

### LOUPE-005.10 – The scope chips narrow the cards and are remembered

- **Given** similar photos in the own folder, a sibling folder and the parent folder
- **When** the user switches *Sibling folders* off and opens the group again later
- **Then** the sibling's cards are gone at once with no new request, the chip shows `aria-pressed`
  false, and it is still off in the next group

### LOUPE-005.11 – A large group shows 24, then more

- **Given** 60 similar photos
- **When** the group shows and the user presses *Show 24 more* twice
- **Then** 24, then 48, then 60 cards show (each plus the shown photo's), and the button is gone

### LOUPE-005.12 – Roving focus and no sideways scroll

- **Given** the group at 360, 390 and 1194 px wide
- **When** the user tabs into the cards and presses the arrow keys, `Home` and `End`
- **Then** the focus moves card by card within one Tab stop, the page never scrolls sideways and
  every button is at least 44 px high under a coarse pointer

### LOUPE-005.13 – A flag in a sibling folder shows there

- **Given** a group whose similar photo lies in a sibling folder
- **When** the user rejects it with *Reject* and then opens the sibling folder
- **Then** the card says *Rejected* at once, no button of the group moves, and the photo shows
  rejected in the sibling folder

### LOUPE-005.14 – Pick this, reject the rest is one step

- **Given** four similar cards, one locked, one already rejected
- **When** the user focuses the second card and presses `Shift+P`
- **Then** it is picked, the two other unlocked cards are rejected in one save with every member's
  state and the counts, the locked card and the shown photo are unchanged, and one undo puts all of
  them back

### LOUPE-005.15 – Undo takes back the group's latest step

- **Given** a group step that rejected a photo
- **When** the user presses *Undo* in the toast or `Ctrl+Z`
- **Then** the photo's state from before is saved and its card shows it; a second undo does nothing

### LOUPE-005.16 – A locked card cannot be flagged

- **Given** a similar photo in a locked selection folder
- **When** the user focuses its card and presses `X` or `Shift+P`
- **Then** the card has no *Pick* or *Reject*, and no save names the photo

### LOUPE-005.17 – A failed save rolls back with a toast

- **Given** a save of the flags that fails, and one in which the server skips a picture
- **When** the user rejects a card
- **Then** the card, and the photo in the open cull, show their state from before, and an error toast
  says the flags were put back; two failed or skipped steps on one card, such as a reject and its
  undo, end at the last state that was saved, whatever the order of the answers

### LOUPE-005.18 – The flags are read when the group shows

- **Given** a group whose similar photos have flag rows, one held by the open cull
- **When** the group shows, and when the flags cannot be read
- **Then** each card says its flag, the cull's state for the photo it holds; then "The flags could
  not be read." and the flag buttons are disabled; a flag given to a photo the cull holds shows
  in the cull at once on its JPEG and RAW, with no step in the cull's undo history

### LOUPE-005.19 – The confirmation starts on Cancel

- **Given** a group of the shown photo, kept, and its copy in a backup folder, marked *Remove*
- **When** the user presses *Move 1 copy to trash…*, then *Cancel*
- **Then** the confirmation names the backup folder under "From", the shown photo's folder under
  "Kept in" and what the merge writes, *Cancel* has the focus, and nothing moved

### LOUPE-005.20 – The copy goes to the trash bin after the merge

- **Given** the copy has a rating the keeper lacks
- **When** the user confirms
- **Then** the keeper's sidecar holds the rating, the copy is in the trash bin, the card says "Moved
  1 copy to the trash bin." with *Restore all*, the button stays in place, disabled,
  with the focus, so the group does not scroll away from it, and `duplicates_removed_pictures` rose
  by 1, once

### LOUPE-005.21 – A file that did not move is listed

- **Given** the server leaves one file of the copy where it was
- **When** the run ends
- **Then** the card names the group as skipped, lists the file by name with its reason and offers
  *Try again*

### LOUPE-005.22 – Protected originals and a locked copy

- **Given** the admin protects the originals, and in another group a copy that the server answers
  with `400 locked`
- **When** the group shows, and when the user confirms the other group
- **Then** the first shows "Removing is switched off by your admin" in place of the button; the
  second ends with "A copy lies in a selection folder now, so nothing was moved." and moves nothing

### LOUPE-005.23 – Restore after a reload

- **Given** a copy moved to the trash bin from the group
- **When** the page is loaded again and the user presses *Restore* in *Recent cleanups*
- **Then** the copy is back in its folder

### LOUPE-005.24 – The trashed photo leaves the loupe on Back

- **Given** the shown photo's own copy is the one marked *Remove*
- **When** the user moves it to the trash bin and goes back to the photo
- **Then** the loupe shows the next photo and the cull no longer holds the trashed one; after
  *Restore all* it stays

### LOUPE-005.25 – A locked copy hands off to Selection folders

- **Given** a copy in a selection folder
- **When** the user presses *Open in Selection folders* on its row
- **Then** the loupe closes and *Selection folders* opens on that folder; the copy is not counted in
  *Move n copies to trash…*

### LOUPE-005.26 – Compare them queues the run and the group refreshes

- **Given** an answer with 145 photos not compared yet and two folders to queue
- **When** the user presses *Compare them*
- **Then** the server hash run of both folders is queued (at most 20 to a request), the button reads
  *Queuing…* and then gives way to "Comparing 145 photos on the server", the runs are asked for
  every 10 s, and once none of the two folders waits or runs the shown photo is looked up again
  and the count drops; a failed request for the runs is asked again; closing the group stops it

### LOUPE-005.27 – A failed queue says so

- **Given** the server refuses to queue the run
- **When** the user presses *Compare them*
- **Then** the group says "Could not start the comparison. Try again.", queues nothing more and
  keeps the button

### LOUPE-005.28 – Paging never piles up requests

- **Given** the user pages through 30 photos, each shown longer than the dwell, and no answer arrives
- **When** the first request ends
- **Then** until then two requests were sent, all naming the same page; now one more is sent, for the
  last photo, and it gets its answer; none is sent for the photos in between, and paging back to a
  photo whose request is open sends none
- **And** the requests of a closed loupe count, so one opened again waits for a place too

### LOUPE-005.29 – A look-up turned away is asked again

- **Given** the server answers the look-up of the shown photo with `busy`
- **When** 1 s passes
- **Then** the loupe never said *Check failed* but *Checking…*, and the page asks again, as often as
  needed, until the answer is there; it does not ask once another photo is shown or the loupe is
  closed

### LOUPE-005.30 – A request without an answer is given up

- **Given** a look-up whose connection is lost
- **When** 2 minutes pass
- **Then** the request ends as failed and its place is free for the next photo

## Not in the spec

- The chip and the keys: LOUPE-001.44.
- The rest of deciding in the group (overriding a copy's verdict, moving rejected photos to the
  trash bin, *Open this group in Duplicates*, *View*): later steps of the concept.
- Restored photos come back into the open cull when their folder is listed again.
- A server-side refusal of flags in a locked folder: the group leaves them out on the client.
- Precomputing the answers on the server.

## History

- 2026-12-19: added.
- 2026-12-20: the read-only group view (step L4).
- 2026-12-20: flags in the group, also outside the folder set (step L5).
- 2026-12-20: copies to the trash bin from the group, with the run, *Restore* and the hand-off of
  locked copies (step L6).
- 2026-12-21: *Compare them* queues the server hash run from the group (step L7).
- 2026-12-25: the button keeps the focus after a run, so the group no longer jumps to its top
  (LOUPE-005.20, honeycomb-711).
- 2026-12-26: at most two requests open, no abort, and a look-up turned away is asked again
  (LOUPE-005.28, .29, .30, honeycomb-765).
- 2026-12-26: the group's flags go through the cull's flag save queue, show in the cull at once and
  are taken back there too (LOUPE-005.17, .18, honeycomb-792).
