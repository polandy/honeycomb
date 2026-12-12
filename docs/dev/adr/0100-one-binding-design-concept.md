# 0100 – One binding design concept

- Status: proposed, awaiting owner approval
- Date: 2026-12-12
- Extends: [0003](0003-mockup-before-production-code.md) (mockup first),
  [0086](0086-one-feedback-concept-for-actions-that-take-time.md) (feedback concept)

## Context

The rules for the UI grew in many places: the M0 mockup and twenty feature mockups, `plan.md`
(shared components, control sizes, compact header), two UX reviews, the glossary, the coding
standards, the feedback concept and the frozen decision log. They disagree on details (three
widths for one fold, honey or primary as accent, 55 % or 60 % for a sheet), and the code shows
it: eight breakpoints, 23 radii, four flag-button implementations. A reviewer had to read seven
sources to judge one change. The owner decided on 2026-12-03 that every UI project gets one
binding UX design concept, consistent within the project.

## Decision

- **[`docs/dev/design-concept.md`](../design-concept.md) is the single binding source for UI
  work**, with its mockup [`docs/dev/design-concept/index.html`](../design-concept/index.html):
  principles, layout and breakpoints, tokens, components with their states, interaction, copy,
  accessibility and a review checklist.
- **It wins over older documents.** Where `plan.md`, a UX review, a mockup or the decision log
  disagrees, the concept holds and the older text is corrected in a follow-up.
- **Three documents stay binding for their own detail** and are summarised, not replaced: the
  feedback concept (ADR 0086), the disclosure patterns and the glossary. A feature mockup stays
  the spec of its feature's flow (ADR 0003); its look follows the concept.
- **A deviation needs an ADR**, or it changes the concept and its mockup in the same pull request.
- **Checked in review.** `/pr-review` reads the concept first for every UI change and applies its
  checklist (§9).
- **No big-bang rewrite.** The gaps between today's UI and the concept are listed in its last
  section; each is fixed in a change of its own, and new or changed code meets the concept.

## Consequences

- One place to read before a UI change, and one checklist for the review.
- The four breakpoints, the token tables and the one focus ring are rules now; code that predates
  them stays until its follow-up is taken.
- The concept and its mockup must be kept current: a new shared component or pattern lands in
  both, in the pull request that adds it.
- No script checks raw colours, `px` values or breakpoints yet; until one does, the checklist is a
  manual read.
