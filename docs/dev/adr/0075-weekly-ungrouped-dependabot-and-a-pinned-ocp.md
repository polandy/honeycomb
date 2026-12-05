# 0075 – Weekly ungrouped Dependabot and a pinned `nextcloud/ocp`

- Status: accepted
- Date: 2026-12-05
- Amends: [0066](0066-one-dependency-rule.md)

## Context

ADR 0066 grouped each ecosystem's patch and minor updates into one monthly pull request. A
security update then waited for the month and for the other updates of its bundle to go green, and
`nextcloud/ocp` was the one dependency `scripts/pins.sh` let ride a moving branch (`dev-stable35`).

## Decision

- **Weekly, one pull request per dependency.** Dependabot checks each ecosystem weekly and opens no
  group, so a failing update blocks only itself. The seven-day cooldown and the auto-merge of patch
  and minor updates of ADR 0066 stay; a major update stays a task of its own.
- **`nextcloud/ocp` is pinned to a release tag** (`35.0.3`) like every other dependency, and
  `scripts/pins.sh` no longer exempts it. The lock held the tag's commit already.

## Consequences

- More, smaller pull requests; auto-merge keeps the cost of the routine ones at zero.
- A new `nextcloud/ocp` release arrives as a Dependabot pull request instead of a silent branch move.
