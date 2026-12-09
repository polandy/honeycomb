# APP-005 – Feedback for actions that take time

- Status: implemented
- Area: app
- Origin: [feedback concept](../../ux/feedback-concept.md), ADR 0086
- Depends on: APP-001

## Purpose

Every action that takes time answers in the first frame, at one of five levels, with the same
building blocks and the same words, so the user always sees that something happens, how far it
is and how it ended.

## Behaviour

`src/shared/feedback.ts` holds the thresholds of the concept as named constants and picks the
level of an action: *instant* (local, up to 100 ms), *busy* (one server call up to 2 s), *progress*
(past 2 s, from 20 items or from 2 requests), *job* (past 30 s or a page of its own) and *ambient*
(background work the user did not start, which stays silent).

The shared pieces:

- **BusyButton** turns busy in the same task as the press, before its action's first `await`: the
  busy label (a gerund with "…"), `NcLoadingIcon`, `aria-busy` and `aria-disabled`. It stays
  focusable, so a keyboard user keeps the focus, and a second press does nothing. It turns idle
  once the action answered or failed. A parent that owns the busy state passes `busy` instead.
- **ProgressBar** is determinate (`aria-valuenow`, `aria-valuemax`) or indeterminate (no value,
  a moving stripe that stands still under reduced motion), small (80 px) or full width, and says
  the counts in words through `aria-valuetext`.
- **RunProgress** shows a run at the progress level: the full-width bar with *{done} of {total}
  {unit}* from the first frame, the line, *Stop* where the run can stop, and once the run ended
  one of four ends as a note in place of bar and *Stop*: *done* (success), *partial* (warning),
  *stopped* (warning) or *failed* (error), with the caller's actions.
- **StatusRegion** is one visually hidden `role="status"` region (`aria-live="polite"`,
  `aria-atomic="true"`) in the app layout. The pieces announce through it: a run's start, each
  quarter reached and its end, never each count; the same text announced again is read again.

`src/shared/feedback-text.ts` writes the patterns of the concept's Words table: counts plural by
the total, one "…" with no space before it, "Stopping…", "Stopped: …", facts joined with " · ",
the partial end with its failed and not-sent counts, the failed end with "Try again.", the
no-answer reason and the job row.

- **Search.** A search run is at the level *progress* on a surface of its own, the search strip
  (SEARCH-002): its progress and end stay there, never in a toast, and its status region
  announces start, quarters and end (ADR 0092).

## Acceptance criteria

### APP-005.1 – The level follows the thresholds

- **Given** an action with where it runs, its expected time, its items and its requests
- **When** its feedback level is picked
- **Then** a local action up to 100 ms is *instant*, one server call up to 2 s *busy*, an action
  past 2 s, with 20 or more items or 2 or more requests *progress*, one past 30 s or with a page
  of its own *job*, and background work the user did not start *ambient*; each limit itself
  stays on the lower level

### APP-005.2 – A busy button turns busy before the first await

- **Given** a BusyButton with an action
- **When** it is pressed twice in the same task
- **Then** the action runs once, the button shows its busy label with `NcLoadingIcon`,
  `aria-busy` and `aria-disabled`, keeps the focus and has no `disabled`; it turns idle once the
  action answered or failed and runs it again on the next press; with a parent-owned `busy` it
  passes a press on only while idle

### APP-005.3 – Progress shows both counts from the first frame

- **Given** a run with a known total
- **When** it starts
- **Then** a full-width determinate bar shows with `aria-valuetext` *{done} of {total} {unit}*,
  and the line; a total of 0 fills nothing; with an unknown total the bar is indeterminate,
  without a value, and its words are the line

### APP-005.4 – A run ends in one of four ends

- **Given** a running RunProgress
- **When** it ends done, partial, stopped or failed
- **Then** bar and *Stop* go and a success, warning, warning or error note shows the report with
  the caller's actions

### APP-005.5 – Stop acts at once

- **Given** a run that can stop
- **When** the user presses *Stop*
- **Then** it asks to stop once, and while stopping the button says *Stopping…*, is busy and takes
  no second press; a run that cannot stop shows no *Stop*

### APP-005.6 – One status region announces start, quarters and end

- **Given** the app with its status region
- **When** a run starts, reaches a quarter of its total and ends
- **Then** the region says each of these once, never each count; with an unknown total only start
  and end; the same text announced again is put in a fresh node so it is read again

### APP-005.7 – The words follow the Words table

- **Given** the text patterns of `feedback-text.ts`
- **When** counts, stopping, stopped, partial, failed, no-answer or job-row texts are written
- **Then** counts are plural by the total and grouped (*1,200 of 4,500 sidecars*), "…" stands
  once with no space before it, facts are joined with " · ", a zero part of the partial end is
  left out and a failed end closes with *Try again.*

### APP-005.8 – A search owns its strip

- **Given** a search run that takes longer than 2 s
- **When** it runs and ends
- **Then** its progress and its end show only in the search strip, no toast opens for it, and the status
  region announces start, each quarter and the end once

## Out of scope

Applying the concept to trash, move, the orphaned sidecar scan, the similarity comparison and the
jobs shell: each is its own change, using these pieces.

## History

| Date | Change |
|---|---|
| 2026-12-07 | #230: the feedback concept is binding; its thresholds, BusyButton, ProgressBar sizes and indeterminate state, RunProgress, the status region and the text patterns |
| 2026-12-08 | The search strip is the search's own surface (APP-005.8, ADR 0092) |
| 2026-12-08 | APP-005.8 implemented by the search run and its strip (SEARCH-002) |
