# 0088 – A mutation floor for the file-safety code

- Status: accepted
- Date: 2026-12-07
- Extends: [0078](0078-nightly-mutation-testing-report.md)

## Context

ADR 0078 runs mutation testing as a nightly report with no threshold and leaves a gate to a new
ADR. The code that writes sidecars, trashes and moves files, and the TypeScript that reads, merges
and queues XMP, is where a test that cannot fail costs a photo or a decision. Task honeycomb-160
asks for a floor on exactly that code.

## Decision

- **Scope.** Infection on `lib/Service/{Sidecar,Trash,Move,Safety}` (`infection-safety.json5`);
  StrykerJS on `src/logic/xmp/`, `src/logic/save-queue.ts` and `src/logic/picture-bundle.ts` with
  only their unit tests (`stryker-safety.config.json`, `tests/js/vitest.safety.config.ts`). The
  full runs of ADR 0078 stay reports.
- **Floor.** The score measured when the floor is set, rounded down to a multiple of 5 and never
  below 80: Infection `minMsi` and `minCoveredMsi` 85 (measured 88.86 %), StrykerJS
  `thresholds.break` 85 (measured 85.34 %). A floor is raised when the score climbs, never
  lowered.
- **Where it blocks.** `scripts/mutation.sh safety` runs both and fails when either is below its
  floor. The nightly `mutation-safety` job runs it, and so does the CI job of that name on a pull
  request that touches the scoped code or its tests: both runs together took about six minutes on
  four workers, under the ten-minute limit for a pull-request job. Since 2026-12-14 CI runs the
  two tools as parallel jobs (`safety-php`, `safety-ts`); the nightly job still runs `safety`.
- **Equivalent mutants** carry a one-line reason: a `// Stryker disable next-line <mutator>:`
  comment in TypeScript, and an `ignoreSourceCodeByRegex` entry with its comment in
  `infection-safety.json5`, because Infection's inline `@infection-ignore-all` drops every mutant
  of the statement, killed ones included.

## Consequences

- A pull request that weakens a test of the file-safety code fails CI instead of showing up in a
  report the next morning.
- The StrykerJS floor sits 0.34 points under the measured score; a change that adds code to the
  scoped modules needs tests that kill its mutants.
