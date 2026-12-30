# LOUPE-003 – View state

- Status: implemented
- Area: loupe
- Origin: owner review 2026-11-10, ADR 0019
- Depends on: LOUPE-001

## Purpose

Keeps whether the loupe's info panel is open and whether the gesture guide, the first-series
hint and the first-reject hint were dismissed per user on the server, so all follow the user to
every device and browser.

## Behaviour

The view state is five booleans and one year per user behind `GET` and
`PUT /apps/honeycomb/api/v1/view-state`: `info_panel_open`, `gesture_guide_seen`,
`series_hint_seen`, `reject_hint_seen`, `xmp_setup_seen` (XMP-003.50) and `year_review_hint_closed`,
the year (1970 to 9999)
whose year-in-review hint the user closed (STATS-001.26), each `null` while it was never
stored. `immich_filters` keeps the Immich filters per connection (IMMICH-002.32), an object of
connection ids, `null` while never stored. A write names only the keys it changes, and for
`immich_filters` only the connections it changes. `browse_position` keeps the Browse position
(BROWSE-004): `path` (the folder, at most 4096 bytes), `subfolders` and `fileId` (the focused
photo, `null` for none); a write replaces it whole, and a write of `null` clears it.
`edit_copy_selection` keeps which settings *Copy settings* checks (EDIT-006.1), a boolean per
setting id, replaced whole and cleared by `null`. `info_overlay` keeps what the info overlay shows
(EDIT-009): `off`, `histogram` or `details`. `export_folder` keeps the folder of the last export
(EDIT-008.15), a path of at most 4096 bytes, cleared by `null`. `whats_new_seen` keeps the version
whose news the user saw last (APP-007). The info
panel's width and the Nextcloud navigation toggle stay in browser storage (LOUPE-001), since they
depend on the device's screen.

The app reads the view state once when it starts. Until the answer arrives none of the gesture
guide, the first-series hint and the first-reject hint shows; without a stored value the info panel
is closed and the three are not seen. A value an older version left in browser storage is taken
over once.

## Acceptance criteria

### LOUPE-003.1 – Read

- **Given** a user with some, all or none of the keys stored
- **When** the client reads the view state
- **Then** the answer is `{"viewState": {"info_panel_open": …, "gesture_guide_seen": …,
  "series_hint_seen": …, "reject_hint_seen": …, "year_review_hint_closed": …}}` with each stored
  boolean or year, `null` for a key never stored

### LOUPE-003.2 – Write only the keys given

- **Given** a view state object with one or more of the keys, each a boolean
- **When** the client writes it
- **Then** only those keys are stored, the others keep their values, and the answer is the full view
  state as a read returns it

### LOUPE-003.3 – Refused writes

- **Given** a view state that is not an object, is empty, has an unknown key, a value that is
  not a boolean, or a `year_review_hint_closed` that is not a whole year from 1970 to 9999
- **When** the client writes it
- **Then** the answer is `400` with `{"error": "request"}` and nothing is stored

### LOUPE-003.4 – Logged-in users only, with the CSRF check

- **Given** the routes
- **When** they are called without a user
- **Then** the answer is `401` and nothing is read or written; both routes are open to every user
  and keep Nextcloud's CSRF check

### LOUPE-003.5 – Read once, no guide before the answer

- **Given** the app starts
- **When** the view state is still being read, or has been read
- **Then** none of the gesture guide, the first-series hint and the first-reject hint shows until
  the answer arrives; then the loupe takes each stored value, anything but a boolean counts as not
  stored, and without one the info panel is closed and the three hints show

### LOUPE-003.6 – A change applies at once and writes one key

- **Given** the loupe
- **When** the user opens or closes the info side panel (the bottom sheet writes nothing,
  LOUPE-001.50), presses *Got it* in the gesture guide, or
  presses *Show the gesture guide* in the settings (SETTINGS-001.22), or dismisses the
  first-series hint (LOUPE-001.26)
- **Then** the change applies at once and only that key is written

### LOUPE-003.7 – Taking over values from browser storage

- **Given** `honeycomb.infoOpen` or `honeycomb.gestureGuideSeen` is `true` or `false` in browser
  storage
- **When** the view state is read and the server has never stored that key
- **Then** the local value applies, is written once, and the local key is removed after that
  write succeeded; beside a stored value the local key is removed and the stored value applies;
  with nothing to take over nothing is written

### LOUPE-003.8 – Reading or writing fails

- **Given** the view state could not be read, or a write fails
- **When** the loupe opens, or the user changes the info side panel or dismisses the guide
- **Then** a failed read takes the values left in browser storage, or the defaults, and neither
  writes nor removes them; a failed write keeps the change for this visit and the local values;
  both are logged without a message to the user

### LOUPE-003.9 – The first-reject hint

- **Given** the user has never been told that rejected photos are hidden
- **When** a change rejects photos (a flag, *Pick this, reject the rest* or a series reduction)
- **Then** its toast adds "Rejected photos are hidden; show them with the Rejected filter." and
  stays longer, `reject_hint_seen` is written, and no later change says it again, on any device;
  until the view state is read the hint does not show; a failed write is logged and the hint
  shows again next visit

## Out of scope

The info panel, the gesture guide, the first-series hint and the browser-stored width and navigation
toggle themselves: LOUPE-001. The settings: SETTINGS-001.

## History

| Date | Change |
|---|---|
| 2026-11-10 | Written and implemented from the owner review of 2026-11-10 (ADR 0019) |
| 2026-11-14 | `series_hint_seen` for the first-series hint (series concept step 11) |
| 2026-11-20 | `year_review_hint_closed` for the year-in-review hint (STATS-001.26, .48) |
| 2026-12-02 | `xmp_setup_seen` for the digiKam setup note (XMP-003.50) |
| 2026-11-24 | `reject_hint_seen` for the first-reject hint (LOUPE-003.9) |
| 2026-12-09 | A write of `browse_position: null` clears the Browse position (LOUPE-003.11) |
| 2026-12-24 | `edit_copy_selection` for the settings to copy (LOUPE-003.12, EDIT-006, task T16) |
| 2026-12-25 | `info_overlay` for the state of the info overlay (LOUPE-003.13, EDIT-009, task T30) |
| 2026-12-25 | `export_folder` for the folder of the last export (LOUPE-003.14, EDIT-008.15, task T26) |
| 2026-12-28 | `whats_new_seen` for the version whose news was seen (LOUPE-003.15, APP-007) |
| 2026-11-22 | The four keys are snake_case, like every other stored key (no read of the old names: no production install yet) |

### LOUPE-003.10 – Immich filters per connection

- **Given** stored filters for connection `a`
- **When** the client writes `{"immich_filters": {"b": {…}}}`
- **Then** `b`'s filters are stored beside `a`'s and a read answers both; a write whose
  `immich_filters` is not an object of connection ids (as in the connections file: 1 to 64 lower-case
  letters, digits and hyphens, so `0` is an id too) with object values of
  at most 4,096 bytes as JSON, or that would keep more than 50 connections, is refused with
  `400` `request`

### LOUPE-003.11 – Clearing the Browse position

- **Given** a stored Browse position, or none
- **When** the client writes `{"browse_position": null}`
- **Then** the Browse position is removed, the other keys keep their values, and the answer's
  `browse_position` is `null`; any other value that is not a Browse position is still refused with
  `400` `request`

### LOUPE-003.12 – The settings to copy

- **Given** a stored choice of settings to copy, or none
- **When** the client writes `{"edit_copy_selection": {"exposure": true, "crop": false}}` or
  `{"edit_copy_selection": null}`
- **Then** the choice is replaced whole, or removed, the other keys keep their values, and the
  answer has it as stored; a value that is not an object of 1 to 60 setting ids (a lower-case letter,
  then up to 39 letters, digits or hyphens) with boolean values is refused with `400` `request`, and
  nothing is stored

### LOUPE-003.13 – The state of the info overlay

- **Given** a stored state of the info overlay, or none
- **When** the client writes `{"info_overlay": "off"}`, `"histogram"` or `"details"`
- **Then** the state is stored, the other keys keep their values, and a read answers it; any other
  value, `null` too, is refused with `400` `request` and nothing is stored; the client reads a value
  it does not know as `off`

### LOUPE-003.14 – The folder of the last export

- **Given** a stored folder of the last export, or none
- **When** the client writes `{"export_folder": "/Photos/Copies"}` or `{"export_folder": null}`
- **Then** the path is stored or cleared, the other keys keep their values, and a read answers it;
  anything but a text of 1 to 4096 bytes or `null` is refused with `400` `request` and nothing is
  stored; the client reads anything but an absolute path as none

### LOUPE-003.15 – The version whose news was seen

- **Given** a user
- **When** the client writes `{"whats_new_seen": "0.23.0"}`
- **Then** it is stored, the other keys keep their values, and a read answers it, `null` while never
  stored; anything but three numbers of at most six digits without leading zeros, `null` included, is
  refused with `400` `request` and nothing is stored
