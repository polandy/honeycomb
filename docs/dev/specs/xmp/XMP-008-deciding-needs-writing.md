# XMP-008 – Rateable and read only

- Status: implemented
- Area: xmp
- Origin: ADR 0032 (Writability and permissions), sidecar PR 6; ADR 0040 (Rateable and read
  only)
- Depends on: LISTING-001, SETTINGS-001, XMP-003

## Purpose

Whoever may write a folder may rate in it (ADR 0040). A picture is *rateable* or *read only*, and
a read-only picture cannot be flagged, rated, labelled, marked *Keep RAW* or tagged. The cull
shows which pictures are read only before a step, and a write that fails is taken back for its
picture with the reason.

## Behaviour

**Two states (ADR 0040, M8 PR 3).** A picture is *rateable* when the folder of every member grants
UPDATE (2) and CREATE (4) in the listing's `permissions` (LISTING-001), otherwise *read only*. A
folder the listing does not name counts as rateable; the server checks every save again (XMP-002,
DECISIONS-001.24), also against the file's own rights: a single file shared read only lies in a
folder of the recipient's that grants everything, so the cull offers the step and the server skips
its flag and refuses its sidecar (.29). A shared folder, a folder without versions and a sidecar
that cannot be read as XMP lock nothing. A step over pictures of which some are read only takes
the rateable ones as one undo step, leaves the others as they are, and says in its toast how many
were not changed, with *Details*; a step whose pictures are all read only takes nothing. The grid
draws a lock on each read-only tile (GRID-001.20), the loupe greys its controls (LOUPE-002.18).

**Failed writes (ADR 0040, M8 PR 6).** A rating, colour label or tag whose sidecar write fails
(`locked`, `notPermitted`, `changed` after the second read, `failed`, `noSpace`, or a sidecar
that is not XMP) is taken back for that picture, and the failure toast of XMP-003.13 names the
reason; the other pictures of the step stay changed. A flag or *Keep RAW* save that fails, or that
the server skips, is taken back the same way, logged, and a toast says how many photos were not
saved. Only the fields that still hold what the failed write set are taken back, so a later step
on the picture wins. A field goes back to the last value honeycomb knows the sidecars hold, not to
that of an earlier step whose write has not been saved (.28).

**The order of reasons.** A step that leaves pictures unchanged names the reason, `readOnly`.
The loupe's info panel says per picture why nothing is written.

**Before the sidecars are read.** A step is taken while the sidecars are still looked up; a
decision made meanwhile wins (XMP-003.3). A rating or colour label waits for that read (XMP-003.55);
it counts as *Saving…*, and closing the tab, leaving the cull and every way to open another folder
wait for it or ask, as for a decision that is being saved (.19, .22, .23, .24).

- **Folder switch (ADR 0092).** Opening another folder in *Browse* or *Cull*, a folder step and
  starting a search write the waiting sidecars at once, without a dialog. When such a write fails,
  a folder switch asks with the dialog of XMP-008.23, saying so: *Some decisions could not be
  saved and were taken back.* A search asks nothing and runs all the same (.25). A folder switch
  with nothing waiting writes nothing: viewing never writes.

## Acceptance criteria

### XMP-008.1 – A picture whose folders allow it is writable (removed)

Withdrawn by ADR 0040 (M8 PR 3); .12 and .14 replace it.

### XMP-008.2 – *Off* comes first (removed)

Withdrawn by ADR 0040 (M8 PR 3); .12 and .14 replace it.

### XMP-008.3 – A folder without UPDATE or CREATE is read-only

- **Given** a member folder with permissions 1 (READ only)
- **When** the user decides or tags the picture
- **Then** nothing is decided and a toast says *Not changed: read only*

### XMP-008.4 – A shared folder is confirmed once per opened folder (removed)

Withdrawn by ADR 0040 (M8 PR 3); .12 and .14 replace it.

### XMP-008.5 – A folder without versions is locked (removed)

Withdrawn by ADR 0040 (M8 PR 3); .12 and .14 replace it.

### XMP-008.6 – A refused sidecar locks its picture for the visit (removed)

Withdrawn by ADR 0040 (M8 PR 3); .12 and .14 replace it.

### XMP-008.7 – A lock the user can lift is asked first (removed)

Withdrawn by ADR 0040 (M8 PR 3); .12 and .14 replace it.

### XMP-008.9 – A step decides the writable pictures and reports the locked ones (removed)

Withdrawn by ADR 0040 (M8 PR 3); .12 and .14 replace it.

### XMP-008.10 – Undo takes back the partial step as one step

- **Given** a step that decided the writable part of its pictures
- **When** the user chooses *Undo*
- **Then** the writable pictures get back their decisions in one step; the locked ones stay as
  they were

### XMP-008.8 – Deciding does not wait for the sidecars

- **Given** a cull whose sidecar lookup has not answered yet
- **When** the user picks a picture
- **Then** the pick is taken at once and wins over the sidecar's decision when it arrives

### XMP-008.11 – A picture with legacy rows is locked until they are written (removed)

- **Given** a picture with a legacy decision and one with legacy tags only
- **When** the user rates both, then the ⋯ entry writes them to their sidecars
- **Then** neither is rated, the toast says *2 photos not changed: stored decisions are not yet in
  the sidecars* and the info panel says *Not written, stored decisions not yet in its sidecars*;
  once they are acknowledged both show what they showed before and are writable

### XMP-008.12 – A picture whose folders grant UPDATE and CREATE is rateable

- **Given** a picture whose member folders grant UPDATE and CREATE, also one that is shared and
  keeps no versions, or folders the listing does not name
- **When** its state is read
- **Then** it is rateable, and a step on it asks nothing first; a listing item of another shape is
  dropped and counts as not named

### XMP-008.13 – One rule for all six values

- **Given** a picture with a member folder that grants READ and UPDATE but not CREATE
- **When** the user flags, rates, labels, marks *Keep RAW* or tags it, alone or in a step
- **Then** nothing of it changes and nothing is saved, neither in the database nor in a sidecar

### XMP-008.14 – A step takes the rateable pictures and reports the read-only ones

- **Given** a pick of ten pictures, three of them in a read-only folder
- **When** the user takes it
- **Then** seven are picked as one undo step and the toast says *Picked 7 photos; 3 photos not
  changed: read only* with *Undo* and *Details*, which opens a dialog naming each read-only photo
  (APP-001.14); with all ten read only nothing is taken and the toast says *Not changed: read
  only*, an error toast (APP-001.13)

### XMP-008.15 – A failed sidecar write is taken back for its picture

- **Given** three stars on ten rateable pictures, one sidecar of them answering `locked`
- **When** the write ends
- **Then** nine keep the stars, the one gets back its earlier rating, and the toast says *Could not
  write 1 sidecar.* with the text for `locked` (XMP-003.33) and *Details*; the same holds for
  `notPermitted`, `changed`, `failed` and a sidecar that is not XMP, with their own words

### XMP-008.16 – A full storage is named

- **Given** a sidecar save that fails because the storage or the owner's quota is full
- **When** the server answers
- **Then** the sidecar is answered `noSpace`, the change is taken back for its picture, and the
  toast names the full storage (XMP-003.33)

### XMP-008.17 – A failed flag save is taken back

- **Given** a flag on two pictures whose flag save fails with a server error
- **When** the answer comes
- **Then** both pictures get back their earlier flag and the failure is logged and shown in a
  toast; a flag on a picture whose sidecar is locked is saved, and an id the server skips is taken
  back alone; flag saves go out one at a time, those queued meanwhile as one save with the newest
  state per file and the counts summed, a rate-limited save waits as the server asks and is sent
  again, and a failed save takes back only the files no later save stored

### XMP-008.18 – The flag save error offers Try again

- **Given** the toast of XMP-008.17
- **When** the user presses *Try again*
- **Then** the photos get the flag their failed save had, as an ordinary decision with its undo,
  and it is saved again; a photo whose flag changed since it was taken back is left alone

### XMP-008.19 – Leaving with unsaved decisions asks first

- **Given** a decision whose flag save waits in the save queue or is sent, whose sidecar write is
  held for its picture or is sent, or whose sidecar ETag is not yet recorded, or a rating or colour
  label still waiting for its sidecar read (XMP-003.55)
- **When** the user closes or reloads the tab
- **Then** the browser asks before leaving; once every such write has answered, saved, failed or
  taken back, it leaves without asking; a save waiting out a rate limit still asks, and hash and
  quality saves never do; leaving the cull for the folders screen inside the app flushes as before;
  the page's root carries `data-writes-pending` while such a write is open, for the browser tests

### XMP-008.20 – Hiding the page sends the waiting flags at once

- **Given** flag saves waiting in the save queue behind a save that is sent, or a save that is
  sent alone, which the leaving page would cancel
- **When** the page turns hidden or is left
- **Then** the rows of a save that is sent, unless a newer row waits for the same file, are sent
  again as `keepalive`, after the waiting rows and within what is left of the quota (whole states,
  so the repeat is harmless and the first save still answers; a failed repeat is only logged); the
  waiting rows are sent at once, newest per file, as `keepalive` requests of at most
  `KEEPALIVE_ROWS` (400) rows each, so 1,000 rows go in three, and together with the repeats they
  carry at most `KEEPALIVE_QUOTA` (60 KiB) of body, the browsers' shared keepalive budget; rows
  past it wait in the queue and go out with the next save; a body is measured as it is sent, each
  row with its statistics counts and each request with its save order; the hiding runs once until
  the page is shown again, a row waiting is never sent twice, and saves queued after it wait until
  its requests answer; a failed request takes back its rows like XMP-008.17 when the page is shown
  again, and is lost with the page otherwise, so the next visit shows those photos undecided

### XMP-008.21 – Hiding the page starts no read

- **Given** a picture whose sidecar write is held (XMP-003.25)
- **When** the page turns hidden or is left
- **Then** the write is sent at once when honeycomb holds the current bytes of each of its
  sidecars; otherwise nothing is looked up or written, the write stays held and runs once the
  picture is left or idle as before, and when the page is gone its flag row, saved by
  XMP-008.20, lets the next visit write the sidecar: a picked or rejected picture without a
  sidecar gets one on the visit, with the setting on (XMP-003.48); that write of the next visit
  starts at once and is not held for the idle time, so leaving again right away loses nothing and
  the picture shows no *Not saved yet* ring for it

### XMP-008.22 – The cull shows whether everything is saved

- **Given** the grid toolbar or the loupe's top bar of a Nextcloud cull
- **When** decisions are open (the count of waiting flag saves, held sidecar writes, open rotations
  and ratings and colour labels waiting for their sidecar read
  is above 0; the bookkeeping write of a visit's sidecar ETags, XMP-008.19, is no decision and does
  not count),
  all are answered, or the last write that answered failed and was taken back
- **Then** it shows *Saving…* with the busy icon, *All saved* with the check icon, or *Not saved*
  in the warning colour until the next write succeeds; the element is `role="status"` with
  `aria-live="polite"` and carries `data-settled="true"` exactly when the count is 0; it switches
  to *All saved* only when the count reaches 0, with no timer; below 1200 px, or in a grid
  toolbar narrower than 1280 px (GRID-001.34), it shows the icon alone with the text as its name
  and tooltip; the busy icon has the check icon's size and the shown text the room of its longest
  wording, so a save moves nothing beside it; the Immich cull does not show it

### XMP-008.23 – Leaving the cull inside the app asks while a save is pending

- **Given** a cull with a flag save waiting or sent, or a sidecar write held (XMP-008.19)
- **When** the user opens *Library* in the navigation, or presses back to an address that names no
  cull
- **Then** a dialog asks *Leave with unsaved decisions?*; *Leave* shows the folders, which send the
  pending writes first as before, and *Cancel* keeps the cull open and puts its address back; with
  nothing pending it leaves without asking. A failed save is no pending write: it is taken back
  and reported (XMP-008.15), so it asks nothing. While the folders list covers the cull, the
  address names no cull

### XMP-008.24 – A folder switch writes waiting sidecars without asking

- **Given** a decision whose sidecar waits for its 2 s write in folder `A`, or a rating or colour
  label there that still waits for its sidecar read
- **When** the user selects folder `B` in the tree, opens it from *Recent* or the folder picker, or
  switches its subfolders on or off (the navigation's *Browse* only switches the view of an open
  folder, BROWSE-002)
- **Then** the waiting step is decided once the read answered, the sidecar is written at once, `B`
  opens once it answered, and no dialog shows; with
  only viewing done in `A`, nothing is written; with `protect_originals` on it is the same
- **And** the folder picker's button says *Opening…* until then and takes no second press

### XMP-008.25 – Starting a search writes waiting sidecars

- **Given** a decision whose sidecar waits for its 2 s write
- **When** the user starts a search, by typing or from its address (BROWSE-006.17)
- **Then** the sidecar is written at once and the search runs: it asks the server only once the
  write answered, so its results hold the decision; a failed write is taken back with its toast as
  in XMP-008.15, and the search runs all the same

### XMP-008.26 – A failed write on a folder switch asks

- **Given** a waiting sidecar whose write answers 500, or does not reach the server
- **When** the user selects another folder
- **Then** the decision is taken back as in XMP-008.15 and the dialog *Leave with unsaved
  decisions?* shows with the body *Some decisions could not be saved and were taken back.*;
  *Cancel* keeps the folder open, *Leave* opens the other one; of two switches in a row, only the
  last one opens

### XMP-008.27 – Leaving the page keeps every pending decision

- **Given** several decisions made in quick succession in the grid, in the loupe or in the loupe's
  group of similar photos (LOUPE-005.13 to .15), such as
  *Reject* and *Pick* on one photo and *Reject* on another, while the first save is still sent and
  the cull shows *Saving…*
- **When** the page is left, so it hides (XMP-008.20), or the cull is left for the folders inside
  the app and *Leave* is pressed (XMP-008.23)
- **Then** the grid, the loupe and its group hand every decision, and the undo of one, to the one flag
  save queue of the cull at once, so all leave through the same flush and the next visit shows each
  photo with its last decision, here picked and rejected, also when the save in flight reaches the
  database after the flush: each save carries the page's save order and the server keeps the newest
  one per file (DECISIONS-001.51, ADR 0116). On hiding, the save in flight and every waiting row
  are flushed together; each waiting row goes out once, in one `keepalive` batch with the newest
  row per file; when one request of the flush fails, the others are still sent and the failed rows
  are reported as not saved when the page is shown again. On *Leave*, the folders open once the
  saves answered. The `keepalive` requests leave the page as it unloads, outside any browser-test
  route: the release walk judges S6 only on a direct login (`docs/dev/release-acceptance.md`), and
  the browser test proves the grid both with and without a route

### XMP-008.28 – Failed writes go back to the last value kept

- **Given** a photo without a rating, rated three and then five stars, the second also while the
  save of the first is still sent
- **When** both sidecar writes fail
- **Then** the photo shows no rating, not three stars; when only the second fails it shows three,
  and when only the first fails it keeps five; every field is taken back on its own

### XMP-008.29 – A single file shared read only is not rated

- **Given** a photo shared alone, without *Edit*, which lies in a folder of the recipient's own that
  grants UPDATE and CREATE
- **When** the recipient saves, takes over or removes its flag or *Keep RAW*, sets its rating, label
  or tags, or saves its sidecar ETag, its visual hash or its quality value
- **Then** nothing of the owner's is changed; the flag endpoints answer `notPermitted` for it, no
  sidecar is written for it (XMP-002.23) and the cull takes the step back (.17, XMP-003.44); a
  file shared alone with *Edit* is rateable, and a file the user may change in a folder without
  UPDATE or CREATE is not

## Out of scope

- Moving and deleting, which check their own rights (MOVE-002, DELETE-001).

## History

| Date | Change |
|---|---|
| 2026-11-15 | Written with sidecar PR 6 (ADR 0032) |
| 2026-11-18 | A step decides the writable pictures and reports the locked ones (.7 changed, .9, .10; owner decision on #221 (a)) |
| 2026-11-18 | A picture with legacy rows is locked until the ⋯ entry writes them (`legacy`, .11; ADR 0032 App state and migration 2) |
| 2026-11-19 | ADR 0040: two states, rateable and read only; failed writes are taken back (.1, .2, .4–.7, .9, .11 withdrawn; .12–.17 gaps) |
| 2026-11-19 | M8 PR 3: rateable, read only and `legacy` (.3 changed, .1, .2, .4–.7, .9 removed; .12, .14 implemented) |
| 2026-11-19 | M8 PR 4: no `legacy` state, so the order of reasons has one entry (.11 removed, .14) |
| 2026-11-19 | M8 PR 6: failed writes taken back, the toast of XMP-003.13 names the reason (.13, .15–.17 implemented) |
| 2026-11-19 | The toast of a partly locked step opens its details in a dialog; all locked is an error toast (.14; APP-001.13, .14) |
| 2026-12-03 | .17 flag saves go through the shared save queue: coalesced, rate-limited ones wait (ADR 0058) |
| 2026-12-04 | Review 2026-12-02 U7: the flag save error offers *Try again* (.18) |
| 2026-12-05 | Arch review H06a: leaving with unsaved decisions asks first (.19) |
| 2026-12-06 | Arch review H06c: hiding the page sends the waiting flags as `keepalive` and starts no read (.20, .21) |
| 2026-12-06 | Arch review H06b: the cull shows whether everything is saved (.22) |
| 2026-12-06 | #591: leaving the cull inside the app asks while a save is pending, and the address follows the shown view (.23) |
| 2026-12-08 | #259: the save state keeps its icon alone in a grid toolbar narrower than 1280 px (.22) |
| 2026-12-08 | A folder switch and the search write waiting sidecars, asking only on failure (XMP-008.24–.26, ADR 0092) |
| 2026-12-08 | #276: the folder tree writes waiting sidecars on a switch and asks only on failure (.24, .26 implemented) |
| 2026-12-17 | Release acceptance 0.16.0 S6: the grid and the loupe share the one flush, proved without a browser-test route; a save in flight that lands after the flush no longer overwrites it (DECISIONS-001.51); leaving inside the app keeps every decision too (.27) |
| 2026-12-16 | #462: the next visit writes the sidecar of a taken-over flag at once, not after the idle time (.21) |
| 2026-12-17 | 0.15.0 acceptance S6: leaving the page keeps every pending decision, not only the first (.27) |
| 2026-12-26 | No decision is lost while a save is on its way: a rating waiting for its sidecar read counts and is waited for (.19, .22, .24); the flags sent on hiding are measured as sent (.20); the loupe's group saves through the cull's queue (.27); failed writes go back to the last value kept (.28) |
| 2026-12-26 | A single file shared read only is not rateable, whatever its folder grants (.29) |
| 2026-12-29 | Starting a search writes what waits before it asks the server; a failed write does not stop the search and opens no dialog, as the user leaves no folder (.25 implemented) |
| 2026-12-31 | The save state keeps its room while a save runs (.22, LOUPE-001.51) |
