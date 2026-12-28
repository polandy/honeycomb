# 0078 – A nightly mutation-testing report, not a gate

- Status: accepted
- Date: 2026-12-05
- Extends: [0006](0006-thin-php-backend-logic-in-typescript.md)

## Context

Line and branch coverage (ADR 0006) show which code the tests run, not whether they would fail for
a wrong result. Mutation testing changes the code and counts the changes the tests catch. The
project-potential report of 2026-12-02 (measure 12, owner decision 5) asks for the numbers first
and a gate decision after two to four weeks.

## Decision

- **Tools.** Infection runs on `lib/` with the PHPUnit suite (`infection.json5`); StrykerJS runs
  on `src/logic/` with Vitest (`stryker.config.json`). Both are new tools, so this is their ADR.
- **Nightly, not on a pull request.** The `Nightly` workflow runs `scripts/mutation.sh php` and
  `scripts/mutation.sh ts` as two jobs that may fail and never block. Each job summary ends with
  the tool's score table; the full report (HTML and JSON) is the artifact `mutation-php` or
  `mutation-ts`, kept 30 days.
- **TypeScript runs as four shards.** Measured on run 49143052188 (2026-12-13): 18,025 mutants in
  199 files, the Vitest runner with `coverageAnalysis: "perTest"` and 4 workers on the 4-core runner;
  the initial test run took 4 min 23 s, and the 60-minute timeout cancelled the run. 21 % of the
  mutants (3,777) were static, which `perTest` cannot narrow, so each ran the whole 6,380-test suite
  and cost an estimated 85 % of the time. The fix is `"ignoreStatic": true` (Stryker lists them as
  Ignored, so they are visible, not dropped) plus `MUTATION_SHARD=<i>/<n>` in `scripts/mutation.sh`:
  the `mutation-ts` job is a matrix of four disjoint slices of `src/logic/` (largest files dealt
  round-robin, about 4,800 mutants each) on four runners, and `mutation-ts-merge` joins the shards'
  JSON reports with `scripts/merge-mutation-reports.mjs` into the artifact `mutation-ts` and a score
  in the job summary. A shard took 29 min locally on 4 workers (3 min 14 s initial run). The merged
  report has no HTML; each shard artifact `mutation-ts-<i>` has one. The file-safety floor
  (`stryker-safety.config.json`, ADR 0088) is untouched.
- **Red is reported (2026-12-28).** The shards had failed their initial test run unseen. The
  report still blocks nothing, but a job of it that does not succeed opens an issue
  (`docs/dev/02-workflow.md` §2.6). The initial run of the whole suite in one worker had also outgrown
  StrykerJS's limit of 5 minutes, so `dryRunTimeoutMinutes` is 15; no test's own timeout changed.
- **Pinned, outside the lock files.** The script installs the exact versions it names
  (`composer global require`, `npm install --no-save`), so `composer.lock` and `package-lock.json`
  and the dependency set of the build stay unchanged. Dependabot does not see them; the versions in
  `scripts/mutation.sh` are bumped by hand.
- **No threshold yet.** No minimum score is set. After two to four weeks of reports the owner
  decides whether a gate follows, and on which modules and score; that is a new ADR.

## Consequences

- A low score is information, not a failure; a surviving mutant in a logic module is a candidate
  for a test, per the rule that a test must fail for a wrong result.
- The PHP job is slow (up to an hour) and the TypeScript shards about half an hour each; the nightly
  schedule absorbs that.
