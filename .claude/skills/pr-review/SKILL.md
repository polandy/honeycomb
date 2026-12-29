---
name: pr-review
description: Risk-tiered quality review of one honeycomb pull request against CLAUDE.md and the docs — the gates (CI, e2e, test first, failure paths), tests against the diff, the standard, the mockup as UX spec, branch freshness — posted as one "PR quality review" comment with a merge-readiness verdict. Use when asked to review a PR by number or branch, and, as the author, on the local diff before the first push.
argument-hint: <PR number or branch>
context: fork
agent: general-purpose
---

# PR quality review

Review the pull request in `$ARGUMENTS` (a number or a branch; without one, the pull request of the
current branch). The procedure around it is `docs/dev/02-workflow.md`. Hunt for real findings rather
than rubber-stamping, fix what the rules below say to fix, and finish with a verdict.

Under fanind the author runs this skill only on the local diff before the first push; fanind's
review run (Opus) reviews the PR head and posts the comment the merge gate needs (newer than head).
Legacy bash-loop workers still self-review their PR.

You run in a forked context: `CLAUDE.md` but none of the author's conversation, so you judge the
pull request, not the session's intentions. The caller gets the §8 verdict back.

## Pick the tier first

Decide from `gh pr diff <PR> --name-only`, and name the tier in the verdict. When in doubt, take the
higher one.

- **Light:** only `*.md`, `docs/` (the mockup included), `.claude/`, `assets/` or `LICENSES/`.
  §0, *Spec in sync*, the *Light checks*, §6–§9. No test table.
- **Full:** any of: `lib/` code that reads, moves, trashes or writes files (CLAUDE.md rules 1–2),
  writing XMP or its mapping, pairing, a migration or new table, a new route or a changed response
  shape (`appinfo/routes.php`, a controller's return), a new dependency, a new screen or shared
  component. §0, the §4.0 table, *Spec in sync*, then `references/full-tier.md` §1–§5, then §6–§9.
- **Standard:** everything else (a contained pure module or component, styling, tests only,
  `scripts/`, `.github/`). §0, the §4.0 table, *Spec in sync*, the *Standard checks*, §6–§9. Do
  not open the reference.

## Rules for every tier

- Read the diff before any file, and open a doc *section* (`grep -n` its heading, then read that
  range), never a whole directory. `docs/dev/mockup/index.html` is large: grep it, read by offset.
- `CLAUDE.md` and the docs it points to are binding; these checks distill them, and the *files*
  win where they disagree.
- Trust a green CI: it ran `scripts/verify.sh`'s tools on the head commit. Run `scripts/verify.sh`
  locally only after a fix of yours, or when CI has not run on the current head.
- Delegate by the threshold in `CLAUDE.md` *Reading budget*: a read over ~10 KB for a fact,
  `scripts/verify.sh`, a Playwright run, a red CI log (`gh run view <run> --log-failed`), the
  mutation proof's revert, run and restore, and merging `main` in go to a `model: "sonnet"`
  subagent that answers in a few lines (pass or fail, each failure as name and `file:line`). The
  findings, the table and the verdict stay with you.
- Fix real defects on the pull request's branch, test first: a missing test, a broken rule from
  `CLAUDE.md`, a doc that contradicts the code. Report matters of taste, do not change them.
- Work in the PR's own worktree when it is clean and its author's; otherwise in a review worktree
  (`git worktree add ../honeycomb-review-<PR> <branch>`). Never in the main checkout.

## 0. Context

- `gh pr view <PR> --json title,body,headRefName,headRefOid,mergeStateStatus,statusCheckRollup`
  (add `commits` from Standard on) and `gh pr diff <PR>` in one call. Review the change against
  the intent the description states, and the `TODO.md` item or issue it names.
- The title must be a Conventional Commit subject, and the description pure commit-body text,
  because both become the squash commit (`docs/dev/02-workflow.md` §2.5). The type follows
  *user-facing* impact: a user-visible change as `chore:` or `docs:` vanishes from the release
  notes (§2.10).
- A UI change needs its `## Screenshots` comment (§2.7); missing screenshots, or a Screenshots
  image that does not resolve (open each URL: 200 and an image), block the verdict.

## 4.0 Tests against the diff — build the table first (Standard, Full)

One row per changed source file under `lib/`, `src/` or `appinfo/`: the test that drives *its
changed lines* (test file and case name) and the spec criterion it proves (`<ID>.<n>`, or `–` for
an internal detail). A row you cannot fill is a finding, whatever the title
says. The table itself goes into the verdict, not a claim that it was built: a pull request often
carries a second change, and that one ships without tests.

- **Test-first evidence.** From the `commits` list: each new behaviour's test lands in its own
  `test:` commit before the commit that changes the source under test (§2.3). A source change with
  no earlier test commit is a finding that blocks `ready`. A pure refactor names the existing tests
  that hold it. CI (`scripts/commit-order.sh`) already checks the first code commit and tests
  bundled into `feat`, `fix` or `perf`; you still judge what it passes:
  1. a later behaviour whose test comes after its code;
  2. an unrelated or deleting change under `tests/` standing in for the behaviour's test;
  3. a new test bundled with new code in a `refactor:` or `chore:` commit;
  4. a branch named `dependabot/…` or `release-please--branches--…` that the bot did not open in
     this repository;
  5. a commit whose tree has no `scripts/commit-order.sh`, which skips the bundling check.
- **Failure paths.** Every row whose code enforces a rule — a path recheck, a permission, a
  conflict, deleting, pairing ambiguity, an XMP that cannot be parsed — names a failure-path case
  too, not only the happy path. Missing ones are a gate failure.
- **A write half and a read half are two behaviours** (write XMP / read XMP, move / undo, trash /
  delete report): each needs its own driving case.
- **One rule written into N places needs N cases**, and is itself a DRY finding: it belongs in one
  `src/logic/` module or one shared component.
- **A shared test helper is never the assertion.** One that tolerates both states stays green when
  the behaviour is removed.

## Spec in sync (every tier)

ADR 0015, `docs/dev/specs/README.md`. The `spec trailers` check only sees *that* a spec changed or a
trailer was given; you judge whether the content is right.

- Every behaviour the diff adds, changes or removes is stated in its spec's criteria, in the same
  pull request; a criterion the code no longer meets is a finding. Fix it on the branch.
- A `Spec-Unchanged:` or `Spec-Only:` reason must be true: a refactor that moves observable
  behaviour, or a "rewording" that changes a rule, is a finding.
- New or changed tests that prove a criterion carry its `// spec:` marker, and each marker's test
  really asserts that criterion. A new `(gap)` has its `TODO.md` item; a closed gap loses the
  suffix.

## UI design concept (every tier)

Trigger: the diff touches `src/**/*.vue`, `src/**/*.css`, `src/components/`, `src/shared/coarse-controls.css`,
icons, an on-screen string (`t()`/`n()`) or `docs/dev/mockup/`. Otherwise the verdict says
`UI: not touched`.

**First binding source:** `docs/dev/design-concept.md` (ADR 0100), with its mockup
`docs/dev/design-concept/index.html`. `grep -n '^##'` it and read only the sections the diff
touches, then apply its checklist (§9). Secondary sources, read only where the concept points to
them or is silent: `docs/dev/ux/feedback-concept.md` (ADR 0086),
`docs/dev/ux/disclosure-and-time-jump.md`, `docs/dev/04-glossary.md`, the feature's mockup under
`docs/dev/mockup/` (ADR 0003), `docs/dev/plan.md` (sections *Shared UI components*, *Control
sizes*, *Loupe layout*, *Tap zones*, *Reference devices*, *Keyboard shortcuts*) and
`docs/dev/03-coding-standards.md` §3.3. Where a secondary source disagrees, the concept wins.
Check the change against it:

- **Tokens (§3):** Nextcloud CSS variables and the `--honeycomb-*` tokens for colour, spacing,
  type, radius, shadow, layer and motion, not one-off hex, `px` or font values; light and dark
  both work, the stage stays dark.
- **Reuse (§4):** the shared components and patterns, no new look-alike of one that exists, no raw
  `<button>`, `<input>` or `<select>` outside a shared component.
- **Interaction (§5):** touch targets from `--default-clickable-area`, keyboard reach and the one
  focus ring, no hover-only action, no layout shift after an action, the right undo-or-confirm
  pattern, feedback per level.
- **States (§4.1, §4.7):** hover, focus, pressed, disabled with a reason, loading, and for a view
  empty and error.
- **Copy (§7):** glossary words, sentence case, the feedback *Words* table, `t()` for every string.
- **Accessibility (§8):** names, roles and states, not colour alone, reduced motion, the axe scan
  covers the new screen or state.
- **Responsive (§2.2):** only the four breakpoints or a container query; phone and desktop, judged
  from the PR's `## Screenshots`; a missing size is a finding.

A deviation that no ADR or signed-off mockup covers is a finding and blocks `ready`. A gap the
concept already lists under *Follow-ups* (§10) is a finding only when the diff adds to it or
rewrites that code. A deliberate new pattern updates the concept and its mockup in the same pull
request. The verdict names the sections checked. No script flags raw colours or `px` values yet,
so this stays a manual read.

## Light checks

- The text is correct, English, uses the glossary's words, and is consistent with the files it
  describes; no doc contradicts another (`CLAUDE.md`, `docs/dev/02`, `docs/dev/03`,
  `docs/dev/plan.md`, ADRs).
- A changed rule moves everywhere it is stated, and a finished `TODO.md` item is deleted.
- A mockup change still loads without console errors, builds its controls from the shared
  renderers (`docs/dev/plan.md` Shared UI components), and is checked on the reference devices.
- A new decision is logged: an ADR for an architectural choice (rule 6), otherwise the spec's history
  table and the PR description (`docs/dev/decisions.md` is frozen).

## Standard checks

One line per check; `references/full-tier.md` §1–§5 holds each in depth for the Full tier.

- **Docs move with the change** (§1): the owning section of `docs/dev/plan.md`, `docs/dev/0x-*.md`,
  the user docs in `docs/user/` and the glossary; no doc still describes removed behaviour.
- **Decisions** (§2): an ADR for an architectural choice, the spec's history table and the PR
  description for a smaller one; nothing contradicts an existing ADR.
- **Project standard** (§3): `src/logic/` stays pure (no DOM, network, `@nextcloud/*`, ambient
  clock or randomness); thin controllers; strict types; no magic literal, dead code or narrating
  comment; DRY across grid, loupe and series viewer; small public surfaces (encapsulation).
- **Tests** (§4): names say which rule breaks, the lowest layer that expresses it, failure paths,
  a positive control for every "did not happen", no timing waits, the coverage gate not lowered.
- **UI** (§5; also the *UI design concept* section): matches the design concept and the signed-off
  mockup, shared
  components and glossary words, `t()` for every
  string, Nextcloud CSS variables, touch alone, light and dark, the e2e case once e2e exists.
- **Feedback** (ADR 0086): an action the change runs or touches follows
  `docs/dev/ux/feedback-concept.md`: its level, busy in the first frame (`BusyButton`), counts
  from the first frame (`RunProgress`), *Stop*, one of the four ends, the status region and the
  Words table ("…" without a space, no "sent", plural forms); a deviation without an ADR is a
  finding.
- **Workflow files**: Actions pinned by full commit SHA; `scripts/verify.sh` and `ci.yml` still run
  the same tools at the same versions; no gate job dropped or made optional.

## 6. CI and e2e

- `gh pr checks <PR>`: every check green on the head commit, the PR title check included.
- **e2e:** once `tests/e2e/` holds a spec on the head commit, `ci.yml` must have a Playwright job
  that runs on `pull_request`, it must appear in `gh pr checks`, and it must be green. A spec that
  CI does not run is a blocker. Before `tests/e2e/` exists, the gate is `n/a`.
- Red: fix the cause on the branch, run `scripts/verify.sh` (a spec you touched: that spec alone),
  commit, push and wait for the new run with one `gh pr checks <PR> --watch` in the background.
  Never re-run a red job unchanged, never skip or retry a failing test. Only exception: an e2e job red
  with `Slow machine: … No test ran.`, and only with it, may be started again
  (`docs/dev/02-workflow.md` §2.6).

## 7. Freshness

`git fetch origin && git rev-list --count <head>..origin/main`. When behind, merge `origin/main`
into the branch and push; the author may rebase a feature branch only where it pays and
push it with `--force-with-lease`, and a rewritten head needs a new review. Then repeat your
tier's checks and §6, because `main` may have brought a decision the pull request now
contradicts. Git flags none of these: a **taken ADR number**, **two migrations with the same
version**, a **duplicate e2e case or fixture name**, and a `TODO.md` item finished twice.

## 8. Verdict

1. **Summary:** what the pull request does, in one paragraph, and the tier.
2. **Gates:** one line each — spec in sync (✅ / ❌), CI (✅ green on `<sha>` / ❌), e2e (✅ / ❌ /
   `n/a`, no `tests/e2e/` yet), test first (✅ commit order, and in Full the mutation proof / ❌ /
   `n/a` Light), failure paths (✅ / ❌ / `n/a` Light), UI design concept (✅ and the sections
   checked / ❌ / `UI: not touched`).
3. **Test table** (Standard, Full).
4. **Findings:** per check ✅ ok, ⚠️ issue (`file:line`) or 🔧 fixed by me (commit).
5. **Blockers:** what must change before the merge that you could not fix.
6. **Merge readiness:** `ready` or `not ready` — exactly one of these words on that line, which the
   orchestrator's merge gate reads. `ready` only when every gate is ✅ or `n/a`, nothing blocks and
   no finding is open; also apply the checks of CLAUDE.md "Test and review quality".
   The words `not ready` appear nowhere else in the comment, not even quoted: the gate scans the
   whole body. Never merge: the owner or the orchestrator decides.

## 9. Post it

Reviewing a local diff (no PR yet): post nothing, return the verdict.

Post the verdict in English, after your last push, headed `## 🤖 PR quality review`:
`gh pr comment <PR> --body-file <file>`. Replace an earlier verdict with
`gh pr comment <PR> --edit-last --body-file <file>` instead of adding a second one; when your last
comment on the pull request is not the review (a `## Screenshots` comment came after it), post a
new one instead. No attribution footer. Then remove your review worktree, if you made one.
