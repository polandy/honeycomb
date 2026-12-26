# DOWNLOAD-001 – Download the selected photos

- Status: implemented
- Area: download
- Origin: honeycomb-305 (owner request 2026-12-09), ADR 0094; honeycomb-431 (iPad, ADR 0109)
- Depends on: GRID-003, LOUPE-001, KEYS-001, SEARCH-005, APP-004

## Purpose

The user downloads the photos they chose: one file as itself, several in one ZIP, however large
the selection, without honeycomb ever changing an original.

## Behaviour

- **Where.** The grid's selection bar has *Download* after *Series…*, so the flags, *Move…* and
  *Delete…* keep the first row when the bar wraps, and a phone shows its icon only; it is one
  button, no menu. The loupe's more menu has *Download this photo*. The bar offers it over
  search results and while the originals are protected, since a download only reads. `D`
  downloads the loupe's photo, else the selection in selection mode, else the focused tile. An
  Immich connection offers no download.
- **What.** A picture's photo files (RAW and JPEG), never its XMP sidecars. The pictures go in
  the order they were chosen.
- **Check, then download.** The trigger turns busy, "Preparing the download…", while
  `POST /api/v1/download/check` counts what is readable and hands out a ticket. Right away the
  page opens `GET /api/v1/download/{ticket}` itself (a top-level navigation, no frame); the
  browser saves the attachment, the page stays, and its own download manager shows the progress.
  This is the path iPadOS Safari and Brave take too (ADR 0109). The trigger stays busy until the
  server reports that it sends the download; only then a toast says what started.
- **The ticket** is 32 random letters and digits, kept with the checked selection in the user's
  Nextcloud session: single-use, the user's own, and able to start its download within 60 s of
  the check. A used, expired, unknown or foreign ticket, files that became unreadable since the
  check, or a failure before the first byte answer `204 No Content`, so the page stays as it is.
  The server keeps each ticket's state, `waiting`, `started`, `unreadable`, `failed` or
  `expired`, for 120 s; `GET /api/v1/download/{ticket}/state` answers `{state}`, and the page
  asks every 500 ms until it is no longer `waiting`, for at most 70 s, after which it counts as
  `expired`. A read that fails is logged and asked again.
- **Leaving the page.** The navigation fires `beforeunload`: while a write is pending, a desktop
  browser may ask once whether to leave; leaving keeps the page and the write, since an
  attachment does not replace the page.
- **One file or one ZIP.** Exactly one readable file is answered as itself, byte for byte, under
  its own name. Two or more are one ZIP named `honeycomb-<n>-photos-<YYYY-MM-DD>.zip` (UTC date,
  `<n>` the pictures with a file in it), streamed one file at a time: stored entries, ZIP64,
  UTF-8 names, each entry's time the file's modification time in UTC.
- **Names in the ZIP** are flat. A picture whose file name is taken, compared without case, gets
  “ (2)”, “ (3)” … before the extension of each of its files, in the order sent, so a pair keeps
  one stem.
- **Left out.** A file id that is missing, not the user's, not a photo (a sidecar too), or not
  readable to the user is left out and counted. So is a file of a share whose sharer turned *Allow
  download* off, as in Nextcloud's own download. Nothing readable answers 404 `image-not-found`.
- **Read-only.** Nothing is written, moved, renamed or deleted; the files' contents and ETags stay
  as they were.
- **Failure while streaming.** A file that vanishes or cannot be opened at its turn is left out;
  one whose read fails ends its entry at the bytes read. Either way the ZIP stays valid and its
  last entry, `download-problems.txt`, names each such file and what happened.
- **Limits.** One request holds at most 60,000 file ids (`Limits::ENTRIES`, a listing's most); no
  size limit, since nothing is held in memory or on disk.

- **The request and the check's answer.** The check takes `pictures`, a list of pictures, each a
  non-empty list of file ids, every id once. It answers `{pictures, files, skipped, bytes,
  ticket}`: the pictures with a readable file, the readable files, the files left out, the
  readable files' size and the ticket that downloads them; a refused check hands out no ticket.
  The download plans the ticket's selection again, so a permission changed since the check
  counts.

**Words:**

| State | Text |
|---|---|
| Busy | Preparing the download… |
| Started | Downloading 12 photos · 240 MB |
| Started, some left out | Downloading 12 photos · 240 MB · 2 files left out: not readable |
| Nothing readable | None of these photos can be read. Nothing was downloaded. |
| Check failed, or the server did not send it | Could not start the download. Nothing was downloaded. Try again. |

## Acceptance criteria

### DOWNLOAD-001.1 – One readable file is answered as itself

- **Given** a selection whose only readable file is `IMG_0001.JPG`
- **When** it is downloaded
- **Then** the answer is that file's bytes, unchanged, as an attachment named `IMG_0001.JPG` with
  the file's MIME type

### DOWNLOAD-001.2 – Several files are one ZIP of exactly the readable selection

- **Given** three readable files in two pictures
- **When** they are downloaded
- **Then** the answer is one ZIP named `honeycomb-2-photos-<date>.zip` whose entries are exactly
  those three files, each byte for byte, and no other entry

### DOWNLOAD-001.3 – A taken name gets a number, per picture

- **Given** `A/IMG_1.JPG` with `A/IMG_1.NEF`, and `B/img_1.jpg`, sent in that order
- **When** they are downloaded
- **Then** the entries are `IMG_1.JPG`, `IMG_1.NEF` and `img_1 (2).jpg`, the same on every run

### DOWNLOAD-001.4 – Unreadable and unknown files are left out and counted

- **Given** a selection with a file the user may not read, a foreign file id and a vanished one
- **When** it is checked and downloaded
- **Then** the check counts them as `skipped`, and the download holds only the readable files

### DOWNLOAD-001.5 – The check counts before the download

- **Given** two pictures of three readable files of 10 bytes each, and one unreadable file
- **When** `POST /api/v1/download/check` runs
- **Then** it answers `{pictures: 2, files: 3, skipped: 1, bytes: 30}`

### DOWNLOAD-001.6 – Nothing readable is not found

- **Given** a selection of which no file is readable
- **When** it is checked or downloaded
- **Then** the answer is 404 with the error `image-not-found`, and no file is sent

### DOWNLOAD-001.7 – A malformed request is refused

- **Given** `pictures` that is no list, holds an empty picture, a non-positive id, an id twice, or
  more than 60,000 ids
- **When** it is checked or downloaded
- **Then** the answer is 400 with the error `request` and its reason, and no file is opened

### DOWNLOAD-001.8 – The originals stay as they were

- **Given** a selection downloaded as a ZIP and as a single file
- **When** the download ends
- **Then** every file's checksum is the same as before, and no file was opened for writing,
  moved, renamed or deleted; it works while the originals are protected

### DOWNLOAD-001.9 – A file that fails while streaming is named in the ZIP

- **Given** a ZIP download in which one file vanishes before its turn and another's read fails
  halfway
- **When** the download ends
- **Then** the ZIP is valid, the vanished file has no entry, the other ends at the bytes read,
  and the last entry `download-problems.txt` names both and what happened

### DOWNLOAD-001.10 – One file open at a time

- **Given** a ZIP download of many files
- **When** it streams
- **Then** at most one file is open at any moment, so the size of the selection costs no memory

### DOWNLOAD-001.11 – Logged-in users only, with the CSRF check or the ticket

- **Given** no logged-in user
- **When** the check, the download or the ticket's state is called
- **Then** nothing is read: the check and the state answer 401, the download 204; the check and
  the state keep Nextcloud's CSRF check, the download is a GET without it, guarded by its ticket

### DOWNLOAD-001.12 – The selection bar's Download

- **Given** selection mode in a folder, over search results, or with the originals protected
- **When** the action bar renders
- **Then** *Download* follows *Series…*, named *Download* even where it shows only its icon, and
  starts the download on one click, without a menu; with nothing selected it is disabled

### DOWNLOAD-001.13 – The loupe's Download

- **Given** the loupe on a folder's photo
- **When** the user opens its more menu
- **Then** it offers *Download this photo*, one entry; an Immich photo does not offer it

### DOWNLOAD-001.14 – D

- **Given** the loupe, selection mode with photos selected, or a focused tile
- **When** the user presses `D`
- **Then** the loupe's photo, else the selection, else the focused photo is downloaded; the
  shortcut sheet lists `D`, and `Shift+D` downloads nothing

### DOWNLOAD-001.15 – What the user sees

- **Given** a download is chosen
- **When** the check runs and answers
- **Then** the trigger shows "Preparing the download…" from the first frame and cannot be pressed
  again (in the loupe's more menu its entry shows it, disabled); then a toast says
  "Downloading 12 photos · 240 MB", with "· 2 files left out: not readable" when the check left
  files out; with nothing readable an error toast says so and no download starts; a failed
  check shows the error toast "Could not start the download. Nothing was downloaded. Try again."

### DOWNLOAD-001.16 – Sidecars are never sent

- **Given** a picture with an XMP sidecar
- **When** it is downloaded, or a request names the sidecar's file id
- **Then** only the photo files are sent; a requested sidecar is left out and counted, and no
  trigger offers a choice to add sidecars

### DOWNLOAD-001.17 – In the browser

- **Given** one JPEG selected in a folder, and then two photos selected across two folders
- **When** the user chooses *Download*
- **Then** the browser saves the JPEG with its original bytes, and then one ZIP whose entries are
  the two photos

### DOWNLOAD-001.18 – A ticket the page opens, on iPadOS too

- **Given** three photos selected in the grid, or one, in Chromium, desktop WebKit or
  WebKit on an iPad
- **When** the user presses *Download*
- **Then** the check's ticket is opened as a top-level `GET`, the browser fires exactly one
  download (the ZIP, or the photo itself), the page and the selection stay, and the toast
  "Downloading 3 photos · …" appears only after the server reported `started`; a ticket that is
  used, expired (60 s), unknown or another user's answers 204 and sends nothing; files gone since
  the check answer 204 and the state `unreadable`, which shows "None of these photos can be
  read."; a failure before the first byte answers 204 and the state `failed`; `unreadable`,
  `failed`, `expired` or no answer within 70 s shows the error toast, never "started"

### DOWNLOAD-001.19 – A share without download

- **Given** a selection with files of a share whose sharer turned *Allow download* off
- **When** it is checked and downloaded
- **Then** those files are left out and counted as `skipped`; a selection of only such files answers
  404 `image-not-found` and sends nothing

## Decisions

Taken for honeycomb-305 (ADR 0094):

- **Sidecars are never downloaded** (owner, 2026-12-09): a download carries only the photo
  files; no option, no second entry, no `Shift+D`.
- **An own streaming endpoint**, not Nextcloud's multi-file download, which packs one folder
  only and opens every file first.
- **No size limit**, only the request's 60,000 file ids; the toast names the size, the browser
  shows the progress. A failure after the first byte is named inside the ZIP.
- **Immich photos are not downloaded**; their originals live in Immich.

Taken for honeycomb-431 (ADR 0109):

- **A ticket the page opens as a top-level GET**, not a form posted into a hidden frame, which
  iOS WebKit drops; a failure answers 204, so the page stays; the toast waits for the server's
  `started`. Playwright's WebKit is the Linux port and saves downloads from frames, so the e2e
  proves the new path in every browser but cannot show the old fault.

## Out of scope

Downloading a whole folder (the Files app does that), compression, keeping the folder structure
inside the ZIP, Immich originals.

## History

| Date | Change |
|---|---|
| 2026-12-09 | Written for honeycomb-305: download one file or a streamed ZIP (ADR 0094) |
| 2026-12-09 | The owner ruled out sidecars: one *Download* button, `D` only (.12–.16) |
| 2026-12-15 | honeycomb-431: iPadOS saved nothing; a ticket the page opens, "started" on the server's word (.18, ADR 0109) |
| 2026-12-26 | Files of a share without download are left out (.19) |
