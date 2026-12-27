# 0066 – One dependency rule

- Status: accepted
- Date: 2026-12-03
- Extends: [0001](0001-record-architecture-decisions.md)
- Amended by: [0075](0075-weekly-ungrouped-dependabot-and-a-pinned-ocp.md) (grouping and monthly cadence)

## Context

Dependabot already opens monthly pull requests for Actions, composer and npm, but each Action came as
its own pull request, every one needed a hand merge, and nothing linted the workflows themselves.

## Decision

- **Grouped updates.** Each ecosystem (`github-actions`, `composer`, `npm`) gets one pull request per
  run for its patch and minor updates, after a seven-day cooldown for a fresh release.
- **Patch and minor merge themselves.** `dependabot-auto-merge.yml` turns on squash auto-merge for a
  Dependabot pull request that is not a major update; GitHub merges it once every required check is
  green.
- **A major update is a task of its own.** Dependabot opens it separately; it is not auto-merged and
  goes on `TODO.md` as one narrow task.
- **Workflows are linted.** `scripts/workflow-lint.sh` runs actionlint and zizmor (offline) in
  `scripts/verify.sh` and in the `workflow lint` CI job. Actions stay pinned by commit SHA
  (`scripts/pins.sh`).

## Consequences

- Routine dependency churn costs no attention; a breaking change always gets a review.
- The auto-merge relies on branch protection requiring the CI checks; without it a pull request
  would merge unchecked.
- The two linters are pinned tools fetched with `uvx`, bumped by hand.

## Note 2026-12-05

Auto-merge depends on a rule that requires the `CI gate` check on `main`: without one `--auto` merges
at once. `scripts/main-requires-gate.sh` reads the active rules of `main` (a ruleset in evaluate mode
does not count; a classic branch protection counts when the token may read it), and the workflow
skips the merge with a notice when the gate is not required. It stays off until the `TODO.md` ruleset
item is done.

## Note 2026-12-27

With the repository variable `FULL_AT_TURN` set to `true`, `CI gate` judges only the quick jobs of a
pull request. The script then also asks for a rule that requires `full set` ([CI](../ci.md)).
