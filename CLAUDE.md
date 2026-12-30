# honeycomb – Rules for AI agents

honeycomb is a Nextcloud app (PHP backend, Vue frontend) for culling RAW+JPEG photo pairs,
optimised for desktop and tablet. It is developed by AI agents; a human must still be able to read and
follow every line, so every rule that can be checked is checked by `scripts/verify.sh`.

This file is loaded in full by every session and every subagent, so it holds rules and pointers
only. **Don't grow it**: move detail into `docs/` and keep a pointer here.

## Commands

- **Before finishing and before every push:** `scripts/verify.sh` green (the tiered run: affected
  tests locally, the full e2e matrix in CI; it lists what it skipped; `--full` runs everything).
  It mirrors CI, prints one line per step and the failing step in full: convention gates (file
  size, pins, PR title and trailers), markdownlint, REUSE, php-cs-fixer, psalm, PHPUnit, eslint,
  vue-tsc, Vitest with coverage, the build and Playwright against a Nextcloud container (Docker).
  Without PHP it uses Docker.
  `scripts/mirror.sh` is the same non-Docker steps in CI order for a headless worker: one
  `PASS|FAIL <step> <s>s` line per step, the last 40 lines of the first failure, exit 0 only when
  all passed; `--fast` (convention scripts, eslint and Vitest on changed files, vue-tsc; the PHP
  steps and unused-exports when the change needs them; its last line names what it did NOT check) and
  `--from <step>` to resume. It reads the commit messages itself, so no environment is needed.
  Run `scripts/pre-push-check.sh` (title, test-first order, markdownlint, docs) green before the
  first push, post a `## Screenshots` comment on the PR of a UI PR, and start
  `/pr-review` only after the local verify is green and never while CI is pending
  (`docs/dev/02-workflow.md` §2.5).
- Open work: `TODO.md`. `/todo` adds, `/next` plans, `/status` and `/review` check, skill
  `pr-review` reviews a PR. Subagents: `honeycomb-implementer` (one task),
  `honeycomb-reviewer` (one change). Red CI: `gh run view <run> --log-failed`.
- What people read after an update: `whatsnew.md`, written with skill `whatsnew` (spec APP-007).
- The interactive mockup: open `docs/dev/mockup/index.html` in a browser; no build.

## Read first

| Topic | Document |
|---|---|
| What we build | `docs/dev/01-requirements.md` |
| What the merged code does, per feature | `docs/dev/specs/` (rules in its `README.md`) |
| Plan, milestones, open questions | `docs/dev/plan.md` |
| Branch, test, PR, review | `docs/dev/02-workflow.md` — **binding**, read before the first commit |
| How the UI looks and behaves | `docs/dev/design-concept.md` — **binding** for every UI change (ADR 0100) |
| How code is written here | `docs/dev/conventions.md` (every language), `docs/dev/03-coding-standards.md` (stack) |
| Words we use | `docs/dev/04-glossary.md` |
| Why decisions were made | `docs/dev/adr/` |

## Reading budget

Every tool result is re-read, and paid for, on each later turn.

- **Open only the section a change touches.** Start from `docs/README.md`, never read the set.
  `docs/dev/mockup/index.html` is large: grep it, read by offset.
- **Grep before you read**, and read a large file by offset.
- **Bundle independent commands into one call.** Never repeat a check whose answer cannot have
  changed.
- **Delegate by threshold:** fact-finding reads over ~10 KB, full test or CI runs, red CI logs
  and repository-wide rename sweeps go to a subagent (`Explore` to find, `model: "sonnet"` to
  run) that reports in a few lines. Judgement and spec writing stay with you.
- **Edit, don't rewrite:** change files with targeted edits, never by writing them out whole.
  An analysis you repeat becomes a script under `scripts/`.
- **One task per session**, under ~150k tokens of context. Review and clean-up run in a fresh
  session. A subagent past ~120k tokens stops and returns a hand-off.

## Non-negotiable rules

1. **Files only through `OCP\Files`** (`IRootFolder`, the user's folder). Never touch the
   file system directly, so permissions, versions and the trash bin keep working.
   The one exception, Immich assets through the Immich API, is ADR 0041.
2. **Deleting moves to the Nextcloud trash bin** and acts on a whole pair (JPEG, RAW, sidecars).
   A partial failure is reported per file and leaves a traceable state (milestone M4.1). A file
   the trash bin would not keep is deleted for good only after a warning naming it (ADR 0036).
3. **No production code before the owner signs off the mockup** (ADR 0003, milestone M0).
4. **Test first.** The failing test is its own commit before the implementation. Tests are
   deterministic: no sleep, no timing waits, no wall clock, no network. Never skip or retry a
   failing test; fix the cause. Vitest coverage gate: logic modules 95 % lines and 90 % branches
   (ADR 0006, `docs/dev/02-workflow.md` §2.3).
5. **Pinned and locked.** `composer.lock` and `package-lock.json` are committed and never edited
   by hand; Actions are pinned by full commit SHA.
6. **Write an ADR before an architectural choice:** storage format, new dependency, new table,
   public API shape (ADR 0001).
7. **Use the glossary's words** (`docs/dev/04-glossary.md`); no synonyms. New UI uses its UI words
   and the shared components (`docs/dev/design-concept.md` §4) before adding new ones.
8. **Everything in the repository is English** — code, docs, UI strings, commits, PRs, issues —
   even when the owner writes in another language.
9. **REUSE compliant.** A new file carries an SPDX header or is covered by `REUSE.toml`.
10. **Spec and code stay in sync** (ADR 0015). A behaviour change updates its spec in
    `docs/dev/specs/` in the same PR, or the PR description says `Spec-Unchanged: <reason>`. A test
    that proves a criterion is marked `// spec: <ID>.<n>`. `scripts/specs.sh` checks.
11. **Migrations are append-only:** never change or delete a published one (the 2026-12-03 squash was
    the last, ADR 0055); each change is a new migration (the release PR bumps `info.xml`) and a
    frozen schema fixture proved by `SchemaUpgradeTest`, idempotent, data through the
    `QueryBuilder`, with the database limits of ADR 0055; the same PR writes the
    release fixture `tests/fixtures/schema/release-<next>.php` (`docs/dev/releasing.md`).
12. **Feedback follows the concept:** every UI change that runs an action follows
    `docs/dev/ux/feedback-concept.md` (levels, ends, Stop, words) with its shared pieces; a
    deviation needs an ADR (ADR 0086).

## Code style

Binding: `docs/dev/conventions.md`. In short:

- Single responsibility, small public surface, one reason to change per file (hard limit 450
  lines, none for tests); side effects (files, clock, randomness) injected, never global or static.
- Names say *what*, comments say *why*, one line at most; a one-line doc comment on every export
  and public service method. No magic strings or numbers. No duplicated logic.
- Fail loud: no empty `catch`, typed errors, log through the injected logger, raw error text
  never reaches the user. No `any`, no dropped promise, no `innerHTML` or `v-html`.
- Thin backend: PHP lists, moves, trashes, writes and stores, and rechecks every path. Logic
  lives in pure TypeScript modules without DOM or network (ADR 0006).
- Vue: `@nextcloud/vue` components, `@nextcloud/axios`, no hover-only interaction, colours from
  Nextcloud CSS variables.

## Test and review quality

- **A test must fail for a wrong result.** Assert the specific error (exact type or message),
  never an assertion-free test or one that passes on an empty render.
- **Before committing, walk the degenerate states:** empty, default values and filters, the error
  path, multi-digit numbering (`2.10` vs `2.2`), ranges. Cover each that applies with a test.
- **A unit test never reads `src/` or `lib/` text** (`tests/js/**`, lint `tests/no-source-read`):
  assert classes, attributes and events; prove visual behaviour in a real-render e2e.
- **Every review suggestion is applied, or the reply says why not.** None is ignored.
- **The first commit subject describes the whole branch**: it becomes the PR title.
- **A review says `ready` only with no open finding.** It checks that new tests could not pass for a
  wrong result, what the change does in degenerate states, and that the title matches the diff.

## Workflow

1. Understand the task; read only the docs it touches, and the spec of the feature.
2. Update or add the spec (`docs/dev/specs/`), then write or extend the tests first, at the lowest
   layer that can express the behaviour, with their `// spec:` markers.
3. Implement the smallest change that makes them pass.
4. `scripts/verify.sh` is green.
5. Update the docs the change touches and delete the finished item from `TODO.md`.
   `CHANGELOG.md` is written by release-please, never by hand.
6. Conventional Commits in English, body explains why. No `Co-Authored-By` or "Generated with"
   lines. `main` changes only by pull request (`docs/dev/02-workflow.md`).
