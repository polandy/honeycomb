# 0086 – One feedback concept for actions that take time

- Status: accepted
- Date: 2026-12-07
- Amended by: [0091](0091-restore-after-delete-rejected.md) (rule 8),
  [0093](0093-delete-runs-as-a-client-background-job.md) (trash run, leaving honeycomb)

## Context

Actions that take time answered each in its own way: trash showed counts only after the first
request in an 80 px bar and said "photos sent", the orphaned sidecar scan showed a line without a
count, *Clear cache* showed nothing until its toast, and "…" stood with and without a space before
it. The owner found that trash gave no feedback (2026-12-06) and approved one concept for all of
them: [`docs/dev/ux/feedback-concept.md`](../ux/feedback-concept.md).

## Decision

- **The concept is binding.** Every UI change that runs an action follows it: its five levels
  (instant, busy, progress, job, ambient), the four ends (done, partial, stopped, failed), *Stop*,
  the status region and the Words table. A deviation needs an ADR that amends this one.
- **The level comes from what the action is**, not from a measured delay: the thresholds are named
  constants in `src/shared/feedback.ts`, and `feedbackLevel` picks the level from them, so no level
  depends on timing in code or tests.
- **Shared pieces, no local copies.** `BusyButton` (busy in the first frame, focus kept),
  `ProgressBar` (small or full width, determinate or indeterminate, `aria-valuetext`),
  `RunProgress` (counts from the first frame, *Stop*, the four ends) and one app-wide
  `StatusRegion` (`role="status"`, polite) in `AppLayout`, fed through the module-level
  `statusRegion`, like the unexpected-error toast.
- **One text module for the patterns.** `src/shared/feedback-text.ts` writes them; an area's own
  `*-text.ts` builds its lines from it.
- **Checked in review.** `CLAUDE.md` names the rule and the `/pr-review` checklist checks it.

## Consequences

- Trash, move, the orphaned sidecar scan, the similarity comparison and the jobs shell move to the
  pieces in their own changes; until then they keep their current feedback.
- A screen reader hears a run's start, each quarter and its end from one place, never each count.
- Status words change across the app ("sent" goes, plural forms, "…" without a space), so
  translations of these strings are new.
