# APP-004 – API conventions: error body and cursor

- Status: implemented
- Area: app
- Origin: architecture report A8 of 2026-11-22, ADR 0052
- Depends on: APP-001

## Purpose

Every route of the internal API fails and pages the same way, so the browser has one error reader
and one paging loop.

## Behaviour

- A failure of an `/apps/honeycomb/api/v1` route answers its HTTP status with the body
  `{"error": "<code>"}`. The codes: `unauthorized` (`401`), `request` (`400`), `folder-not-found`,
  `image-not-found` and `job-not-found` (`404`), `folder-not-readable`, `folder-not-writable` and
  `image-not-readable` (`403`), `protected` (`403`, ADR 0079), `trash-bin-disabled`,
  `folder-exists`, `job-running` and `busy` (`409`; `busy` is a look-up turned away for now,
  DUPLICATES-009), `too-large` (`413`), `quota` (`507`, MOVE-006), and
  for an export `name` and `not-a-jpeg` (`400`, EDIT-008), which name no `reason`, and
  `pairs-with-raw` (`409`, EDIT-008.18). A route
  may add fields; the Immich routes keep their own codes (IMMICH-001) and add `scope` to a `403`.
- A paginated route takes `cursor` and answers `nextCursor`, `null` after the last page. The
  client hands `nextCursor` back as `cursor` and never reads inside it. No `cursor` asks for the
  first page.
- A `400` also names what was malformed: `{"error": "request", "reason": "<reason>"}`, the reason
  one of `not-an-object`, `not-a-list`, `too-many`, `bad-file-id`, `bad-etag`, `duplicate`,
  `conflict`, `bad-value`, `bad-path`, `bad-cursor`, `too-large`, `unknown-name`, `not-xmp`,
  `not-a-photo` (ADR 0057), `locked` (a pair with a selection or slideshow folder, ADR 0121).
- The browser tells the trash bin is off by the code `trash-bin-disabled`, not by the status alone.
- The search route (SEARCH-004) pages by the same cursor and adds `unreadable` to each page.

## Acceptance criteria

### APP-004.1 – A failure answers its code

- **Given** a route that fails with a vanished folder, an unreadable image, a malformed request or
  an off trash bin
- **When** it answers
- **Then** the body is `{"error": "folder-not-found"}`, `{"error": "image-not-readable"}`,
  `{"error": "request"}` or `{"error": "trash-bin-disabled"}` with the status `404`, `403`, `400` or
  `409`

### APP-004.2 – No user answers 401 with its code

- **Given** a request without a logged-in user
- **When** a route is called
- **Then** the answer is `401` with `{"error": "unauthorized"}` and the handler does not run

### APP-004.3 – A page names its next cursor

- **Given** the missing hashes, the orphaned sidecars and the library folders
- **When** one page is asked with `cursor` and more follow
- **Then** the answer holds `nextCursor`, and `nextCursor` is `null` after the last page

### APP-004.4 – The browser reads the code

- **Given** a move or trash answer `409` with `{"error": "trash-bin-disabled"}`
- **When** the browser reads it
- **Then** it raises the trash bin error; a `409` with another code is passed on unchanged

### APP-004.5 – A malformed request names its reason

- **Given** a request with a list too long, a file id given twice, a path with `..` or any other
  malformed part
- **When** the route answers
- **Then** the body is `{"error": "request", "reason": "too-many"}`, `"duplicate"`, `"bad-path"` or
  the reason of that part, with the status `400`

### APP-004.6 – The browser reads the reason

- **Given** a `400` answer with a `reason`
- **When** the browser reads it
- **Then** `errorReasonOf` gives the reason, `null` for an answer without one, and a move that fails
  with `bad-path` or `conflict` says so instead of the general text

### APP-004.7 – A storage failure answers its code

- **Given** a route whose storage fails with a generic file error, an invalid path, an
  unavailable storage, a refusal or a lock
- **When** it answers
- **Then** the body is `{"error": "storage"}` with status `500`, the failure is logged, and its
  text never reaches the browser; any other exception stays a server error

### APP-004.8 – Protected originals answer their code

- **Given** a route the switch `protect_originals` refuses (ADR 0079)
- **When** it answers
- **Then** the body is `{"error": "protected"}` with status `403`, and nothing is logged

### APP-004.9 – Only `yes` protects the originals

- **Given** the app config value `honeycomb` / `protect_originals`
- **When** a request reads it
- **Then** only `yes` turns the switch on; `no`, an empty value, `true`, any other value or a
  missing key leave it off; a value that cannot be read turns it on and logs one error per request

### APP-004.10 – Every path in a request follows one rule

- **Given** a request path (a file path, a folder path, a folder set or a new sidecar's path)
- **When** it is empty, not text or not UTF-8, longer than 4,000 bytes, has a segment over 250 bytes,
  an empty, `.` or `..` segment, a trailing slash, a backslash, NUL or another control character
- **Then** the route answers `400` with `{"error": "request", "reason": "bad-path"}`; `a..b`,
  a trailing dot, spaces, Unicode and a literal `%2e%2e` are names and pass

### APP-004.11 – An unexpected error answers `internal` with a reference

- **Given** a route that fails with an exception or an `Error` no other criterion names
- **When** it answers
- **Then** the body is `{"error": "internal", "ref": "<8 hex characters>"}` with status `500`, nothing
  else, and the failure is logged at `error` level with the exception, the route name and the same
  reference; a logger that fails does not change the answer, and Nextcloud's own control-flow
  exceptions (not logged in, CSRF, OCS) are rethrown

### APP-004.12 – The browser shows the reference

- **Given** an `internal` answer the browser did not handle itself
- **When** the failure toast shows
- **Then** it adds *Reference: <ref>* as secondary text, so a user can quote it to the admin; any other
  error shows none

### APP-004.13 – A browser error is written to the server log

- **Given** a logged-in user and the route `POST /api/v1/client-errors` with the body `{"name",
  "message", "stack", "version", "count"}`
- **When** the user sends a report
- **Then** the answer is `204` without a body, and one `warning` line `honeycomb client error` is
  logged with the data `userId`, `errorName`, `errorMessage`, `stack`, `appVersion` and `count`
  (renamed where Nextcloud's log has its own key), `message` and `stack` scrubbed as APP-004.14
  says; nothing is stored in the database. The route needs no admin and allows 10 requests a
  minute per user; more answer `429`

### APP-004.14 – The report reaches the log without a user path or query

- **Given** a `message` or `stack` holding a URL, a URL query, a fragment, a relative URL, a
  quoted or unquoted file path of the user (`/Photos/Trip/IMG_1.jpg`, `Photos/A B/x.jpg` in quotes,
  `C:\Users\x`) or a script URL of the app
- **When** it is logged
- **Then** each URL becomes `<url>`, each path `<path>` and each query `<query>`, except a script of
  the app, which keeps only `honeycomb/js/<file>` and its line and column; the other text stays

### APP-004.15 – The switch `client_error_log` turns the route off

- **Given** the app config value `honeycomb` / `client_error_log`
- **When** a report is sent
- **Then** with `no`, or a value that cannot be read, the route answers `204` and logs nothing,
  and the page data tells the browser not to report; a missing key, `yes` or any other value logs

### APP-004.16 – A malformed report is refused

- **Given** a report with a field missing or of the wrong type (a number for a text, a text or a
  fraction for `count`, a `count` below 1), or a text over its limit: `name` 100, `message` 500,
  `stack` 4,000, `version` 20 characters
- **When** it is sent
- **Then** the route answers `400` with `{"error": "request", "reason": "bad-value"}` or `"too-large"`,
  and nothing is logged

### APP-004.17 – The search pages by the same cursor

- **Given** the search route (SEARCH-004)
- **When** the client follows `nextCursor` and then sends a cursor it changed
- **Then** every page answers `nextCursor`, `null` after the last, and the changed cursor answers `400`
  `{"error": "request", "reason": "bad-cursor"}`

## History

| Date | Change |
|---|---|
| 2026-11-22 | Created from ADR 0052. |
| 2026-11-24 | A `400` names its reason (ADR 0057). |
| 2026-12-04 | A storage failure answers `{"error": "storage"}` (APP-004.7, review 2026-12-02 B7) |
| 2026-12-05 | `too-large` (`413`) for a listing over the listed file limit (LISTING-001.21) |
| 2026-12-05 | `protected` (`403`) and the switch `protect_originals` (APP-004.8, .9, ADR 0079) |
| 2026-12-07 | One path rule for every request path (APP-004.10) |
| 2026-12-07 | An unexpected error answers `{"error": "internal", "ref"}` (APP-004.11, .12, arch review H22) |
| 2026-12-07 | Browser errors reach the server log through `/api/v1/client-errors` (APP-004.13–.16, ADR 0087, arch review H42) |
| 2026-12-08 | The search route pages by the same cursor (APP-004.17, ADR 0092) |
| 2026-12-18 | The reason `locked` for a folder pair handled in *Selection folders* (ADR 0121) |
| 2026-12-25 | `name` and `not-a-jpeg` (`400`) of the export route (EDIT-008.14, task T26) |
| 2026-12-26 | `pairs-with-raw` (`409`) of the export route (EDIT-008.18) |
| 2026-12-26 | `busy` (`409`) for a look-up of copies turned away for now (DUPLICATES-009.15) |
