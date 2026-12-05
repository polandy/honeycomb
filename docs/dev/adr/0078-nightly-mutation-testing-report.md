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
- **Pinned, outside the lock files.** The script installs the exact versions it names
  (`composer global require`, `npm install --no-save`), so `composer.lock` and `package-lock.json`
  and the dependency set of the build stay unchanged. Dependabot does not see them; the versions in
  `scripts/mutation.sh` are bumped by hand.
- **No threshold yet.** No minimum score is set. After two to four weeks of reports the owner
  decides whether a gate follows, and on which modules and score; that is a new ADR.

## Consequences

- A low score is information, not a failure; a surviving mutant in a logic module is a candidate
  for a test, per the rule that a test must fail for a wrong result.
- The jobs are slow (up to an hour); the nightly schedule absorbs that.
