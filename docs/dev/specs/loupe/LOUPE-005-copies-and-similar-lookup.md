# LOUPE-005 – Copies and similar photos: the look-up flow and the group view

- Status: accepted
- Area: loupe
- Origin: owner decision 2026-12-18, `docs/dev/plans/loupe-similar-concept.md` (steps L2 and L4)
- Depends on: LOUPE-001, DUPLICATES-005, DUPLICATES-009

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

**Abort.** Showing another photo, or closing the loupe, aborts the request under way. An answer
that arrives after that is dropped and never replaces the state of the photo now shown.

**Cache.** An answer is kept for the session by file id and etag. Showing a photo with a cached
answer of the same etag is *ready* at once, with no wait and no request. A changed etag is a new
look-up. A failure is never cached.

**Failure and retry.** A failed request leaves *failed*. Only an explicit retry asks again, at once
without the dwell; paging on starts the next photo's look-up as usual.

**Invalidation.** When photos are trashed, moved or flagged, the cache forgets the entry of each
and every entry whose answer names one of them. If the shown photo is touched, it is looked up
again from the dwell, and a request under way for it is aborted.

## The group view (read-only)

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
hash; *Compare them* is a later step.

**Copies** (heading "Copies (n)", n the other copies, as the chip counts them) are the copy rows of
DUPLICATES-005: the preview, the path of the lead file shortened in the middle by the window's
width budget (its full path in the `title` and in the text a screen reader reads), the folder's
kind in words, the verdict in words (*Keep*, *Remove*, *Locked: selection folder*, *Decide*), the
*Suggested* mark, the *Why* line and the facts. The shown photo's own row carries *This photo*. Read
only: no buttons; overriding and moving copies to the trash bin are later steps.

**Similar** (heading "Similar (n)", n the cards in the chosen scope) are cards in a fluid grid, the
shown photo first as *This photo*, then the similar photos in the server's order, closest first.
Each card shows the preview, the file name, the folder (shortened in the middle like a copy's
path), the closeness in words, *Almost the same* (at most 4 bits), *Very close* (at most 7) or
*Close* (at most 10), the time offset from the shown photo ("+3 s", "−4 min", "+2 h", "other day"
from 24 hours on; nothing without a capture time), and the marks *Series*, *Locked: selection
folder* (or *slideshow folder*) and *In a done folder*. Read only: no flag buttons yet.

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

## Acceptance criteria

### LOUPE-005.1 – Paging fast asks nothing

- **Given** the loupe pages from photo to photo, each shown for less than 400 ms
- **When** the user stops on a photo
- **Then** no request was sent for any photo paged past, and one is sent 400 ms after the last
  photo appeared

### LOUPE-005.2 – A stale answer is dropped

- **Given** the request of a photo is under way
- **When** another photo is shown and the first answer arrives afterwards
- **Then** the request was aborted and the late answer changes nothing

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
- **Then** the entry is gone and the shown photo is looked up again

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

## Not in the spec

- The chip and the keys: LOUPE-001.44.
- Deciding in the group (flags, *Pick this, reject the other n*, moving copies to the trash bin,
  *Compare them*, *Open this group in Duplicates*, *View*): later steps of the concept.
- Precomputing the answers on the server.

## History

- 2026-12-19: added.
- 2026-12-20: the read-only group view (step L4).
