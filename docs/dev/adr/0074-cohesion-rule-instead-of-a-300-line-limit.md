# 0074 – A cohesion rule instead of a 300-line limit

- Status: accepted
- Date: 2026-12-05
- Amends: [0059](0059-packages-and-domain-folders.md)

## Context

Review 2026-12-02 (A8) found that the 300-line limit and its warning from 251 lines cut files
along the count, not along a seam: `App.*.test.ts` and `*.more.test.ts` are splits of one
behaviour group made only to stay under the limit. The owner decided to guard cohesion, with a
count only as a backstop.

## Decision

- A source file has one reason to change. That is the rule; review applies it.
- `scripts/source-sizes.sh` stays as the backstop: a source file over 450 lines fails, one over
  400 warns. Test files (`tests/`) and the mockup have no limit.
- The package dependency test (`PackageDependencyTest`) stays unchanged.
- Interfaces with one implementation were audited (`Application.php` aliases). Each of the 23 has
  a fake or stub in `tests/php/` or keeps a layer rule (`Domain` and `Immich` own the interface,
  `Db` and `Service` implement it; `WriteCounter` lets `Service\Stats` depend on `Immich` and not
  the reverse), so none is removed.

## Consequences

- This loosens a quality guard: a source file may now reach 450 lines where 300 failed before.
- Test files that were split only for the limit may be merged where that reads better.
