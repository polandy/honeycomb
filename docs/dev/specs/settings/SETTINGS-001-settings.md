# SETTINGS-001 – Per-user settings

- Status: implemented
- Area: settings
- Origin: `docs/dev/plan.md` M4.4, Flag buttons and vi keys, Moving pictures, ADR 0014, ADR 0051,
  `docs/user/settings.md`
- Depends on: LISTING-002, MOVE-001

## Purpose

Lets each user set how pictures are paired and how the loupe and keys behave, once, for every
device and browser.

## Behaviour

The settings are one JSON object per user behind `GET` and `PUT /apps/honeycomb/api/v1/settings`.
The server checks only that it is an object of at most 8 KB; the client checks each field and falls
back to its default, so an unknown, missing or invalid field never breaks the app. The object
carries `version: 1`. The lists that change on their own, the recent and favourite move targets,
the recent job codes (MOVE-005) and the library roots, are stored each under its own key and
written through `PUT /apps/honeycomb/api/v1/settings/lists/{name}`, so a tab that saves a switch
never overwrites a list another tab changed (ADR 0051); the read still answers one object with
every list in it.

| Setting | Default |
|---|---|
| RAW extensions, rendered extensions | The pairing defaults |
| Folder mode | Same folder; separate subfolders named `RAW` and `JPG` |
| Show singles | On |
| Swipe up, swipe down | Pick, reject; each can be pick, reject or nothing |
| Auto-advance to the next undecided photo | On |
| Show flag buttons | On |
| Show file names | Off (GRID-004) |
| Pin the filmstrip, pin the rating row | Off |
| Vi keys | Off |
| Name template for moved photos | *By day and job* (`docs/dev/05-name-templates.md` Default and presets) |
| Favourite targets | None |
| Recent job codes | None (MOVE-005) |
| Keep statistics | On (STATS-001) |
| Library roots | None (FOLDERS-004) |
| Write picks, rejects and Keep RAW to XMP sidecars | On (XMP-003, ADR 0056) |

*Settings* in the grid's ⋯ menu opens a dialog with the sections *File types*, *Folder layout*,
*Library*, *Loupe gestures*, *Keyboard*, *Moving photos*, *XMP sidecars*, *Statistics* and
*Cache*. Each change applies at once and saves the whole object, or the whole list it changed; there
is no OK button. What a setting does elsewhere is specified where it acts (LISTING-002, LOUPE-001,
LOUPE-002, KEYS-001, MOVE-004, XMP-003, STATS-001).

There is no setting *Write decisions to XMP sidecars* and no confirmation of shared folders
(ADR 0040): a rating, colour label or tag is written where the picture is rateable (XMP-008).
The *XMP sidecars* section holds one switch, *Write picks, rejects and Keep RAW to XMP sidecars*
(`writeFlagsToXmp`, ADR 0056), which decides whether the flags are written through too. The fields
`sidecarWrite`, `sidecarExistingHint` and `confirmedSharedFolders` of earlier releases are ignored
and dropped with the next save.

The *Cache* section has *Clean up orphaned data*, shown only to Nextcloud admins
because it acts on every user's photos: it removes the flag rows of files that no longer exist or
lie in a trash bin, like `occ honeycomb:cleanup` (DECISIONS-001.32), and says how many:
`POST /apps/honeycomb/api/v1/cleanup` answers `{"removed": <n>}`, `403` for a non-admin.

*Moving photos* holds the name template: five presets, a text field and a live preview that
renders the template on five fixed sample pictures, chosen to show the template's edge cases (two
cameras at the same second with the same original name, a phone, a sidecar, a file without EXIF).
Below it, the favourite targets the move dialog starred, each with a ✕ to remove it.

- **Browse (ADR 0092).** *Auto-advance to the next undecided photo* acts in the *Cull* view only
  (BROWSE-002). *Vi keys* no longer puts the filter bar on `/`: `/` is the search and `\` the
  filter bar with and without them (KEYS-001).

## Acceptance criteria

### SETTINGS-001.1 – Read

- **Given** a user with or without stored settings
- **When** the client reads them
- **Then** the answer is `{"settings": {...}}` with the stored object and each stored list
  (SETTINGS-001.31), `{}` when none is stored

### SETTINGS-001.2 – Write and read back

- **Given** a settings object
- **When** the client writes it
- **Then** it is stored whole as JSON without the list fields `moveRecent`, `moveFavourites`,
  `moveJobCodes` and `libraryRoots`, the answer returns it, and a later read
  returns it; an empty object stays an object

### SETTINGS-001.3 – A broken stored value reads as empty

- **Given** stored settings that are not JSON, or a JSON list
- **When** the client reads them
- **Then** the answer is `{}`

### SETTINGS-001.4 – Refused writes

- **Given** settings that are not an object, or over 8 KB encoded
- **When** the client writes them
- **Then** the answer is `400` and nothing is stored; exactly 8 KB is accepted

### SETTINGS-001.5 – Logged-in users only, with the CSRF check

- **Given** the routes
- **When** they are called without a user
- **Then** the answer is `401` and nothing is read or written; both routes are open to every user
  and keep Nextcloud's CSRF check

### SETTINGS-001.6 – Defaults and field checks

- **Given** stored settings with missing, invalid or unknown fields, or none at all
- **When** the app reads them
- **Then** each such field takes its default and the rest are kept; extensions are normalised and
  repeats dropped; an extension in both lists brings back the default lists, so pairing never
  fails

### SETTINGS-001.7 – The dialog

- **Given** the grid
- **When** the user chooses *Settings* in the ⋯ menu
- **Then** the dialog opens with the stored settings in its sections, every string translated,
  and closes again

### SETTINGS-001.8 – Extensions

- **Given** the *File types* section
- **When** the user adds an extension or removes one with its ✕
- **Then** the normalised extension is appended and the field cleared, or removed; each list keeps
  its last extension

### SETTINGS-001.9 – Folder layout

- **Given** the *Folder layout* section
- **When** the user switches to separate subfolders and edits their names
- **Then** the names start as `RAW` and `JPG`, an emptied name goes back to its default, and
  switching back keeps the same-folder mode

### SETTINGS-001.10 – Switches and swipes

- **Given** the dialog
- **When** the user turns *Show singles*, *Auto-advance*, *Show flag buttons*, *Pin the
  filmstrip*, *Pin the rating row* or *Vi keys* on or off, or sets a swipe to pick, reject or *Nothing*
- **Then** exactly that change is applied; with *Show singles* off the singles leave the grid

### SETTINGS-001.11 – Applied at once, saved whole

- **Given** settings that were read
- **When** the user changes one
- **Then** it applies at once, the whole object with `version: 1` and without the lists is saved,
  or only the whole list when a list changed, and it is still set after a reload; a change made
  before the stored settings arrive is saved over them with their other values; saves go out one
  at a time and each sends what the settings hold when its turn comes, so the newest value is
  stored last

### SETTINGS-001.12 – Saving or reading fails

- **Given** the settings could not be read, or a save fails
- **When** the user changes a setting
- **Then** the app keeps the defaults or the change for this visit, says so, and never saves over
  settings it could not read

### SETTINGS-001.13 – A pairing change re-pairs

- **Given** an open cull with a selection
- **When** the user changes the extensions or the folder mode
- **Then** the cull is paired again and the selection cleared; another change keeps the selection,
  and the folder picker counts with the new pairing settings

### SETTINGS-001.14 – The loupe uses and saves the settings

- **Given** the loupe
- **When** it opens, or the user shows or hides the flag buttons there
- **Then** it acts on the current settings, and its change is saved like one from the dialog

### SETTINGS-001.15 – Favourite and recent move targets

- **Given** stored favourite and recent move targets with repeats, items that are not paths
  starting with `/`, or a value that is not a list
- **When** the settings are read
- **Then** each list keeps its paths in order without repeats, drops the other items, and is empty
  when it is not a list; the move dialog writes them (MOVE-004)

### SETTINGS-001.16 – The stored name template

- **Given** a stored name template that is valid, invalid (MOVE-001), not a string, or missing
- **When** the settings are read
- **Then** a valid template is kept and any other value reads as the default

### SETTINGS-001.17 – Presets

- **Given** the *Moving photos* section
- **When** the user chooses *By day and job*, *By job*, *By day*, *Job and number* or *Keep names*
- **Then** the template becomes that preset's and is saved; the preset whose template is the
  current one is shown chosen, and none is when the template is the user's own

### SETTINGS-001.18 – Typing a template

- **Given** the template field
- **When** the user types a template
- **Then** a valid one is saved at once; an invalid one is not saved and the section shows it with
  a caret under the problem's column, the problem in words and that moving keeps the last valid
  template; reopening the dialog shows the saved template again

### SETTINGS-001.19 – Live preview on 5 sample pictures

- **Given** a valid template in the field
- **When** the section shows it
- **Then** the preview lists the 5 sample pictures with their files and camera (or *no EXIF*) and
  the new path of every file, suffixed as one move would; it marks a collision suffix, a time
  taken from the file, an unknown camera where the template uses `{camera}` or `{make}`, and a
  picture whose `{number}` is its sequence because its name has no digits; below, how many
  samples get a suffix, or that all names are unique

### SETTINGS-001.20 – Favourite targets

- **Given** favourite targets, or none
- **When** the *Moving photos* section shows them and the user taps a target's ✕
- **Then** each is listed by folder name with its path as the ✕'s label, the removed one is saved
  without it, and with none a hint says to add one in the move dialog

### SETTINGS-001.21 – The move uses the name template

- **Given** a name template set in the settings
- **When** the user opens the move dialog and chooses a target
- **Then** the move dialog starts with that template and names the files by it; a template the user
  chooses there and remembers becomes the setting (MOVE-004.25)

### SETTINGS-001.22 – Show the gesture guide again

- **Given** the dialog's *Loupe gestures* section
- **When** the user presses *Show the gesture guide*
- **Then** the view state `gesture_guide_seen` is `false` and only that key is written (LOUPE-003.6),
  so the guide shows on the next loupe opening; the hint under the button says so until the guide
  is dismissed again, and says what the guide holds while it counts as seen

### SETTINGS-001.23 – Text lines up with the section heading

- **Given** the settings dialog
- **When** a section shows a hint, a sub-heading such as *RAW extensions* or a row label
- **Then** its text starts at the x of the section heading's text, in every section

### SETTINGS-001.24 – Writing to sidecars is opted into (removed)

Withdrawn by ADR 0040 (M8 PR 3); there is no sidecar switch (.28).

### SETTINGS-001.25 – Clear cache

- **Given** the *Cache* section
- **When** the user taps *Clear cache*
- **Then** the user's XMP cache is removed (XMP-006.5) without asking, and a
  toast says *Cache cleared*; when it fails, the toast says the cache could not be cleared

### SETTINGS-001.26 – *On* needs the Versions app; the old values are read once (removed)

Withdrawn by ADR 0040 (M8 PR 3); there is no sidecar switch (.28).

### SETTINGS-001.27 – Clean up orphaned data, for admins

- **Given** the *Cache* section, opened by an admin and by another user
- **When** the admin taps *Clean up orphaned data*
- **Then** the orphaned flag rows are removed (DECISIONS-001.32) and a toast says *Removed 12
  orphaned entries*, or that nothing was orphaned; when it fails, the toast says the clean-up
  failed; the other user sees no such button, and the server refuses the request of a non-admin
  with `403`

### SETTINGS-001.28 – No sidecar switch

- **Given** a stored `sidecarWrite` *Off* and a stored `confirmedSharedFolders`
- **When** the user opens the settings and decides a photo
- **Then** no dialog asks first, and the photo is decided and written where it is rateable
  (XMP-008.12); the *XMP sidecars* section shows only the switch of .34

### SETTINGS-001.29 – Library roots

- **Given** stored `libraryRoots`, or none, or an invalid value
- **When** the client reads the settings
- **Then** valid roots are read in order and normalised (FOLDERS-004); a root that repeats, lies
  inside another, is empty or is not a string is dropped, and anything but a list reads as none

### SETTINGS-001.30 – The library roots in the settings

- **Given** the settings dialog
- **When** the user opens its *Library* section
- **Then** it lists the roots in order; *Add as root* adds the folder chosen in the tree, one at a
  time, only when FOLDERS-004 and the server (the user's own storage) take it, else it says why
  not; the remove button of a root drops it; each change is saved through the settings update
  with the whole list

### SETTINGS-001.31 – The lists in their own keys

- **Given** a list of strings of at most 8 KB encoded, and a name `moveRecent`, `moveFavourites`,
  `moveJobCodes` or `libraryRoots`
- **When** the client writes it to `PUT /api/v1/settings/lists/{name}` as `{"items": [...]}`
- **Then** it is stored whole under that list's own key, the answer is `{"items": [...]}`, and a
  later read of the settings has it in the field of that name; an unknown name, a body that is not
  a list of strings, or one over 8 KB is `400` and nothing is stored; without a user `401`

### SETTINGS-001.32 – Lists stored in the object are carried over

- **Given** stored settings from before ADR 0051 with a list in the object and no own key for it
- **When** the client reads the settings, or then saves the object
- **Then** the read has the list from the object, and the save writes it under its own key first,
  so it is kept; a list whose own key is set is read from that key only

### SETTINGS-001.33 – The object is versioned

- **Given** stored settings with `version: 1`, without a version, or with another value there
- **When** the app reads them
- **Then** each is read field by field as SETTINGS-001.6 says, and every save writes `version: 1`

### SETTINGS-001.34 – Writing flags to the sidecars is on by default

- **Given** stored settings without `writeFlagsToXmp`, and ones with it `false`
- **When** the app reads them and the user opens the *XMP sidecars* section
- **Then** the first reads as on, the second as off, the switch shows each, and turning it saves
  `writeFlagsToXmp` with the object; a value that is not a boolean reads as on

### SETTINGS-001.35 – A root is no other root, and none lies in another

- **Given** the *Library* section with roots, and a `PUT /api/v1/settings/lists/libraryRoots`
- **When** the user looks at the folder tree, or the client writes a list of roots
- **Then** the tree shows a listed root disabled with *Already a root*, a folder inside one
  disabled with *Inside the root {root}*, and a folder holding one disabled with *Holds the root
  {root}*, so none can be chosen; the server refuses a list in which a root repeats as
  `duplicate`, one in which a root lies inside another, and the home folder (`/`), as `bad-value`,
  and stores nothing; `/Photos2` is no part of `/Photos`

### SETTINGS-001.36 – Folders to work in lie inside a library root

- **Given** library roots, and a folder picker that chooses a folder to work in (the *Open folder*
  picker, the similarity scan, the orphaned sidecar scan), or `GET /api/v1/entries`,
  `/api/v1/visual-hashes/missing` or `/api/v1/sidecars/orphaned` with a `path`
- **When** the user looks at the tree, or the path is sent
- **Then** the tree lists the folders in the roots first and folds every folder outside them into
  one group *Outside your library roots*, disabled (LISTING-003.27; their parents stay open to
  reach a root), and the server answers `400` with `bad-path` for a
  path that is no root and lies in none, the home folder and any `..` or `.` step included;
  `/Photos2` is no part of `/Photos`; while no root is set every folder is offered and accepted.
  The picker that adds a root (.35) and the target picker of a move are no such picker. A recent
  folder set that lies outside the roots (a root was removed since) answers `400` too: the user sees
  *Could not open …* with *Try again*, the cull stays as it was and nothing is stored or deleted

### SETTINGS-001.37 – The scan pages list the library only and start from it

- **Given** library roots, and the similarity scan or the orphaned sidecar scan
- **When** the user opens the page
- **Then** its tree lists only the roots, their subfolders and the folders above a root (to reach
  it), no folder outside them; with exactly one root it is chosen already and a line *Folder:
  {path}* names it, so *Start* works at once; with several roots or none nothing is chosen

### SETTINGS-001.38 – Clear cache and Clean up are busy until answered

- **Given** the *Cache* section
- **When** the user taps *Clear cache* or, as an admin, *Clean up orphaned data*
- **Then** the button turns busy at once (APP-005.2): *Clearing the cache…* or *Cleaning up…*,
  the busy icon and `aria-busy`; another tap starts nothing until the server answered, then the
  button is back and the toast reports as before

### SETTINGS-001.39 – Auto-advance acts in the Cull view only

- **Given** *Auto-advance* on
- **When** the user picks a photo in the loupe in *Browse*, then in *Cull*
- **Then** the loupe stays in *Browse* and moves to the next undecided photo in *Cull*

### SETTINGS-001.40 – Flag buttons: Reject and Next, or Pick, Unflag, Reject

- **Given** the settings page
- **When** the user opens *Flag buttons*
- **Then** it offers *Reject and Next* (the default) and *Pick, Unflag, Reject*; the first shows
  the loupe of LOUPE-002.21, the second the row and edges of LOUPE-002.11 with the toast of
  LOUPE-002.8; the choice is stored per user

### SETTINGS-001.41 – Mirror the loupe controls

- **Given** the settings page
- **When** the user turns on *Mirror the loupe controls* (off by default, stored per user)
- **Then** the loupe shows its controls as in LOUPE-002.32

## Out of scope

What the swipes, auto-advance and flag buttons do in the loupe: LOUPE-002. The vi keys: KEYS-001.
Pairing itself: LISTING-002.

### SETTINGS-001.42 – The folder priority of the duplicates (removed)

Migrated into the pair rules of *Duplicates* (DUPLICATES-007.8, ADR 0121): the server turns a
stored list `duplicateFolders` into rules on its first read and removes it; the *Duplicates* section
and the list route are gone.

### SETTINGS-001.43 – About shows the version and copies it

- **Given** the *About* section, the last of the dialog, and a page that names honeycomb's version
- **When** the user opens it
- **Then** it shows the version as the figure and, when the page names it, "Nextcloud <version>";
  *Copy version* puts "honeycomb <version>, Nextcloud <version>" (without the server part when
  unknown) on the clipboard and toasts "Copied the version", and a refused clipboard toasts the
  error "Could not copy the version."; *Every change on GitHub* opens the release notes of the tag
  `v<version>` and *Report a problem* the issues of the project, each in a new tab

### SETTINGS-001.44 – About without a version

- **Given** the page names no honeycomb version
- **When** the user opens *About*
- **Then** it says "Version unknown. Reload the page; if it stays, tell your admin." and offers
  *Report a problem* only

### SETTINGS-001.45 – The dialog opens at a section

- **Given** a caller that names a section id, such as the version line of the navigation (`about`)
- **When** the settings dialog opens
- **Then** it is scrolled to that section; without an id it opens at the top; a page of its own
  asks the same through the address `#open=settings-about`. It scrolls after the dialog has taken
  the focus, which itself scrolls to the top

### SETTINGS-001.46 – About lists what is new per release

- **Given** releases with points up to the installed one (APP-007.14)
- **When** the user opens *About*
- **Then** below the version "What's new" lists them newest first, one disclosure each, named "What's
  new in <version>" and showing the version; the newest is open, and each opens and closes on its
  own; its points show heading, sentence and place. Without a release the heading is not there

## History

| Date | Change |
|---|---|
| 2026-11-10 | Written from the merged M4.4 (#54) |
| 2026-11-10 | .15 favourite and recent move targets (M7.3) |
| 2026-11-10 | .16–.21 name template setting, presets, preview and favourite targets (M7.4) |
| 2026-11-12 | .10 *Pin the filmstrip* and *Pin the rating row* (LOUPE-001.20) |
| 2026-11-11 | .22 show the gesture guide again (UX review L6) |
| 2026-11-13 | .23 text lines up with the section heading (UX L4) |
| 2026-11-15 | .24 *Write decisions to XMP sidecars*, opted into after a dialog (risk review R1) |
| 2026-11-15 | .25 *Clear cache* (ADR 0032) |
| 2026-11-15 | .24 *Off* and *On*; .26 the Versions app and the old values (ADR 0032 PR 6) |
| 2026-11-17 | *Show file names* in the defaults (GRID-004) |
| 2026-11-19 | ADR 0040: the sidecar switch and shared-folder confirmations go, *Clean up orphaned data* for admins (.24, .26 withdrawn; .27, .28 gaps) |
| 2026-11-19 | M8 PR 3: no *XMP sidecars* section (.24, .26 removed; .28 implemented) |
| 2026-11-19 | M8 PR 5: *Clean up orphaned data* for admins (.27 implemented) |
| 2026-11-19 | The *Statistics* section and *Keep statistics* in the defaults (STATS-001) |
| 2026-11-20 | .25 keeps the visual hashes, which every user of a file shares (ADR 0046) |
| 2026-11-22 | .29 library roots (M12 PR 4) |
| 2026-11-22 | .30 the library roots in the settings (ADR 0049, M12 PR 7) |
| 2026-11-22 | .31–.33 the lists in their own keys, the object versioned (ADR 0051) |
| 2026-11-24 | .34 the switch for writing flags to the sidecars, on by default; .28 changed (ADR 0056) |
| 2026-11-25 | .35 the root picker disables roots and their neighbours; the server refuses nested roots |
| 2026-11-25 | .36 pickers offer, and the server accepts, only folders inside a library root |
| 2026-11-28 | .2, .31 the recent job codes `moveJobCodes` as a fourth list (ADR 0063, MOVE-005) |
| 2026-11-30 | .17 five presets, *By day and job* the default; .19 marks a sequence number; .21 the move dialog chooses the template per move (ADR 0064, MOVE-004) |
| 2026-12-03 | .11 saves are serialised, the newest value last (ADR 0058) |
| 2026-12-04 | The scan pages hide folders outside the roots and choose the single root (.37; review 2026-12-02 U9) |
| 2026-12-07 | .38 *Clear cache* and *Clean up orphaned data* are busy until answered (APP-005, #230) |
| 2026-12-08 | *Auto-advance* in the *Cull* view only; *Vi keys* leave `/` to the search (SETTINGS-001.39, ADR 0092) |
| 2026-12-12 | Reject-first: *Flag buttons* chooses the loupe's controls, *Mirror the loupe controls* (.40, .41, gaps; `docs/dev/plans/reject-first-concept.md`) |
| 2026-12-12 | R2: *Flag buttons* chooses the loupe's controls (.40 implemented) |
| 2026-12-12 | R3: *Mirror the loupe controls* (.41 implemented) |
| 2026-12-13 | .42 the folder priority of the duplicates, the list `duplicateFolders` (DUPLICATES-007) |
| 2026-12-18 | .42 removed: the folder priority migrates into the pair rules of *Duplicates* (DUPLICATES-007.8, ADR 0121) |
| 2026-12-17 | .43–.45 the *About* section with *Copy version*, and opening the dialog at a section |
| 2026-12-28 | .46 *About* lists what is new per release; .43 the link to the release notes reads *Every change on GitHub*; .45 scrolls after the dialog took the focus |
