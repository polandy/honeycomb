# Feedback for actions that take time

- Status: accepted (owner 2026-12-06), binding ([ADR 0086](../adr/0086-one-feedback-concept-for-actions-that-take-time.md))
- Area: UX, binding for every honeycomb screen
- Origin: owner 2026-12-06 ("trash gives no feedback"); reference pattern honeycomb-228; builds on
  [`ux-review.md`](../ux-review.md) (feedback and undo, toast conventions) and
  [`ux-review-2026-11.md`](../ux-review-2026-11.md)

## Purpose

One base behaviour for every action that takes noticeable time or touches many items, so the user
always knows: it started, how far it is, whether it can stop, and how it ended. Rules below are
checkable by a reviewer; "MUST" is binding.

## The five levels

Chosen by what the action is, not by a measured delay, so no level depends on timing luck in code
or tests. The expected duration is the estimate; when unsure, take the higher level.

| Level | When | What the user sees |
|---|---|---|
| F0 Instant | Local only, under ~100 ms (a flag, a filter, a sort) | Nothing extra. The result itself is the feedback. |
| F1 Busy | One server call, up to ~2 s (a save, a probe, a clear cache) | The trigger turns busy in the first frame: `NcLoadingIcon` in the button, gerund label ("Saving…"), `aria-busy`, repeat press blocked. Result as in "Ending" below. |
| F2 Progress | More than ~2 s expected, or 20 or more items, or 2 or more requests | Determinate progress with counts from the first frame: "Moving 0 of 340 photos to trash…", `ProgressBar`, **Run in background**, **Stop**. |
| F3 Background job | Can exceed ~30 s, is started on a page of its own (similarity, orphaned sidecars), or an F2 run the user sent to the background | One job in the shell's *Background jobs* model with a global indicator; survives navigation inside honeycomb. |
| Ambient | Prefetch, preview warming, hashing while culling | No indicator. Only a failure that costs the user something surfaces (an error toast). |

Thresholds are guidance for choosing the level: the 100 ms, 300 ms and 2 s values may be tuned by
one constant each in `src/shared/feedback.ts`; code never compares a literal.

## Rules

1. **First frame.** The click handler sets the busy state synchronously, before any `await`. The
   total is known from the click (`pictures.length`), so F2 shows "0 of N" at once; a "Checking…"
   phase before the first request shows the same bar with the same total, never a bare spinner.
2. **No silent click.** Every button that starts F1+ work changes (label + spinner) and cannot be
   pressed twice. No exception for dialogs or pages.
3. **Counts, not just motion.** Where the total is known the bar is determinate and the text has
   both numbers. Where it is not (a folder walk) the bar is indeterminate and the text counts what
   was found so far ("Found 120 so far…"). A spinner alone is allowed only at F1.
4. **One owner of the surface.** The running action's own surface (dialog footer, page section)
   shows progress; the same state also feeds the job indicator when it is a job. Never a second,
   different wording for the same run.
5. **Never in a toast.** A toast reports an end state; progress lives in dialog, page or job
   indicator. Toasts are single-slot and would be replaced.
6. **Stop.** Every F2/F3 run has **Stop**. It acts at once on the UI ("Stopping…", button disabled),
   sends nothing further, lets the request in flight finish (at most 50 photos, `CHUNK_LIMITS`),
   then reports "Stopped: moved 120 of 340 photos to trash". Work already done stays done.
7. **Pause only where resuming is cheap and exact** (similarity, sidecar scan). Trash and move have
   Stop, not Pause. **Cancel** is the dialog's word before anything started and means "do not
   begin"; once running the word is **Stop**.
8. **No Undo for bulk file moves.** Their end state offers the way back that exists: **Open trash bin**
   (Nextcloud's trash app); a delete of rejected photos from the *Library* screen offers **Restore**
   instead (ADR 0091). Single decisions keep their Undo toast (ux-review). A permanent delete
   says so before and after.
9. **What may block.** Only the confirm step blocks (modal). A running F2 may hold its dialog open
   but MUST offer *Run in background*; after that nothing blocks except the same items (see 10).
   An F3 never blocks. Nothing waits on a timer of ours.
10. **Conflicts, not freezing.** While photos are in flight, actions on those same photos and a folder
    reload are disabled with a reason ("Moving to trash is running"); everything else stays usable.
11. **Ending.** Every run ends in one of four states and reports it: *done*, *partial*, *stopped*,
    *failed*. Success: toast (5.2 s) with the next action. Partial, stopped and failed: an error
    toast that stays until closed, with **Details** (the report dialog listing each file and reason)
    and a **retry** for exactly the failed items. A run that ended while the user was elsewhere
    stays as a row in the job list until dismissed (the toast alone can be missed or replaced).
12. **Honest failure.** A request without an answer says what it cannot know: "No answer in time: it
    may have run on the server", with *Reload folder* (already the trash wording; reuse it).
13. **Persisted writes** (flags, decisions, sidecars) stay with `SaveState` ("Saving…", "All saved",
    "Not saved") and need no further indicator; "Not saved" has a retry.

14. **Stable layout** (proposed, owner 2026-12-13 pending; [concept](../plans/stable-layout-concept.md)).
    An action never moves a control the user can hit next. What it removes is marked (dimmed,
    crossed out), not taken out, and the space closes up only when the user navigates on. A
    tapped control keeps its box, disabled, rather than vanishing. A test taps the action and
    asserts the bounding boxes of the tapped and the neighbouring controls (within 1 px).

## Words

English, sentence case, Nextcloud `t`/`n` with plurals, `formatNumber`; the ellipsis is the single
character "…" with no space before it. Constants live in one `*-text.ts` per area.

| State | Pattern | Example |
|---|---|---|
| Trigger idle | verb + count | Move 340 files to trash |
| Trigger busy (F1) | gerund… | Saving… / Checking the photos… |
| Progress (F2) | `{Gerund} {done} of {total} {unit}…` | Moving 12 of 340 photos to trash… |
| Progress, total unknown | `{Gerund}… {found} found so far` | Scanning… 120 found so far |
| Stopping | Stopping… | Stopping… finishing the current batch |
| Done | `{Past} {n} {unit}` + result facts | Moved 340 photos to trash · 2.1 GB freed |
| Partial | done · failed · not sent | Moved 300 photos to trash · 12 failed · 28 not sent |
| Stopped | Stopped: `{past} {done} of {total}` | Stopped: moved 120 of 340 photos to trash |
| Failed | what + effect on data + next step | Could not move the photos to trash. Nothing was moved. Try again. |
| Job row | name · counts · state | Sidecar scan · 4,200 of 9,800 · Running |

The unit is the same noun the user picked (photos for pictures, sidecars for sidecars); files appear
only in the file report. "Sent" is a transport word and leaves the UI ("photos sent" becomes "of N").

## Background jobs (reference decision 2)

- One `useJobs()` in the main app shell owns every F3 job: `{id, kind, title, status, done, total,
  detail}`; status is running, pausing, paused, stopping, done, partial, stopped, failed. Pages
  render and drive their job; they do not own it, so leaving the page does not stop it.
- **Indicator.** Desktop: an item *Background jobs* in the navigation (above *Settings*) with
  `NcLoadingIcon` and a count badge while any job runs; opens a popover with one row per job
  (title, `ProgressBar` with counts, Pause/Resume, Stop, Dismiss when finished). Phone: the
  navigation is a drawer, so the same state shows as a spinner dot on the navigation toggle and the
  list in the drawer. The indicator is hidden when no job exists.
- Leaving honeycomb (another Nextcloud app, reload, closing the tab) stops a job that runs in the
  browser. The next open of the page offers **Resume** with the saved position ("The scan stopped at
  4,200 of 9,800. Resume"). A job that runs on the server goes on, and its page says that the window
  may be closed (ADR 0129).
- The trash run is a job from its start, shown in the job strip; the *Library* delete runs on the
  server and goes on past a reload or a closed tab (ADR 0108, DELETE-005 *Background run*); its row
  says "Moving to trash". *Remove RAWs…* from the *Library* joins the same server run and strip
  (ADR 0115); it is no new level.
- Hash and sharpness runs keep their own pass breakdown on their page; the job row shows the sum.

## Trash run (reference decision 1, honeycomb-228)

Replaced by ADR 0093: the dialog closes on confirm and the run lives in the job strip
(DELETE-005 *Background run*); the steps below describe the merged code until that is built.

1. Click *Move N files to trash*: the same frame, the dialog footer shows "Moving 0 of N photos to
   trash…", the full-width bar, **Run in background** and **Stop**; the confirm button is busy and
   inert.
2. Counts move with every answered request (chunks 5, doubling to 50).
3. *Run in background* closes the dialog; the run is a job; the grid dims the photos in flight.
4. End: toast "Moved N photos to trash · size freed" with **Open trash bin**; no Undo; partial and
   stopped as rule 11 with **Try again**.

The orphaned-sidecar trash and *Remove RAWs* use the identical component and text patterns with
their own nouns.

## Placement and components

| Piece | Use | Change needed |
|---|---|---|
| Busy trigger | `NcButton` with `NcLoadingIcon` (as `SaveState`) | shared `BusyButton` wrapper or prop |
| Bar | `ProgressBar.vue` | accept `valueText`, `indeterminate`, full-width variant; keep role/aria |
| Dialog footer | `ConfirmDialog` `progress` | add Stop and Run-in-background slots; text from the pattern |
| Page sections | `NcNoteCard` for end states, a progress block like the similarity page | one `RunProgress.vue` used by all pages |
| Toast | `toast.show` / `showError`, `ToastAction` | none (action is the Open trash bin link) |
| Jobs | new `JobsIndicator.vue` + `useJobs()` | new, in the shell |
| Loading content | `GridSkeleton`, `StatisticsSkeleton` | none |

Colours only through Nextcloud variables and the existing `--honeycomb-*` tokens: bar
`--color-primary-element` on `--color-background-darker`, text `--color-text-maxcontrast`, partial
`--color-warning-text`, failed `--color-error`. No new colours. Spacing in `--default-grid-baseline`.
Phone (520 px and below): the progress block takes its own full row above the buttons (as
`ConfirmDialog` does) and the touch target of Stop is at least 44 px. Desktop: left of the buttons
in the footer, bar 160 px or more.

## Accessibility

- The bar is `role="progressbar"` with `aria-valuenow/max` and `aria-valuetext` "12 of 340 photos".
- One persistent polite `role="status"` region announces start, every 25 %, and the end; never every
  count. Errors use the toast's assertive region. The region exists in the DOM before the run.
- Focus: a busy button stays focusable (`aria-busy`, no `disabled` that drops focus); when the
  confirm button is replaced, focus moves to **Stop**; on backgrounding it returns to the element
  that opened the dialog; at the end it lands on the dialog's primary result action or **Close**.
- Honour `prefers-reduced-motion` (existing `src/app/reduced-motion.css`): the indeterminate bar
  becomes a static striped bar.
- Nothing times out while the user reads it: error toasts stay; success toasts pause on focus and
  press (existing).

## Decisions (by recommendation)

1. Levels are chosen by action type, with time values as guidance in constants, so the code and tests
   have no timers.
2. The busy state is always immediate; there is no "wait 300 ms before showing" delay.
3. Stop for trash and move, Pause only for similarity and the sidecar scan.
4. Success toasts keep 5.2 s; anything partial, stopped or failed stays until closed.
5. Finished background jobs stay in the job list until dismissed.
6. The grid dims photos in flight instead of removing them early.
7. The word "sent" leaves the UI; "Cancel" before, "Stop" during.
8. Open trash bin links to Nextcloud's trash (`/apps/files/trashbin`), never to a honeycomb page.

## Inventory

| Action | Today | Gap | Rule |
|---|---|---|---|
| Trash selected / Delete rejects (`DeleteSummary`) | Confirm button "Checking the photos…" then "Moving to trash…"; 80 px bar and "N of M photos sent" in the dialog footer; dialog locked | Counts only after the first request; tiny bar, hard to see on a phone; no Stop, no background; no trash link at the end; "sent" wording | 1, 3, 6, 9, 11, Trash run |
| Remove RAWs (`RawRemovalSummary`) | Same dialog and footer | Same | same as trash |
| Download (`DownloadButton`, loupe More menu) | "Preparing the download…" on the trigger while the files are counted; then "Downloading N photos · size · M left out"; the browser shows the transfer | No Stop once the browser has it; a file lost mid-ZIP is named only inside the ZIP | 1, 3, 9, 11 |
| Try again (`DeleteReport`) | Same busy label and footer | Same | same as trash |
| Move (`MoveDialogs`, move report) | "Checking the target folder…", then footer progress; permanent replace "Replacing permanently…" | Same footer limits; no Stop; no background | 1, 3, 6, 9, 11 |
| Copy (`CopyDialogs`, `CopyStrip`; MOVE-006) | Confirm "Copying…" for fewer than 20 files (busy, toast at the end); from 20 files the job strip with counts, panel with Stop and Hide, ends done, partial, stopped, failed; *Open folder* and *Undo* in the toast and the panel; *Try again* for failed photos | The server runs the job, so closing or reloading the page never stops it; a reopened page shows the job again | 1, 3, 6, 9, 11 |
| Orphaned sidecar scan | Line "Looking for orphaned sidecars …", buttons disabled | No count while pages arrive, no Stop, lost when navigating away, inconsistent "…" | 3, 6, 7, F3 |
| Orphaned sidecar trash (`OrphanedSidecarsPage`) | Button disabled, no label change, no progress; result note at the end | The owner's gap: nothing visible for up to 500-sidecar requests | 1, 2, 3, 6, F2/F3 |
| Similarity hashing and sharpness | Counts, bar, ETA, Pause, Cancel, Resume, "Keep culling" | Best today; lives only on its page, stops on navigation; no job indicator | F3, Background jobs |
| Decisions, flags, ratings (`SaveState`, undo toast) | "Saving…" / "All saved" / "Not saved", toast with Undo | Fine; "Not saved" has no retry on the indicator itself | 13 |
| Sidecar and tag writes | `SaveState` plus error toasts | Fine | 13 |
| Rotate left / right (loupe More menu, `,` `.`; LOUPE-004) | The photo turns at once (level F0, the result is the feedback), `SaveState` counts the open write, a failed write takes the turn back and the sidecar error toast says so | No toast and no Undo entry on purpose: the opposite turn undoes it, and a toast per quarter turn would pile up | 2, 13 |
| Open folder set / listing | `GridSkeleton` with "Loading photos…" | No count on very large listings | 3 (optional) |
| Statistics | `StatisticsSkeleton`, `aria-busy` | Fine | none |
| Clear cache / Clean up orphaned data (Settings) | Plain buttons, result toast only | No busy state, repeat press possible, cleanup spans all users | 1, 2 |
| Immich write (`ImmichWriteDialog`) | "Checking…/Writing…" text with bar | Reuse as model; align wording | Words, 4 |
| Library roots, settings saves | Error toast on failure only | Fine (F0/F1) | 2 |
| Preview warming, prefetch | Silent | Fine (ambient) | Ambient |

## Follow-up fixes

1. Shared pieces: `src/shared/feedback.ts` constants, `RunProgress.vue`, `BusyButton`, `ProgressBar`
   extensions, text patterns.
2. Trash (selected, rejects, RAWs, retry): honeycomb-228 as above; counts from the click, Stop,
   background, Open trash bin.
3. Orphaned sidecar trash: busy button, counts, Stop, job.
4. Orphaned sidecar scan: running count, Stop/Pause, job, Resume after reload.
5. Jobs shell: `useJobs()` + `JobsIndicator` in the navigation and the phone toggle badge.
6. Similarity: move its run into the job model, keep its page UI.
7. Move: same footer pattern, Stop, background.
8. Settings *Clear cache* and *Clean up*: busy button.
9. Grid: dim photos in flight; disable conflicting actions with a reason.
10. Wording sweep: "…" without space, "sent" removed, one text module per area, plural forms.
11. Accessibility: the status region with 25 % announcements, focus handling, `aria-valuetext`.
12. Tests: each level has a deterministic seam (injected schedule, FIFO-style settle), failure paths
    (stop, partial, no answer) and a first-frame test that the busy state is set before the first await.
