# APP-007 – What's new after an update

- Status: implemented
- Area: app
- Origin: ADR 0132
- Depends on: LOUPE-003, SETTINGS-001

## Purpose

After an update each person sees once what is new, in the words of the people who use the app. This
spec holds the text file, its rules, the notice that shows it once and the full list.

## Behaviour

**The file.**

`whatsnew.md` at the repository root:

    # What's new

    <!-- markdownlint-disable-file MD013 -->

    languages: en
    since: 0.22.0

    ## 0.23.0

    ### en

    - **Copy an edit to other photos.** Choose the settings, then paste them. `Edit > Copy settings`

    ## 0.22.0

    nothing visible: server clean-up only

- Blank lines and one-line HTML comments are ignored.
- `languages` names the app's languages, default first; `since` is the first version the rules apply
  to.
- A section `## <version>` holds one `### <language>` block per language, each with the same number
  of points, 1 to 5, or the single line `nothing visible: <reason>`.
- A point is one line: bold "what you can do now", one sentence, the place in backticks. At most 160
  characters come before the place, counted without the Markdown. The place uses the app's labels
  joined by `>`, or says `everywhere`. No links, addresses, issue numbers or other Markdown.

**The check.**

`scripts/whatsnew-check.sh [--base <ref>]` judges the tree; every failure names the version and the
skill `whatsnew`.

| Rule | Demands |
|---|---|
| R1 | The format above, and at most 20 sections |
| R2 | Sections newest first, each once, at most one above the version of the release manifest |
| R3 | Every section at or below that version names a version of `CHANGELOG.md` |
| R4 | A released version at or after `since` with `### Features` in the changelog has a section |
| R5 | With `--base`: the sections released at the base are unchanged, only the oldest may go |

A release with only fixes or dependency updates needs no text.

`scripts/test-whatsnew-check.sh` proves each rule and `scripts/test-check-pr-body.sh` the
description job's demands. The criteria below cover the app, whose tests can carry their markers.

It runs in `scripts/verify.sh` and `scripts/mirror.sh` with R5. In CI, *Convention gates* runs it on
the repository through `scripts/gate-tests.sh` whenever scripts or unknown paths changed, which is
every full run of the release pull request (R1 to R4). The *description* job runs it with R5 on a
pull request that changes `whatsnew.md`. That job also asks a `feat` pull request to change
`whatsnew.md` or to say `Whats-New: none (<reason>)`.

Known gap: a pull request left open across a release, its CI not run again, can add a point to a
section released meanwhile. That point is never shown as new.

**The app.**

The text is built into the app; nothing is fetched. The notice is a quiet card at the bottom left of
*Folders*, over the page, so nothing moves. It is no dialog: the page behind it stays usable
([mockup](../../mockup/whats-new/index.html), `state=skipped`).

- It says "What's new", "honeycomb <version>", then per release the points: heading, sentence, place
  (`Edit > Export` reads "Edit › Export", `everywhere` shows none). Releases older than the newest
  shown, and every release below 520 px, show headings only. A release has its version as a heading
  when several show or the one shown is not the running one. The file has no dates, so none show.
- The seen version is kept per user, in the view state (LOUPE-003.15). It is stored when the person
  leaves the notice (.10) or opens the full list (.11), not when the notice is drawn. With nothing to
  show it is stored at once.
- The notice shows at most three versions and three points of each. All points of every release are
  in Settings, *About* (SETTINGS-001.46), reached from the version in the navigation (APP-001.41).

## Acceptance criteria

### APP-007.1 – The file is read

- **Given** a file in the format
- **When** it is read
- **Then** its languages, `since` and sections are there, in file order

### APP-007.2 – A broken file is refused

- **Given** a file that breaks the format
- **When** it is read
- **Then** it is refused, naming the line or the version

### APP-007.3 – Lengths

- **Given** a section
- **When** it has more than 5 points, or a point more than 160 characters before the place
- **Then** the file is refused

### APP-007.4 – First use

- **Given** no seen version, or one that is no version
- **When** the app is opened
- **Then** nothing shows and the running version is stored

### APP-007.5 – After an update

- **Given** a seen version older than the running one
- **When** the app is opened
- **Then** the versions after the seen one up to the running one that have points show, newest
  first, at most three with three points each, and the running version is the one to store

### APP-007.6 – Same version or rollback

- **Given** a seen version equal to or newer than the running one
- **When** the app is opened
- **Then** nothing shows and the seen version stays

### APP-007.7 – Nothing to see

- **Given** a running version with no section or `nothing visible`
- **When** the app is opened
- **Then** that version shows nothing and is the one to store; skipped versions with points still
  show

### APP-007.8 – Sections above the running version

- **Given** a section above the running version
- **When** the app is opened
- **Then** it is ignored

### APP-007.9 – Unreadable

- **Given** a file the app cannot read, or an unknown running version
- **When** the app is opened
- **Then** nothing shows, the page works and a stored seen version stays; on first use with a known
  running version that version is stored

### APP-007.10 – The notice shows until the person leaves it

- **Given** news to show
- **When** *Folders* shows
- **Then** the notice shows as the region "What's new", takes no focus and moves nothing; a screen
  reader hears "What's new in honeycomb <version>: <headings of the newest release>" once; *Got it*,
  Escape, or opening a folder after it showed closes it for good and stores the running version once.
  A failed write leaves it closed for this visit, and it shows again on the next. When the view
  state cannot be read, nothing shows and nothing is stored

### APP-007.11 – Opening the full list counts as seen

- **Given** news to show
- **When** the person presses *More in About*, or opens Settings at *About* another way
- **Then** the notice is gone and the running version is stored; Settings opened at the top does not
  count, and the notice is there again when it closes

### APP-007.12 – It waits for a calm screen

- **Given** news to show
- **When** *Folders* is still loading, failed or without a library root, another page shows, a dialog
  or the shortcuts are open, a job shows its strip, or a message or an interrupted move waits
- **Then** the notice does not show and nothing is stored; it shows once that is over. A folder's ⋯ menu
  does not hide it: the menu stands over it and takes Escape first

### APP-007.13 – Escape, focus and small screens

- **Given** the notice shows
- **When** the person presses Escape anywhere on *Folders*
- **Then** it closes, unless the focus is in the navigation, whose drawer takes the key; an open
  tooltip, menu, field or dialog takes it first. When the focus was inside, it goes back to where it
  came from, else to the folder list. The notice comes before the folder list for the keyboard, its
  text scrolls by keyboard, it fades only without reduced motion, and nothing scrolls sideways at
  320 px

### APP-007.14 – The full list

- **Given** the file and the running version
- **When** *About* asks for the releases
- **Then** it gets every release with points up to the running one, newest first, with all points

## Out of scope

Dates of releases, and a count of the skipped ones.

## History

| Date | Change |
|---|---|
| 2026-12-27 | File, reader, check and skill |
| 2026-12-28 | The notice on *Folders* and the full list in *About* (.10–.14) |
