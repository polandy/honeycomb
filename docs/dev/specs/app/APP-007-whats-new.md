# APP-007 – What's new: the release text

- Status: implemented
- Area: app
- Origin: ADR 0132
- Depends on: –

## Purpose

After an update each person sees once what is new, in the words of the people who use the app. This
spec holds the text file, its rules and what the app makes of it. No screen shows it yet.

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

The screen is not built yet. It builds on these rules:

- The seen version is kept per user, in the view state. It is stored when the person closes the
  notice, opens the full list or opens a folder, not when the notice is drawn. With nothing to show
  it is stored at once.
- Nothing opens by itself as a window, and the notice waits for a calm screen.
- The notice shows at most three versions and three points of each. All points, and earlier
  versions, are in the view reached from the version number.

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

## Out of scope

The notice and the full list (the screen's own task).

## History

| Date | Change |
|---|---|
| 2026-12-27 | File, reader, check and skill |
