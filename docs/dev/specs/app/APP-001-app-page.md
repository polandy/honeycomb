# APP-001 – App page and navigation

- Status: implemented
- Area: app
- Origin: plan.md M1.1, M2.1, Translations, Target versions, Shared UI components; ADR 0007
- Depends on: LISTING-003

## Purpose

honeycomb is a Nextcloud app with one cull page and three pages of their own: *Similarity*,
*Statistics* and *Orphaned sidecars*, of which *Similarity* and *Orphaned sidecars* are views
inside the app. A user reaches it from Nextcloud's navigation and starts on
*Folders*; every page shares one layout with the honeycomb navigation beside it.

## Behaviour

The app installs on Nextcloud 35 with PHP 8.3 or later and adds a *honeycomb* entry to the
navigation. The entry opens the app's page for the logged-in user. The page starts on *Folders*
(FOLDERS-007), or on the library setup while the user has no library root; the folder picker
opens only from the navigation. Every
text the user reads comes from the translation catalogue (`t()`), except names taken from the
user's files. Every modal panel (a confirm dialog, the folder picker, the series compare, the
keyboard shortcuts and every other dialog) is one shared component, `ModalPanel`, so they all close
alike: by the close button, `Esc` and a click or tap on the backdrop, unless the panel is busy and
says so; the focus stays inside while it is open and returns to its opener after, and the page
behind it neither scrolls nor takes input. On a phone, below 520 px, every modal panel but the
full-screen series compare is a bottom sheet: full width, at the bottom edge, rounded at the top
only, its footer clear of the home indicator. When the
browser asks for reduced motion, a dialog opens and closes without a fade or a zoom, which
`NcModal` would otherwise play.

Every page is built from the one app layout, which always holds the honeycomb navigation and its
toggle, so no page can leave it out. The navigation holds *Folders*, *Folder*, the pages of their
own, the recent folder sets and *Settings*; it starts closed below 1280 px, where the grid needs
the room. On a page of its own, the page's entry is marked current, and *Folders*, *Folder*, a
recent folder set and *Settings* open the cull page there: *Folders*, the folder picker, the folder
set at its position (DECISIONS-002.17) or the settings. Once the user opens or closes the
navigation with Nextcloud's toggle, the app keeps that choice in the browser for that Nextcloud
user and starts every page with it on every width. Below 1024 px Nextcloud shows the navigation
over the page as a drawer and closes it itself; there the app neither applies nor remembers a
choice. The loupe and the series viewer cover the page and show the navigation with their own
toggle (LOUPE-001.14).

Some work runs as a background job: it goes on while the user culls and shows in the navigation.
A job has a kind, and there is at most one job of each kind; jobs of different kinds run side by
side (a Similarity run, SERIES-004, beside an orphaned-sidecar job). Above *Settings* the
navigation shows *Background jobs* once a job has started: a spinner and the count of running
jobs while one runs, and, on desktop, a popover with a row per job: its title, photos done of
total with a bar, a detail, *Pause* or *Resume*, *Stop*, *Open*, and *Dismiss* once it ended. A
finished or stopped job stays until dismissed. On a phone the rows show in the drawer itself, and
the navigation toggle has a dot while a job runs. A job that failed and can go on from its place
offers *Resume* beside *Dismiss*. A job runs in the browser unless its own spec says it runs on the
server (SELFOLDERS-002, XMP-009): leaving honeycomb stops a browser job, and the next open shows it
as stopped with an offer to resume (SERIES-004.35); a server job goes on.
*Statistics* is a page of its own, so going there leaves honeycomb in this sense and ends a running
job the same way. A job's folder choice is kept in browser storage, not on the server.

Every route that writes is limited to 600 requests a minute per user, the visual hash save to
300 (SERIES-003.23); Nextcloud answers a request beyond the limit `429` without running it
(ADR 0031). The routes that only read are not limited.

Each page loads its script by the name the build gave it, which carries a hash of its content
(ADR 0033), so a new build reaches the browser on the next page load even when the app version
stays the same.

- **Browse (ADR 0092).** The navigation lists *Folders* (the start), the view entries *Browse* and
  *Cull* (BROWSE-002) and the action *Folder* (the folder picker, drawn with a border), then the
  pages, *Recent*, *Background jobs* and *Settings*. While the originals are protected (APP-001.29)
  *Delete*, *Move…* and *Remove RAWs* are disabled there and in *Cull*, and deciding stays.

## Acceptance criteria

### APP-001.1 – The navigation opens the app page

- **Given** honeycomb is installed
- **When** a logged-in user opens its navigation entry, the app's root URL
- **Then** Nextcloud renders honeycomb's main template for that user

### APP-001.2 – Nextcloud 35 and PHP 8.3 only

- **Given** the app's `info.xml`
- **When** Nextcloud checks its requirements
- **Then** it accepts Nextcloud 35 only and PHP 8.3 or later

### APP-001.3 – Start without library roots

- **Given** a user without a library root
- **When** the app page opens
- **Then** it shows the library setup, *Where is your library?* (FOLDERS-007.2), and the folder
  picker stays closed

### APP-001.4 – Every text is translatable

- **Given** any screen of the app
- **When** it renders
- **Then** every text it shows comes from the translation catalogue, except names of folders and
  files

### APP-001.5 – An unexpected error is logged

- **Given** the app is running
- **When** an error reaches Vue that no component handles
- **Then** it is logged as an error together with its cause

### APP-001.6 – A dialog is a bottom sheet on a phone

- **Given** a screen at most 520 px wide
- **When** a modal panel opens, e.g. the folder picker or the keyboard shortcuts
- **Then** it spans the full width, rests on the bottom edge, leaves at least 24 px above it and
  has rounded top corners only

### APP-001.7 – The navigation starts closed below 1280 px

- **Given** a user who has never opened or closed the navigation in this browser
- **When** the app page opens on a screen at least 1024 px wide
- **Then** the navigation is open from 1280 px on and closed below; below 1024 px Nextcloud
  decides alone

### APP-001.8 – The navigation remembers the user's choice

- **Given** a screen at least 1024 px wide
- **When** the user opens or closes the navigation with its toggle and later opens the app page
  again
- **Then** the navigation starts as the user left it, on every page and at any width from 1024 px
  on; a choice made below 1024 px is not remembered; the choice is kept per Nextcloud user, so
  another user in the same browser starts with their own, and a choice an older version kept for
  the browser applies until the user makes one

### APP-001.9 – Every write route is limited per user

- **Given** a route that writes: a save, the move or the trash
- **When** one user sends it more than 600 times within a minute (300 for the visual hash save)
- **Then** Nextcloud answers the further requests `429` and runs none of them

### APP-001.10 – A new build reaches the browser

- **Given** a build of honeycomb, deployed with the same app version as the one before
- **When** a user opens the app page or the similarity page
- **Then** the page loads its script by the content-hashed name the build wrote, so the
  browser fetches the new script instead of a cached one; without a build the page fails loud

### APP-001.11 – The navigation toggle sits in the toolbar row

- **Given** the grid with its toolbar, from an iPad width on, the navigation open or closed
- **Then** exactly one toggle shows, centred vertically in the toolbar row, with no toolbar
  control under it; hovering it keeps it fully opaque and tints its background

### APP-001.12 – A dialog closed while it opens logs no error

- **Given** a dialog that is taken away before its opening fade has ended, such as the folder
  picker confirmed at once, or the series compare opened from the toolbar, the `n` key or a series
  badge right after
- **Then** its focus trap is skipped and nothing is logged as an error; any other error is still
  logged as one (APP-001.5)

### APP-001.13 – An error toast stays until it is closed

- **Given** a toast that reports a failure, such as *Could not save the settings*, *Could not
  clear the cache.*, *Could not move the photos* or *Not changed: read only*
- **When** the user looks away and back, however long it takes
- **Then** the toast is still there, announced by a screen reader at once, with a *Close* button;
  another toast replaces it; a toast that reports success keeps its timer and is announced
  politely; both are announced through two live regions that stay in the page (`role="alert"` and
  `role="status"`) and only change their text

### APP-001.14 – A toast's details open in a dialog

- **Given** a toast with *Details*, such as *Picked 7 photos; 3 photos not changed: read only*
- **When** the user chooses *Details*, by touch or with the keyboard
- **Then** the toast closes and a dialog lists the toast's message and each detail, one per line,
  with *Close*; the dialog traps the focus and `Esc` closes it

### APP-001.15 – No serious accessibility fault, light or dark

- **Given** the real app in the light and in the dark theme
- **When** the grid, folder tree, settings, selection, *Move…*, ⋯ menu, reject review, *Delete…*,
  loupe, gesture guide, series compare and series viewer are open
- **Then** an axe-core scan (WCAG 2.2 A and AA rules, ADR 0073) finds no fault rated *moderate*,
  *serious* or *critical*, contrast included; a known fault is excluded only by its rule and
  element, each with a `TODO.md` item; the same scan fails any visible text under 12 px

### APP-001.16 – Escape closes a dialog from a switch or a checkbox

- **Given** a confirm dialog that can be cancelled, such as the folder picker, with the focus on a
  switch, checkbox or radio button in it, as after it opens with *Include subfolders* first
- **When** the user presses *Escape*
- **Then** the dialog closes as by *Cancel*; a dialog without *Cancel* stays open, and in a text
  field *Escape* stays the field's
- **Given** the *Cull finished* card, which has no *Cancel* but is closable
- **When** the user presses *Escape*
- **Then** it closes as by *Close*

### APP-001.17 – A dialog opens without motion when the browser asks for less

- **Given** the browser asks for reduced motion
- **When** a dialog opens, such as the folder picker on the empty state
- **Then** neither the dialog nor anything in it plays a transition or an animation; it stands
  at its place from its first frame

### APP-001.18 – Every toast can be dismissed

- **Given** any toast, one that reports success or a failure
- **When** the user presses its *Close* button, or swipes it sideways by at least 60 px on a touch
  screen
- **Then** the toast goes at once; a shorter or mostly vertical move keeps it, and a toast the
  focus or a press holds keeps its timer stopped

### APP-001.19 – A toast can stay longer

- **Given** a toast shown with its own duration, such as the 8 s of *Marked ⟨folder⟩ done*
  (FOLDERS-008.3)
- **When** the user neither holds nor dismisses it
- **Then** it goes after that duration; every other success toast goes after 5.2 s, and after a
  hold it runs its own full duration again

### APP-001.20 – The gesture guide and the tag entry are modal

- **Given** the gesture guide or the tag entry open
- **When** the user presses `Tab`, `Shift+Tab` or `Esc`, or a screen reader walks the page
- **Then** each is a `ModalPanel` (APP-001.23, .24): the dialog is marked modal and the focus stays
  inside it and wraps from its last control to its first and back; `Esc`, its close button and the
  backdrop close it (the guide as *Got it*) and the page behind does not scroll; once it is gone
  the focus is back on the control that opened it

### APP-001.21 – The page opts in to the whole screen and keeps its controls clear of the cutouts

- **Given** the app page on a device with a camera cutout, a status bar or a home indicator
- **When** the page loads
- **Then** its viewport says `viewport-fit=cover` (added to Nextcloud's, once, whatever it already
  says), and the page and the loupe pad their edges with `env(safe-area-inset-*)`, so the
  loupe's background runs under the bars while no control lies under them

### APP-001.22 – Every page has one title row that clears the navigation toggle

- **Given** a page of the app with a title: the library setup and the *Library* or a root's folder
  list; the grid's and the Immich grid's toolbars keep their own row (APP-001.11)
- **When** the toggle floats over the content: with the navigation closed, or open beside the
  content, where the toggle sits on the content's left edge, as on a tablet in landscape
- **Then** the title row is as tall as the toolbar row and its left padding keeps the title clear
  of the toggle, so their boxes do not overlap; where the toggle fits in the margin beside the
  centred row the title keeps the row's own padding, flush with the content below

### APP-001.23 – Every modal panel closes by its close button, Esc and the backdrop

- **Given** a modal panel open on a desktop, a tablet or a phone, such as the folder picker on
  its first opening, a confirm dialog, the keyboard shortcuts or a toast's details
- **When** the user chooses its close button, presses `Esc` or clicks or taps the backdrop beside
  it
- **Then** it closes as by *Cancel* and the focus is back on the control that opened it; the
  `Esc` that closes it acts on nothing behind it, e.g. a selection stays; a click inside the
  panel, and a panel that cannot be closed while it works (e.g. a running send), stays open with
  no close button

### APP-001.24 – A modal panel is modal and holds the page still

- **Given** a modal panel open
- **When** the user presses `Tab` past its last control or scrolls over the backdrop
- **Then** it is a `dialog` marked `aria-modal` and named by its title, the focus wraps inside it,
  and the page behind does not scroll and stays where it was, so on a 390 px phone the
  Nextcloud header keeps its top offset; once the last panel closes the page scrolls as before; a toast
  shown meanwhile sits at the top on a phone, clear of the sheet's *Close* and its lines

### APP-001.25 – Every page has the navigation

- **Given** any page of the app: the cull page with *Folders*, the library setup, the grid or
  Immich, and the pages and views *Similarity*, *Statistics* and *Orphaned sidecars*
- **When** it renders, on a phone, an iPad or a desktop
- **Then** it shows the honeycomb navigation with its toggle; the toggle opens and closes it,
  beside the page from 1024 px on and as a drawer over the page below; on a page of its own the
  page's entry is marked current

### APP-001.26 – A page of its own opens the cull page from the navigation

- **Given** a page of its own with the navigation open
- **When** the user picks *Folders*, *Folder*, a recent folder set or *Settings*
- **Then** the cull page opens on *Folders*, with the folder picker open, at the folder set's
  position or with the settings open; the address it opened with is then replaced by the cull's
  own (DECISIONS-002.17)

### APP-001.27 – The cull page marks when it is settled

- **Given** the cull page opening
- **When** its stored settings and, where they ask for it, the Immich offer have answered, so the
  start has decided between *Folders* and Immich (IMMICH-001.22); no folder set is still being
  listed; and the decided count is final or known to stay unknown (DECISIONS-002.26): the first
  read of the folder rows has answered or failed, and every sidecar and embedded XMP whose cache
  row does not state its decision is read (XMP-006.7); a read for the edit alone does not count
  (XMP-006.15)
- **Then** its root carries `data-settled`, before that it does not, and it loses it again while a
  folder set is listed or its count is read; the browser tests wait for it, bounded by the test's
  timeout, like the statistics page's own

### APP-001.28 – A folder set that cannot be listed shows an error state

- **Given** no cull is open and the listing of a folder set fails, from the address, the *Folders*
  screen or *Recent*
- **When** the request answers an error or does not answer
- **Then** the page shows *Could not open {name}* in place of *No folder chosen*, and for a
  `too-large` answer says to pick fewer folders; *Try again* lists the folder set again and *Choose
  a folder…* opens the picker; a cull that is open stays and only the toast reports

### APP-001.29 – The page knows whether the originals are protected

- **Given** the switch `protect_originals` (ADR 0079)
- **When** the app page renders
- **Then** it hands the template `protectOriginals`, true while the switch is on, beside `admin`,
  and the app element carries it as `data-protect-originals`, which the frontend reads as
  `originalsProtected` (missing means false)

### APP-001.30 – The drawer is opaque and dims the page

- **Given** a viewport below 1024 px, where the navigation is a drawer over the page
- **When** the user opens it, in light or dark mode
- **Then** the drawer's background is opaque (the theme's main background, never Nextcloud's
  translucent blur variant) and a scrim dims the page behind it; closed, there is no scrim

### APP-001.31 – An unexpected error is shown once

- **Given** the app is running
- **When** an error reaches Vue's error handler, the window's `error` event or `unhandledrejection`,
  on any page
- **Then** it is logged once and shown as one error toast, *Something went wrong. Reload the page
  before you continue.*, with a *Reload* action; the same error again is counted, neither logged nor
  shown again; an `AbortError` of a cancelled request and an `error` event without an error object (a
  ResizeObserver loop) are ignored; if the toast itself throws, only `console.error` reports it

### APP-001.32 – Background jobs on desktop

- **Given** a started job, on desktop
- **When** the navigation shows
- **Then** *Background jobs* shows above *Settings* with a spinner and the count of running jobs,
  and its popover lists the job with done of total, a bar, the detail, *Pause*, *Stop* and *Open*;
  *Open* opens the job's view; without a started job nothing shows

### APP-001.33 – Background jobs on a phone

- **Given** a running job, on a phone
- **When** the navigation shows
- **Then** the job rows show inline in the drawer, and the navigation toggle has a dot until no job
  runs

### APP-001.34 – The jobs model

- **Given** jobs of the kinds *similarity* and *orphaned sidecars*
- **When** they start, pause, resume, stop, end and are dismissed
- **Then** each kind holds one job, both run at once and count as running, pause, resume and stop
  reach the job of their kind, and a job that ended stays until dismissed, while a running one
  cannot be dismissed
- **Given** a job that failed and says it can go on from its place
- **Then** its row offers *Resume*; the row of any other ended job does not

### APP-001.35 – An unexpected error is reported to the server once

- **Given** the page data allows reporting (`client_error_log` is not `no`, APP-004.15)
- **When** an unexpected error of APP-001.31 occurs, and occurs again, and the page then turns
  hidden or is left
- **Then** its first occurrence sends one report to `POST /api/v1/client-errors` with its name,
  message, stack, the app version of the page and `count` 1, each field cut to the route's limit; a
  repeat sends nothing at once, and on page hide one report per error that repeated is sent with
  `keepalive` and `count` the repeats since its last report; an `AbortError` is never sent

### APP-001.36 – A failed report stops reporting

- **Given** a report whose request fails: a network error, a `400` or a `429`
- **When** further unexpected errors occur on that page load
- **Then** nothing more is sent, the failed request itself never reaches the unexpected-error
  handler, and the toast of APP-001.31 still shows

### APP-001.37 – The page data turns reporting off

- **Given** the page data says not to report (`client_error_log` is `no`, or the page data is
  missing)
- **When** unexpected errors occur and the page turns hidden
- **Then** no report is sent, while the toast still shows

### APP-001.38 – The navigation leads with Folders, Browse, Cull and Folder

- **Given** any page of the app
- **When** the navigation shows
- **Then** its first entries are *Folders*, *Browse*, *Cull* and *Folder* in this order; *Browse*
  and *Cull* switch or open a view (BROWSE-002) and *Folder* the folder picker

### APP-001.39 – Protected originals still decide in Browse

- **Given** the originals are protected (`protect_originals`) and *Browse* is open on a folder
- **When** the user opens the ⋯ menu, presses `Delete` or `M`, or presses `X` on a photo
- **Then** the menu offers no *Delete*, *Move…*, *Review rejects* or *Remove RAWs*, and the keys
  open nothing, exactly as in *Cull* (DELETE-002.37, MOVE-004.31); `X` rejects the photo, which
  stays in the grid, and the settings say "Deleting and moving is turned off by the administrator."
  A refused write of the decision shows "Could not save the flag of 1 photo; it is back as it was"
  with *Try again* and the photo is as before; the server refuses a trash for good with
  `403 protected` (DELETE-001.23)

### APP-001.40 – A toast keeps clear of a bottom sheet

- **Given** the page scroll locked on a phone, below 520 px, by a modal panel, which is a bottom sheet
  there, or by the folder drawer
- **When** a toast shows, such as the result of a tag step
- **Then** the toast sits at the top of the screen, so it covers none of the sheet's buttons

### APP-001.41 – The navigation footer shows the installed version

- **Given** any page of the app, and a root element whose `data-version` names honeycomb's version
  and whose `data-nextcloud-version` names the server's (the page data of `PageController`, read
  through `src/shared/app-version.ts`)
- **When** the navigation shows
- **Then** below *Settings* a line "honeycomb <version>" (13 px, `--color-text-maxcontrast`, at
  least `--default-clickable-area` high, accessible name "About honeycomb <version>", which holds
  the visible text, WCAG 2.5.3, so axe's `label-content-name-mismatch` passes; a name
  such as "About honeycomb, version <version>" would not) opens the settings at *About*,
  which lists what is new (APP-007.11), and closes the navigation on a narrow
  screen; a pre-release or a multi-digit version such as
  `0.15.10` shows verbatim; while the attribute is missing, empty or blank the line is not
  rendered, and the error report names no version (APP-001.37); both page templates,
  `templates/main.php` (the app) and `templates/statistics.php` (the statistics page), render
  `data-version` and `data-nextcloud-version`

## Out of scope

- The folder picker itself: LISTING-003.
- The grid that replaces the empty state: GRID-001.

## History

| Date | Change |
|---|---|
| 2026-11-10 | Written from the merged code of #31 and #39 (ADR 0015) |
| 2026-11-10 | A confirm dialog is a bottom sheet on a phone (APP-001.6) |
| 2026-11-13 | The navigation starts closed below 1280 px and remembers the user's choice (APP-001.7, APP-001.8; UX L3) |
| 2026-11-15 | Every write route is rate limited per user (APP-001.9, ADR 0031, risk review R10) |
| 2026-11-16 | Each page loads its script by its content-hashed name (APP-001.10, ADR 0033) |
| 2026-11-17 | The navigation toggle is centred in the toolbar row, alone and opaque on hover (APP-001.11) |
| 2026-11-18 | A dialog closed while it opens logs no focus trap error (APP-001.12) |
| 2026-11-18 | An error toast stays until closed and is announced as an alert; a toast's details open in a dialog (APP-001.13, .14; review UX-1, UX-2) |
| 2026-11-19 | An axe-core scan of every screen, light and dark (APP-001.15, ADR 0073; review UX-5) |
| 2026-11-20 | A dialog opens without motion under reduced motion (APP-001.17) |
| 2026-11-22 | Every toast has *Close* and goes by a sideways swipe; a toast may stay longer (APP-001.18, .19; M12 PR 6) |
| 2026-11-25 | Every page has one title row that clears the navigation toggle (APP-001.22) |
| 2026-11-27 | The title steps aside only where the toggle does not fit in the margin (APP-001.22 reworded; statistics layout task 1) |
| 2026-12-07 | The title clears the toggle beside an open navigation too, not only with it closed (APP-001.22; #237) |
| 2026-11-20 | *Escape* closes a confirm dialog also from a switch or a checkbox, which `NcModal` leaves to the field (APP-001.16) |
| 2026-11-24 | The gesture guide and the tag entry are modal: inert page, focus trap, `Esc` (APP-001.20; Fable review) |
| 2026-11-24 | The page opts in to `viewport-fit=cover` and pads its edges with the safe areas (APP-001.21; Fable review) |
| 2026-11-26 | Every page has the navigation from one app layout; the pages of their own open the cull page from it; the choice is kept per user (APP-001.8, .25, .26) |
| 2026-11-22 | The page starts on *Folders* or the library setup, the picker no longer opens by itself (APP-001.3, M12 PR 5) |
| 2026-11-26 | One `ModalPanel` for every modal panel: close button, `Esc`, backdrop, focus return, scroll lock, bottom sheet on a phone (APP-001.6, .23, .24; owner request) |
| 2026-11-28 | The gesture guide and the tag entry are `ModalPanel`s: they close by the backdrop and hold the page still too (APP-001.20, .23; d-71) |
| 2026-12-19 | *Escape* closes the *Cull finished* card like *Close* (APP-001.16) |
| 2026-11-27 | The cull page marks when its start is decided (APP-001.27) |
| 2026-12-05 | A folder set that cannot be listed shows an error state, not *No folder chosen* (APP-001.28) |
| 2026-12-05 | The page knows whether the originals are protected (APP-001.29, ADR 0079) |
| 2026-12-05 | The app element carries `data-protect-originals` for the frontend (APP-001.29) |
| 2026-12-06 | The drawer is opaque and dims the page (APP-001.30) |
| 2026-12-06 | An unexpected error is shown once as a toast, on every page (APP-001.31; arch review H18) |
| 2026-12-07 | Background jobs in the navigation (APP-001.32–.34, #231) |
| 2026-12-07 | Unexpected errors are reported to the server log (APP-001.35–.37, ADR 0087, arch review H42) |
| 2026-12-08 | Going to *Statistics* ends a running job; the folder choice lives in browser storage (#665) |
| 2026-12-08 | Navigation *Folders*, *Browse*, *Folder*; protected originals in *Browse* (APP-001.38–.39, ADR 0092) |
| 2026-12 | APP-001.39 states the shipped behaviour: Browse hides the file actions as Cull does; the gap is closed |
| 2026-12-14 | A toast keeps clear of a bottom sheet on a phone (APP-001.40) |
| 2026-12-17 | The navigation footer shows the installed version (APP-001.41) |
| 2026-12-19 | A bottom sheet no longer shifts the page behind it down on a phone (APP-001.24) |
| 2026-12-22 | The navigation entry *Cull* beside *Browse*; both switch the view (APP-001.38, BROWSE-002, honeycomb-603) |
| 2026-12-25 | `data-settled` waits for the listing and the final decided count (APP-001.27) |
| 2026-12-26 | A failed job that can go on offers *Resume* in its row (APP-001.34, SELFOLDERS-002.39) |
| 2026-12-26 | `data-settled` does not wait for sidecars read again for their edit (APP-001.27) |
