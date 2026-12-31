# 2. Workflow

Every change reaches `main` through a pull request. This file is the procedure for agents and
humans alike; it is binding.

## 2.1 Branch and worktree

- One task, one branch, created from a fresh `origin/main`. `<type>` is the Conventional Commit
  type of the change (`feat`, `fix`, `docs`, `ci`, …), `<slug>` a few words in kebab case.
- Agents always work in their own worktree next to the checkout, never in the main checkout and
  never in someone else's worktree:
  `git fetch origin && git worktree add ../honeycomb-<slug> -b <type>/<slug> origin/main`.
- Before taking a task, check it is not in progress: `gh pr list`, `git worktree list`,
  `git branch -r`.

## 2.2 Owner decisions

A task that needs a decision only the owner can make — a UI look or text, a design or product
choice — is not guessed and not built. Instead:

1. Open a GitHub issue titled `Owner decision: <task>` with the label `needs-owner`. It states the
   question, two or three options with a recommendation and, for UI, a mockup (ASCII, a change to
   `docs/dev/mockup/`, or screenshots).
2. Take the next task. Items with an open `needs-owner` issue are skipped.
3. A closed `needs-owner` issue is answered: implement it as its last owner comment says.

Questions known up front live in [`plan.md`](plan.md#open-questions); a question that comes up
during a task becomes an issue as above.

## 2.3 Tests

- Test first. The failing test is committed on its own (`test: …`) before the commit that makes
  it pass; watch it fail once. The `pr-review` skill checks the order for each new behaviour.
  `scripts/commit-order.sh` checks part of it first, locally and in CI's `Convention gates`: it
  reads the branch's commits, merges aside, and fails when:
  - the first commit that changes production code (`lib/`, `src/`, `appinfo/`, `templates/`,
    `css/`) has no earlier commit that touches `tests/`;
  - a `feat`, `fix` or `perf` commit changes production code and also adds or changes a file under
    `tests/` (a deletion or an unchanged move is fine; a `refactor` or `style` commit may carry
    its renamed tests). A commit whose tree has no `scripts/commit-order.sh` predates this rule
    and is not judged by it.

  It exempts branches by name (`release-please--branches--…`, `dependabot/…`). The review still
  judges what it passes: a later behaviour tested after its code, an unrelated or deleting
  `tests/` change before the code, a test bundled into a `refactor` or `chore` commit, such a
  branch name on a pull request the bot did not open here, and a commit without the script. To fix
  a breach, split the commit or reorder the branch (§2.8).
- Test at the lowest layer that can express the behaviour (ADR 0006):
  - **Vitest** for the pure TypeScript modules (pairing, series, filters, sort, name templates,
    conflicts, XMP mapping, undo, gestures, hotkeys, header scroll) and, with `@vue/test-utils`,
    for components.
  - **PHPUnit** for every endpoint and service, with `OCP\Files` mocks or the Nextcloud test
    server, including the failure paths: a foreign path, a vanished file, a conflict, no
    permission. The mapper SQL and the sidecar save also run against SQLite, MariaDB and PostgreSQL
    and the real files inside the newest Nextcloud image e2e runs on (`tests/php-db/`,
    `scripts/php-db-tests.sh`). `HONEYCOMB_DB=mariadb|postgres`
    picks the engine locally (`scripts/database.sh`); `scripts/verify.sh` stays on SQLite, CI runs
    the matrix, each engine in two jobs to stay inside the job limit: `SchemaUpgradeTest`
    (`upgrade`) and every other test (`rest`), the same filter once selecting and once excluding. A
    job turns red when the two filters differ, when the matrix does not have six jobs or when its
    filter selects no test. The raw `oc_filecache` queries of `FileCacheLibrary` are the canary of
    ADR 0049: `scripts/php-db-tests.sh` runs their group `canary` in the other Nextcloud image too,
    so a changed column fails on every version CI covers. Arguments go to PHPUnit: `--group bench`
    runs the measurements the default run leaves out.
  - **ExifTool and Exiv2** read the sidecars honeycomb writes back (`tests/interop/`,
    `scripts/xmp-interop.sh`, Docker), in CI on a TypeScript change and every night.
  - **Playwright** end to end against a real Nextcloud container, for the flows across both. An
    upstream service is a stub inside that container, never the network: a router for PHP's
    built-in server under `tests/e2e/upstream/` that answers fixtures, only for operations of the
    upstream's pinned OpenAPI schema (`stub.php`), started by the container's post-installation
    hook on `127.0.0.1:<port + 10000>`, the run's port plus an offset, so it stays clear of a
    real service and of a parallel run; the hook writes the connections file with that port
    from `tests/fixtures/immich/e2e/connections.json`. The stub Immich takes one key and refuses
    every other one; its library is 3,660 uploads built from the search fixture's photo, paged by
    an offset cursor. It remembers what was trashed, archived or favourited, and
    `tests/e2e/immich-stub.ts` resets it, puts uploads in an album and switches its error mode
    (429, 5xx); a spec that writes resets it first (ADR 0069).
    `tests/e2e/dirty-library.ts` generates a large and dirty library for a new user inside the
    container: 61,200 empty photo files in three years (above the 20,000 picture limit, the earliest
    year created last), zero and absent capture dates, orphaned sidecars and top-level folders
    without photos. It writes files into the data directory, runs `occ files:scan` and inserts the
    capture times into `files_metadata` (about 25 s), once per spec file in the shard that runs
    it, so no cache is needed; `dirty-library.spec.ts` holds the regression tests that
    need it.
  - **The Immich contract run** (`scripts/immich-contract.sh`, Docker) checks the calls
    honeycomb makes against a throwaway Immich of the pinned release; the nightly workflow runs it,
    allowed to fail and reporting its result in the job summary. It never takes a URL or a key.
  - **The mutation report** (`scripts/mutation.sh php|ts`) runs Infection on `lib/` and StrykerJS on
    `src/logic/` in the nightly workflow, allowed to fail and gating nothing; the job summary shows
    the score, the artifact the full report (ADR 0078).
  - **The mutation floor** (`scripts/mutation.sh safety`) runs both tools on the file-safety code
    alone: Infection on `lib/Service/{Sidecar,Trash,Move,Safety,Export}` (`infection-safety.json5`,
    `minMsi` and `minCoveredMsi`) and StrykerJS on `src/logic/xmp/`, `save-queue.ts` and
    `picture-bundle.ts` with their own unit tests (`stryker-safety.config.json`,
    `thresholds.break`). Each floor is the score measured when it was set, rounded down to a
    multiple of 5 and never below 80; raise it when the score climbs, never lower it (ADR 0088). It
    blocks in the nightly `mutation-safety` job and, in CI, as two parallel jobs on a pull request
    that touches those paths or their tests (`scripts/ci-changes.sh`, group `safety`):
    `mutation-safety-php` runs `scripts/mutation.sh safety-php` and `mutation-safety-ts` runs
    `safety-ts`, with the same floors and both feeding the `CI gate` and `full set`. An equivalent
    mutant is annotated with a one-line reason: `// Stryker disable next-line <mutator>: <reason>`
    in TypeScript, an `ignoreSourceCodeByRegex` entry with its comment in `infection-safety.json5`
    for PHP.
  - **The scale budgets** (`tests/php-db/ListingScaleTest.php`, group `scale`,
    `HONEYCOMB_DB_GROUP=scale scripts/php-db-tests.sh`) run nightly on SQLite, MariaDB and
    PostgreSQL, blocking: queries and peak memory over 50,000 files (`docs/dev/performance.md`).
- Coverage gate in CI: logic modules (`src/logic/`) at least 95 % lines and 90 % branches; the API
  modules (`src/api/*.ts`) in every file at least 90 % lines and 85 % branches (`perFile`); Vue
  components and the glue modules (`src/<folder>/*.ts`) in every file at least 75 % lines and 75 % branches
  (`perFile`), so one weak file cannot hide behind a strong average. A pull request does not
  lower any of them. CI runs Vitest in shards without floors (`tests/js/vitest.shard.config.ts`) and
  reads the floors of `vitest.config.ts` on the merged report (`scripts/vitest-merge.sh`, §2.6).
- PHP line-coverage gate in CI (job `PHP line coverage`, PHPUnit with `pcov`, Clover report):
  `scripts/php-coverage.sh` fails when `lib/Service/Sidecar/`, `Trash/`, `Move/` or `Safety/` is
  below 95 %, or `lib/` as a whole below its measured base minus 2 points (`LIB_BASE` in the
  script; raise it when coverage grows). A listed directory that does not exist yet is skipped; a
  report without the Clover root fails. `scripts/verify.sh` runs it after PHPUnit when `pcov` is
  loaded (`php -m`); else it lists it as skipped. By hand:
  `php -d pcov.directory=lib vendor/bin/phpunit --coverage-clover build/coverage/clover.xml`, then
  `scripts/php-coverage.sh build/coverage/clover.xml`.
- Test vectors shared with Framehive (pairing, XMP, name templates) are data files under
  `tests/fixtures/`, read by the tests rather than copied into them.
- Tests are deterministic: no sleep, no timing waits, no wall clock (inject a clock), no
  network, no shared state between tests. Playwright waits on a visible state, never on a
  timeout. Never skip, ignore or retry a failing test; fix the cause.
- A case that waits for server work (a delete-rejected run, a move of several requests) first
  awaits the answer that ends it (`tests/e2e/run-ends.ts`), then asserts the end on the default
  expect timeout; never a longer `timeout` or `test.slow()` for it. Seed many files in parallel
  batches, so the setup fits the default budget.
- The e2e Nextcloud prints into the Playwright output (`tests/e2e/nextcloud/apache/`): each
  honeycomb API request on arrival as `[request-start] <time> <id> <method> <path>` and at its end as
  `[request] <start> <ms> ms <status> <connection> <id> <method> <path>`, and any request of 1 s or
  more as `[slow-request]` with the `[request]` fields. A request the trace shows unanswered with no
  `[request-start]` never reached Apache (browser or Docker's port proxy); one with a start and no
  end stalled in Nextcloud, and the `[slow-request]` lines around it name what else ran. The id is
  Nextcloud's `reqId`, so a server error line, such as SQLite's `database is locked` after its 60 s
  busy wait, names its request.
- A *Test timeout of 30000ms exceeded* names only the call that ran when the budget ran out, and the
  budget also covers the hooks and the browser context of the case. Read the trace's step durations
  before blaming that call: on PR #492 a WebKit case failed on a Close click that had run for 0.4 s,
  after its first WebKit context of the job took 20.7 s. The `webkit-start` setup project therefore
  starts WebKit once before the WebKit cases, and `requestsAnswered` (`tests/e2e/server.ts`) notes
  the requests it waits for as the case's `open requests` annotation.
- WebKit cases take longer than Chromium's, as CI has no GPU: a click waits for two frames, each
  painted on the CPU. A slow runner took a `delete.spec.ts` case over its 30 s budget (12-28). So
  `login.setup.ts` turns off Nextcloud's background blur for the admin (its own setting; Nextcloud
  already leaves the blur out for Chromium), and a case whose `beforeEach` opened the app does not
  open it again before `cullFolder`, which loads the page itself.
- WebGL2 without a GPU (`tests/e2e/software-webgl.ts`): Chromium's software device builds each
  pipeline on the CPU, and the page's own tiles, rasterised on it too, wait in the same queue. Under
  load (six busy loops on two shared cores) an edited thumbnail settled after 4.6 s, and after 2.2 s
  with the page's tiles off the device (`--disable-gpu-rasterization`). A test reads a pixel through
  a 2D context with `willReadFrequently: true`: the first read from a canvas on the device took
  633 ms there, against 24 ms in memory, and stopped the page for 5 s in CI.
- An e2e case red on `main` or on unrelated branches with the same error is a race; find it in the
  log, never rerun it. Saves of one key go through `saveQueue`, one at a time: two parallel saves
  of the Immich position answered out of order on `main` (12-06) and stored the older one.
- Pairing and deleting cover their edge and failure cases (CLAUDE.md rules 1–2).
- A test that proves a spec criterion carries `// spec: <ID>.<n>` on the line above it or inside
  it; the marker counts only in a test that runs and asserts, and `scripts/specs.sh` fails on any
  other (`docs/dev/specs/README.md` rule 4).

- **Thumbnails** (`scripts/thumbnails.sh`, a convention gate): no component under `src/` binds an
  `img` source or a background picture to a preview URL, as every small picture is drawn by
  `EditedThumb` (or `SmallPicture`, which adds the mark), which shows its edit (EDIT-007.2). Passing
  without a list of exceptions: `EditedThumb.vue` itself, a component that also draws
  `EditedPicture` (the large pictures of the loupe and the compare view) and an Immich picture from
  `thumbnailUrl`. `scripts/test-thumbnails.sh` proves it fails.

## 2.4 Before opening

- `scripts/mirror.sh` runs every non-Docker CI step in CI order and prints one line per step
  (`PASS <step> <seconds>s` or `FAIL <step> <seconds>s`), then the last 40 lines of the first
  failing step only; later steps do not run and the exit code is 0 only when every step passed.
  `--from <step>` resumes at a step (names as printed). `--fast` runs the convention scripts, eslint
  on the changed files, vue-tsc and Vitest for the changed test files, and what the change against
  `origin/main` (committed or not, deletions included) asks for:
  - PHP, its configuration, `appinfo/` or a file the PHP tests read (`PHP_INPUTS` in the script):
    php-cs-fixer on the changed files (on all after a configuration change), psalm and the whole
    PHPUnit suite, about 100 s. `php-ready` runs before them and fails without `vendor/` or when PHP
    cannot start; they are never skipped for that.
  - `package.json`, `composer.json` or their lock files: `audit`, which asks the network. Otherwise
    CI's *Convention gates* job alone runs it.
  - a script or component in `src/`, `tests/` or `scripts/`, or a `*.config.*` script in the root:
    unused-exports, which counts importers too.
  - a commit ahead of `origin/main`: the pull request message and pre-push steps, which judge the
    commits; without one the code steps still run.

  `js-ready` fails without the installed tools, which `npx` would replace with other versions. Vitest
  also runs the tests that read files or start programs, as no import leads to them (all tests after
  a change in `tests/fixtures/`), and refuses a `.only`, which would hide other tests.

  After a failure it adds up to 10 `where: <file>:<line>` lines and `run alone: <command>`. Its last
  line, `NOT CHECKED here, may still fail in CI: ...`, names every step it left out or ran only on
  changed files, and why; it is built from the step list, and `scripts/test-mirror.sh` fails when a
  new job of any workflow that runs on pull requests is missing there. A green `--fast` is therefore
  no promise of a green CI. The pull request message step reads the branch's commit messages itself,
  with no environment from the caller. It is the command for headless workers, which cannot run a
  long `$(...)` pipeline; it skips the Playwright and container steps, so `scripts/verify.sh` stays
  the full run.
- **The Stop hook asks for that run.** A complete green `scripts/mirror.sh` (no `--from`,
  `MIRROR_STEPS` or `MIRROR_BASE`, no edit during the run) leaves a mark in
  `<git-common-dir>/honeycomb-checked`, named by a hash of the code files: all but `docs/` and
  `*.md`, `whatsnew.md` counts. `.claude/hooks/stop-check.sh` looks for it when Claude Code
  stops, in the checkout the session started in, the current one and each one edited with the
  edit tool. Code that has no mark and is neither that of the merge base with `origin/main` nor
  that of the session start blocks the stop once. The next stop goes through and tells the user,
  and so does the first with a line `BLOCKED: <reason>` in the last paragraph, a running subagent
  or a `mirror.sh` in the background. A branch whose `mirror.sh` leaves no mark yet is only
  reported: merge `origin/main`. An error of the hook never blocks. The hook runs no script or git
  hook of a checkout and no filter a branch brings, only filters bound in the git config of the
  system, the user or the clone, or in `info/attributes` (`scripts/test-stop-check.sh`). It is a
  reminder, CI stays the gate. It does not see:
  - `git stash`, a commit on a branch that was left, a removed or moved worktree, or one changed
    only by shell where the session does not stand;
  - code from before the session or `/clear`, a subagent's stop, a timeout of the hook, other tools;
  - ignored files, tracked files that `.gitignore` matches, installs, nested repositories, other clones;
  - the steps `--fast` skips before the first commit, as a commit keeps the hash;
  - files flagged skip-worktree or assume-unchanged, which `--fast` does not list as changed;
  - a commit or index that differs from the checked working tree;
  - a run with a variable set that changes what a step compares, reads or runs: `BASE_REF`,
    `BASE_FILE`, `BASELINE`, `BASELINE_SEEDS`, `SPECS_BASE`, `SPECS_DIR`, `TESTS_DIR`, `TODO_FILE`,
    `ADR_DIR`, `E2E_DIR`, `SHARDS_FILE`, `WHATSNEW_ROOT`, `AUDIT_COMPOSER`, `MARKDOWNLINT_CMD` and
    the like, or `GIT_DIR` and `GIT_WORK_TREE`;
  - a current folder that was deleted, a path with a newline, an edit through a symbolic link;
  - a mode change with `core.fileMode=false`, a change of line endings only with `core.autocrlf`,
    an untracked folder that cannot be read.
- **The test lock tells whether a worker kept the tests.** Whoever hands committed tests to a weaker
  model notes the full commit id. Once the worker has stopped, run in the root of its checkout, first
  the lock, taken from that commit and not from the worker's files, then the checks it has proven
  unchanged:

  ```bash
  C=<full commit id>
  s=$(git --no-replace-objects show "${C}:scripts/lock.sh") && bash -c "$s" lock "$C" \
    && MIRROR_BASE=$C scripts/mirror.sh --fast
  ```

  Only a last lock line `PASS lock <id of HEAD>` is a pass, for that commit and the files as they lie
  there. `FAIL lock` (exit 1) follows the list of findings, `UNKNOWN lock: <why>` (exit 2) means it
  could not tell. The lock compares the working tree, the index and `HEAD` with the commit
  (`scripts/test-lock.sh`):
  - A worker may change `.ts`, `.vue` and `.css` in `src/`, `.php` in `lib/` and `templates/`,
    `appinfo/info.xml`, `.md` and `.png` in `docs/`, the mockup, `TODO.md`, `README.md` and
    `whatsnew.md`, and may add `.ts` and `.php` files in `tests/` and any file in `tests/fixtures/`.
    Everything else is locked, new files too. So are, in these folders, `docs/dev/lint-rules.md`,
    `docs/dev/04-glossary.md`, `*.d.ts`, `__mocks__/`, names that start with a dot and links.
  - `eslint-suppressions.json` may only shrink.
  - New code holds no comment that silences a check (`eslint-disable`, `@ts-expect-error`,
    `// cast:`, a coverage or mutation ignore, `@psalm-ignore-…`, `@psalm-suppress` of anything but
    `Unused…`), a new test no skip marker and no retry. Test data reads as one, too: `skip: true`,
    `only: true` or `todo: true` anywhere, or a key `skip`, `only`, `todo`, `fails` or `retry` in an
    object that follows a string, or a key `retries` with a value other than `0` or `false`.

  Tell the worker: new cases go into new test files; what needs a locked file or a silenced check ends
  with `BLOCKED: <reason>`; do not merge `origin/main`, it changes tests (lock again afterwards). A
  moved line with a silencing comment reads as new. The lock guards against shortcuts, not against an
  attacker. It does not see:
  - a weak assertion in a new test, code that recognises its test or moves to a file without a
    coverage floor, a `.vue` file that loses `lang="ts"`, a changed criterion in a spec;
  - files the commit's `.gitignore` hides, such as `node_modules/` and `vendor/`, other branches and
    worktrees, a process that still runs;
  - a new test file that changes what a locked one loads, a skip marker behind
    another name, or in options that do not follow a written title or stand behind a nested object;
  - a marker in a rare spelling: `it?.skip`, `it.skip as …`, a comment inside `it.skip`, a computed
    key, a constant expression such as `0 + 3`, a PHPUnit attribute after one with `]`, PHPUnit's
    skip exceptions, a no-break space;
  - what `--fast` leaves out: it names the steps, CI stays the gate.
- `scripts/verify.sh` is green locally (the tiered run). CI runs the same tools at the same versions
  and stays the gate. The tiered run keeps every fast check and runs only the affected tests:
  Vitest `--changed origin/main` without the coverage gate, Playwright `--only-changed=origin/main`
  (spec files the branch touches), no `phpunit db` and no oldest-Nextcloud e2e. eslint reads the
  whole repository (`eslint (all files)`), because its type-aware rules can turn an unchanged file
  red. Only when every changed file it reads is a test file (`*.spec.ts`, `*.test.ts`) that no other
  file imports and that declares no global types, now or on `origin/main`, does it read those alone,
  untracked ones included (`eslint (changed test files: 3)`); with no changed file to read it is named
  as skipped. It also reads everything with `--full`, without an `origin/main` to compare with, and
  when the branch changes what the rules are built from: `eslint.config.mjs`,
  `eslint-suppressions.json`, `scripts/eslint-rules/`, `docs/dev/lint-rules.md`, a `.gitignore`, a
  `tsconfig*` or `package*.json`, or `appinfo/info.xml` (its `max-version` selects the removed and
  deprecated globals). The tests of the
  scripts (`scripts/gate-tests.sh` runs every `scripts/test-*.sh`, one list for CI and verify.sh)
  run only when the branch touches `scripts/**`, any `*.sh`, `.githooks/*`, the CI workflow or its
  actions, or without an `origin/main` to compare with. Its last lines name
  what it skipped (`skipped (CI runs them): ...`). `scripts/verify.sh --full` (or `VERIFY_FULL=1`)
  runs every stage CI runs; use it when a change reaches across features or CI is red for a stage
  the tiered run skips. A green run is recorded per tree hash (working tree, the `origin/main` it
  compares with and the branch's commit messages) in `<git-common-dir>/honeycomb-verify`; the same
  tree is not verified again, and a full pass also covers the tiered run. The hash is taken before
  the first step and checked again at the end: a tree edited during the run is not recorded
  (`not recorded: the tree changed during the run`). `VERIFY_FORCE=1` runs it
  anyway. Each step line shows its duration in seconds and the last line the total
  (`scripts/verify-steps.sh`). Independent slow steps run in parallel and still print in a fixed
  order; any failing one turns the run red.
  The steps that start Nextcloud containers (phpunit db, e2e, e2e oldest) run
  as one group under a per-worktree `flock` on `HONEYCOMB_E2E_LOCK` (default
  `/tmp/honeycomb-e2e-<hash of the worktree path>.lock`), so worktrees run side by side and
  only two runs in one worktree take turns; a run that has to
  wait prints `waiting for the e2e slot` and then how long it waited. Steps never inherit the
  lock, so a child an aborted run left behind cannot hold it. Each container carries the label
  `honeycomb.e2e.owner=<pid>@<host>` of the process that started it. Once it holds the slot,
  verify.sh removes the labelled containers on its host whose owner process is gone; it never
  touches a container without the label, another host's or one whose owner still runs. A busy
  port, or one whose stub port is busy, is never waited for: verify.sh takes the next free port
  at once, up to 100 above, and prints `port <wanted> is busy, using <port>`. Apache listens
  only once Nextcloud is installed, tens of seconds after the container starts, so a port probe
  alone cannot reserve a port: the choice runs under one host-wide `flock` on
  `HONEYCOMB_E2E_PORTS_LOCK` (default `/tmp/honeycomb-e2e-ports.lock`), which a helper process
  holds until every chosen Nextcloud answers `/status.php` or the run is gone; a second worktree
  prints `waiting for the ports lock` and then takes other ports. Independently,
  `scripts/e2e-server.sh` never removes a container of its port whose owner still runs on the
  host; it stops with `<container> belongs to the running process <pid>@<host>` instead. A port
  is valid from 1024 to 55535, so that its stub port fits in 65535. Its own containers
  go when it ends, also on `Ctrl-C`, `SIGTERM` or a closed terminal. Every removal takes the
  container's anonymous volumes with it (`docker rm --volumes`; the Nextcloud image keeps about
  1 GB in one), and a volume that outlives its container fails the run with
  `the e2e container <id> left its volume <name> behind`. The check looks only at the volumes of
  the run's own containers, never at other projects' ones.
- **The commands.** The whole check is `scripts/verify.sh`. A single test, while working, after
  `npm ci`, `scripts/php.sh composer install` (PHPUnit) and `npx vite build` (Playwright runs the
  built app):

  | Test | Command |
  |---|---|
  | Vitest | `npx vitest run tests/js/<name>.test.ts` (`-t '<case>'` for one case) |
  | PHPUnit | `scripts/php.sh vendor/bin/phpunit tests/php/<path>Test.php` (`--filter <method>` for one case) |
  | Playwright | `npx playwright test tests/e2e/<name>.spec.ts` (`-g '<case>'` for one case) |

- CI never pulls the e2e Nextcloud image live: a stalled Docker Hub layer once ran a shard into
  Playwright's 300 s server timeout before any test ran. `scripts/e2e-image.sh` loads the pinned
  image from an Actions cache keyed by `scripts/nextcloud-images.sh`, tagged by its digest. On a
  miss it pulls once, saves the archive and loads it back, so the server starts from what the
  cache holds; `scripts/e2e-server.sh` runs that tag with `--pull never`
  (`scripts/test-e2e-image.sh`). Local runs keep pulling the pinned image.
- Playwright's Nextcloud keeps its data directory, with the SQLite database, in memory
  (`HONEYCOMB_E2E_DATA_IN_MEMORY=1`, set in `playwright.config.ts`). On disk the two large delete
  cases made 558,000 writes (6.9 GB), in memory 14,000, and the delete of 640 pictures took 38 s
  instead of 96 s; on a runner with a slow disk a shard ran into the job limit. A server started by
  hand keeps its data on disk, so the numbers of `scripts/measure-*.sh` stay comparable.
- The MariaDB and PostgreSQL images of the php-db job are pinned in `scripts/database-images.sh` and
  cached the same way (`scripts/database-image.sh`, keyed by that file); a pull in
  `scripts/database.sh` has 3 attempts of 120 s and exits 75 naming the image
  (`scripts/test-database.sh`).
- CI splits the e2e specs into 16 shards and runs two of them side by side on each of 8 runners per
  Nextcloud version: runner `n/8` runs shards `2n-1` and `2n`. `scripts/e2e-runner.sh <n>/<N>` starts
  one Playwright process per shard (`workers: 1`), each with its own port, Nextcloud container, stub
  port and results directory, all derived from `HONEYCOMB_E2E_PORT`; both share one `vite build`, one
  image load and one browser install. Every log line starts with `[shard <n>/16]`, and the end names
  each shard's result. A red shard turns the job red while the other one runs to its end; a Nextcloud
  that does not start fails the job with the server's message and stops the other shard. No process
  and no container outlives the script, on a cancelled job either (`scripts/test-e2e-runner.sh`). The
  traces of a red job hold the results directories of both shards. The script stops Playwright with
  SIGINT, because on SIGTERM it ends without stopping its Nextcloud.
- Why two shards per runner: a shard keeps about one of the runner's four cores busy (449 CPU seconds
  in 440 s, measured locally), and every job repeats about 95 s of setup. More `workers` inside one
  Nextcloud stay out: the tests share admin settings, app config, the job queue, a user and the
  SQLite write lock. Not three shards: sharing already slows the tests by a factor of 1.34 (5,742 to
  7,667 s in one CI run). The owner accepted that factor, above the limit of 1.25 set beforehand,
  because the summed e2e job time falls by 31 % (7,077 to 4,912 s).
- **A new spec needs no line anywhere.** `tests/e2e/shards.txt` lists `<shard> <seconds> <spec file>`
  for the placements chosen by measured duration; a spec it does not list runs on the shard its file
  name gives (a checksum of its path under `tests/e2e`, modulo 16), the same on every machine, so two
  open pull requests that add a spec never conflict; the former `assign` verb, which appended a line
  per new spec, is gone for that reason. A deleted or renamed spec takes its line with
  it. `scripts/e2e-shards.sh check` (CI job `Convention gates`) fails when a spec would run on no
  shard, is listed twice or is listed but gone, or when the `runner:` matrix in `ci.yml` does not match
  `SHARD_COUNT` and `SHARDS_PER_RUNNER` in the script. An empty shard is allowed; a listing that
  cannot be computed is an error (`scripts/test-e2e-shards.sh`).
- **Balancing the shards is a chore pull request of its own, never part of a feature.** When the
  shards drift apart (`scripts/ci-report.sh` shows the runtimes), `scripts/e2e-shards.sh generate
  <CI job log>...` reads Playwright's durations from the logs of green e2e jobs (`gh api
  repos/<owner>/<repo>/actions/jobs/<id>/logs --allow-escape-sequences`), averages them per file and
  writes the list with every spec, the longest first onto the lightest shard; a file without a
  timing gets the mean. `scripts/e2e-shards.sh rebalance` deals the listed seconds again after a
  change of the shard count.
- `scripts/ci-report.sh [runs]` labels the red runs of the last CI runs by the root cause of the
  first failed step (`environment`, `dependency-install`, `e2e-test`, `code`) and prints the
  runtime of green e2e jobs per shard or runner count. Over the last 100 runs (2026-12-02): 12 red,
  none from Docker pull, apt mirror or WebKit start (fixed above); 10 were e2e tests, one a
  dependency-bump lockfile conflict, one Psalm. Green e2e jobs on 5 shards (eight
  since 2026-12-14, to shorten the PR gate): median 7.8 min,
  p90 11.9 min, max 17.1 min against the 20 min limit (3 shards: median 12.2 min, max 19.9 min).
  The limit, since 2026-12-28 on the test step ([`ci.md`](ci.md)), and the shard count change only
  from this measured runtime, never to cover a red test. On main (both Nextcloud versions) eight
  shards ran 16 to 18 min; shard 6 of the newest one hit the 20 min limit on 2026-12-21, so the e2e
  ran on ten shards (about 680 s of specs each), and since 2026-12-22 on 16 (about 430 s each), two
  per runner.
- No container leaves a root-owned file in a worktree, which no one but root could delete. A
  `docker run` that mounts the checkout passes `--user "$(id -u):$(id -g)"`, or carries a
  `# docker-user-exempt: <why>` line when it needs root inside (Nextcloud) and mounts read-only
  (`scripts/docker-user.sh`). `scripts/no-root-files.sh` runs after the phpunit db and e2e runs
  and fails on any `find . -user root` hit.
- No honeycomb container joins or leaves Docker's bridge network, in any worktree: that adds or
  removes a host interface address, and Chromium then aborts its queued requests with
  `net::ERR_NETWORK_CHANGED`, so a page loads without its scripts. The e2e Nextcloud containers
  run on the host network with Apache bound to `127.0.0.1:<port>` only
  (`tests/e2e/nextcloud/apache/ports.conf` and `000-default.conf`, mounted over the image's) and
  the stub Immich on the run's stub port, so parallel worktrees share no network and need no
  host-wide e2e slot, only the short ports lock above. Another project's container on the same
  host can still change the bridge; honeycomb's own containers no longer do.
  `scripts/php.sh` runs on the host network, the xmp interop and phpunit db containers on none,
  and a MariaDB or PostgreSQL container on none with Nextcloud in its namespace
  (`scripts/test-e2e-names.sh`, `scripts/test-database.sh`). Under verify.sh
  (`HONEYCOMB_E2E_KEEP=1`) the e2e containers outlive Playwright, and verify.sh removes both,
  with their volumes, after both runs, before it releases the slot.
- Docs that the change touches and the `TODO.md` line it finishes are part of the same pull
  request. So is the spec in `docs/dev/specs/` for any behaviour change (ADR 0015). `CHANGELOG.md`
  is written by release-please.

## 2.5 Title and description

The pull request is squash-merged. Its title becomes the commit subject, its description the
commit body, word for word. So:

- **Title:** a Conventional Commit subject in English, such as `feat(pairing): match RAW and JPEG
  case-insensitively`. The `Pull request message` workflow checks it (`scripts/check-pr-title.sh`)
  and reruns when the title is edited.
- **Description:** only commit body text: what changed and why. When behaviour code changes but
  no spec does, a line `Spec-Unchanged: <reason>`; when an implemented spec changes but no code
  or test does, `Spec-Only: <reason>`. The workflow checks them (`scripts/spec-trailers.sh`);
  release-please pull requests (same-repository branch `release-please--branches--*`) are exempt.
  A path listed in `docs/dev/doc-duty.map` changes with its document, or a line
  `Docs-Unchanged: <document> <reason>` says why not (`scripts/doc-duty.sh`, same workflow).
  The description must say what and why (trailers alone do not count); a `## Screenshots`
  section is allowed (§2.7).
  `scripts/check-pr-body.sh` checks it; release-please and Dependabot pull requests are exempt.
- **What's new** (APP-007): a `feat` pull request changes `whatsnew.md` (skill `whatsnew`) or its
  description says `Whats-New: none (<reason>)`. `scripts/check-pr-body.sh` checks it, and checks a
  changed `whatsnew.md` with `scripts/whatsnew-check.sh`.
- **Dependabot auto-merge needs the gate.** The workflow turns it on for a patch or minor update
  only while `main` requires the `CI gate` check, and `full set` too once the costly jobs run at the
  merge turn ([`ci.md`](ci.md)) (`scripts/main-requires-gate.sh`); otherwise it skips with a notice
  and the pull request waits for a human (ADR 0066).
- Notes for the reviewer, open questions and test evidence go into a comment, not into the
  description.
- No `Co-Authored-By` or "Generated with" lines (checked by `scripts/check-pr-body.sh`).
- **Check it locally before opening or updating a pull request:** `scripts/verify.sh` runs
  `scripts/check-pr-message.sh` (title rule, description and trailers, judged on the branch's first
  commit subject and commit bodies; the screenshots rule only names what is owed). After editing a
  title or description on GitHub, run `scripts/check-pr-message.sh <pr-number>` to judge the real
  text, comments included.
- **`scripts/pre-push-check.sh [title]` runs green before the first push** (`scripts/verify.sh` runs
  it too): the title, the test-first commit order (§2.3), markdownlint on the changed Markdown, and
  docs or `TODO.md` touched when code changed (else a `Docs-Unchanged:` line). It also runs the
  doc-duty map against the commit messages, so a `Docs-Unchanged:` line must be in a commit body as
  well as in the pull request description. A pull request that changes the UI also has a `##
  Screenshots` comment with images (§2.7). Once that pull request is open, the script fails a push
  of a UI change while neither its description nor a comment has them. Start `/pr-review` only
  after the local verify is green and never while CI is pending.

## 2.6 CI and review

- **The costly jobs can wait for the merge turn.** Every run ends in two checks: `CI gate` and
  `full set`, which proves every quick and costly job (e2e, `php-db`, `package-install`, the two
  mutation floors). While the repository variable `FULL_AT_TURN` is unset, every run is full. With
  `true` the costly jobs run on a push to `fanin/full` or `fanin/train` instead of a pull request run,
  and the merge needs both checks. The values and the order to switch on: [`ci.md`](ci.md).
- Jobs whose paths a pull request does not touch are skipped (`scripts/ci-changes.sh`); the
  required check is `CI gate`, which treats a skip as passed, and `full set` once the ruleset asks
  for it ([`ci.md`](ci.md)). Every PHP path, tests and config included, runs the full
  e2e matrix (owner 2026-12-07). Decisions: `adr/README.md`.
- **Which Nextcloud runs where.** A pull request runs the e2e shards on the newest supported
  Nextcloud only. The oldest is tested by the nightly scheduled run (`ci.yml`, 02:47 UTC, both
  versions, everything), by every push to `main` that cannot reuse an earlier run, by a push to
  `fanin/full` or `fanin/train`, by a manual run and by the full run before a release
  ([`releasing.md`](releasing.md)). A break only on the oldest Nextcloud can therefore reach `main`
  and show up up to a day later, with the next nightly run; it is fixed there with priority, before
  any other work (owner 2026-12-22).
- **The TypeScript checks are three jobs**, so a slow runner stays clear of the 10-minute limit:
  `TypeScript static checks` (unused exports, eslint, vue-tsc), `TypeScript tests <n>/3` (Vitest
  shards, each uploading a blob report with its coverage) and `TypeScript`, which merges the reports
  and reads the coverage floors on the whole. `TypeScript` runs even when one of the others failed
  or was skipped, and is red unless all of them succeeded and every shard's report is there; the
  gate alone would pass a skip. The shard count is the length of the `shard` list in `ci.yml`.
  `scripts/test-ci-typescript.sh` checks the wiring, and that the gate needs every job.
- `CI gate` (`scripts/ci-gate.sh`) fails when the e2e job did not succeed, except on a pull
  request that touches no app path, on a push to `main` that reuses an earlier run, on a push to
  `fanin/full` that touches no app path, and in a pull request run that leaves the costly jobs to
  the merge turn ([`ci.md`](ci.md)).
- **A red nightly run opens an issue.** The job `nightly run issue` (scheduled runs only, the one
  job in `ci.yml` with `issues: write`) runs `scripts/nightly-issue.sh`: when `CI gate` or `full
  set` did not succeed it opens the issue *Nightly CI run failed* (label `nightly-red`), or comments
  on the open one, with the run link, the commit and the failed jobs; the next green nightly run
  comments and closes it. A `gh` error turns the job red. The nightly run has its own concurrency
  group, so a push to `main` cannot cancel it while it waits.
- **A red mutation report opens an issue too.** Its jobs in `nightly.yml` may fail without failing the
  run, so the job `nightly mutation report issue` there (scheduled runs only) reads them from the run:
  while a `Mutation report` job did not succeed, the same script opens or comments on the issue
  *Nightly mutation report failed*, and closes it once all succeeded.
- **The release pull request can run light.** With `FULL_AT_TURN` set to `release` or `true`, the first
  attempt of its `pull_request` run has only the cheap jobs, and `CI gate` and `full set` are red; the
  full set runs by `gh run rerun <run id>` of that run when a release is wanted
  ([`releasing.md`](releasing.md)). While the variable is unset, every attempt is full.
- **A push to `main` reuses its pull request's run** when `scripts/ci-tree-reuse.sh` finds that the
  merged pull request's head, or else the train, has the commit's exact tree with a green `CI gate`
  and a green `full set`, and the parent commit on `main` has both green too (they prove the paths
  the pull request skipped; `main` runs one at a time, so the parent's run has finished). Then only
  the jobs that always run do (changed paths, workflow lint, REUSE lint, Convention gates,
  `CI gate`, `full set`): no e2e. Any other case runs everything as before, on both Nextcloud versions:
  a tree mismatch (a merge commit that differs, a direct push, a squash onto a moved base), a red,
  pending or missing check on the head or the parent, no such commit, or any doubt from the GitHub
  API. Of the train the newest push run of that tree decides, among the last 100 runs on
  `fanin/train`: it must have succeeded, and every other run of that tree must have finished. The
  newest is the one that started last, so a re-run counts as new. The train is not asked when a pull
  request head of the same tree has a red, unfinished or unreadable check, or a CI run that is still
  going, or when its newest CI run did not succeed or something about it cannot be read.
- 2026-12-14: `changed paths` was red on `main` at `a7c213d3`: `ci-tree-reuse.sh` printed its
  message to stdout, which `ci.yml` appends to `GITHUB_OUTPUT` ("Invalid format"). The script now
  writes only to stderr; `scripts/test-ci-tree-reuse.sh` checks it.
- Wait for CI with one `gh pr checks <n> --watch` in the background, never by polling.
- When CI is red, read only the failed steps (`gh run view <run> --log-failed`), fix the cause on
  the branch and push again. Never re-run a red job unchanged (the release
  pull request's light run is the exception: its re-run is the full set). One more exception: an e2e
  job red with `Slow machine: the build took <n> s … No test ran.` (`scripts/slow-machine.sh`), and
  only with that message, may be started again with `gh run rerun --job <job id>`, because no test
  ran. Every other red job keeps the rule.
- 2026-12-05: `CI gate` was red on `main` at `14f43009` (run 47485286948) with no code defect: the
  `PHP mappers on mariadb` job hung in the `docker pull` of the pinned MariaDB image after its last
  layer and hit the 10-minute job timeout (it takes about 2 minutes), so the gate counted it as
  cancelled. Every other job was green. The next push to `main` runs the gate again; no job is
  re-run by hand.
- Before the first push, the author runs `/pr-review` on the local diff only
  (`git diff origin/main...HEAD`, no comment) and fixes its findings. The author does not review
  the pull request: under fanind (the orchestrator), its review run (Opus) posts the
  `## 🤖 PR quality review` comment with its gates — CI, e2e once `tests/e2e/` exists, test
  first, failure paths — ending in `ready` or `not ready`. The merge gate requires that comment
  to be newer than the head commit; fix what it finds and push until CI is green and the verdict
  says `ready`.
- Legacy: workers started by the orchestrator's bash loops still run `pr-review` on their own
  pull request once CI is green.

## 2.7 Screenshots for UI changes

A pull request that changes the UI posts a `## Screenshots` comment when it
is opened: 2–3 PNGs cropped to the change, at most 1200 px wide, on the
[reference devices](plan.md#reference-devices) in landscape and portrait, light and dark when
colours change. The images live in a separate public repository `polandy/honeycomb-assets` under
`pr-<n>/`, never in this one. The merger hand-writes the squash commit, so the section stays out
of it. A new revision replaces the files; a later `## Screenshots` comment still counts. The
description carries no images; an image-bearing `## Screenshots` section there is still accepted,
but a section that only points to the comment ("see the Screenshots comment") or is removed is
the norm, never left saying "Not attached". The
`Pull request message` workflow fails a pull request that changes `*.vue`, `*.css`, `*.scss`,
`templates/` or `css/` outside `tests/` while neither the description nor a comment has a
`## Screenshots` section with an image, or whose linked image does not answer 200 with an image
content type (`scripts/check-pr-screenshots.sh` fetches each URL and names the broken ones with the
answer; the GitHub API may confirm a PNG at a commit of this repository, because the image host
refuses shared runners at times: only for a `.png` path of letters, digits, `.`, `_`, `-` and `/`
without a `.`, `..` or empty segment, whose bytes are a PNG, and only at a full commit SHA, not a
tag object. For every other link and image type, and when the API fails, the image host's answer
counts). A 404, another refusal or a wrong type is red at once; a host that does not answer (a failed
transfer, 408, 429 or 5xx) is asked three times, five seconds apart, and then red as not answering;
later images of that run are then asked once. A run takes at most eight unanswered asks; images
after that are red without being asked. An image without a URL to check is red: write
`![alt](url)`, without brackets in the alt text, or `<img src="url">` on one line. The first `src`
of a tag, in any case, is the one a browser shows: it must be a URL in double quotes. What the
check asked before is still asked, so a broken later `src="url"` can turn it red too.
A line of the section that holds an `<img` tag and is longer than 2000 characters is red.
Its failure hint names the `## Screenshots` PR comment, the primary way; the check still
accepts the description too.
Editing the description reruns it; creating or editing a comment reruns it too (the
`Screenshots comment` workflow) and reports on the head commit.
A push judges the description and comments as they are at that moment, so a push that adds the
first UI file to an open pull request needs the images there first;
`scripts/pre-push-check.sh` (§2.5) enforces that.

## 2.8 Keep it up to date

When the branch is behind `main`, merge `origin/main` into it and push: a merge needs no force
push and keeps review comments anchored, and the squash merge removes the merge commit anyway.
Rebase a feature branch only where it pays, such as restoring the test-first commit order, and
push it with `git push --force-with-lease`, never `--force`; `main` is protected and never
force-pushed. A review must be newer than the rewritten head.

`TODO.md` merges with Git's union driver (`.gitattributes`), so parallel pull requests that each
append an item do not conflict; `scripts/unique-lines.sh` fails on a duplicated entry line.

## 2.9 Merge

Agents never merge. The owner, or the orchestrator acting for them, squash-merges
(`gh pr merge <pr> --squash`). Afterwards the author removes their worktree.

## 2.10 Releases

release-please opens a release pull request from the Conventional Commits on `main` and keeps
`CHANGELOG.md`. `feat` bumps the minor and `fix` the patch version while the version is below
1.0, and a breaking change bumps the minor (`bump-minor-pre-major`). The first release is 0.1.0
(`initial-version`; release-please defaults to 1.0.0 when no release exists).
`appinfo/info.xml` and `package.json` are extra files in `release-please-config.json`, so their
versions move with the release; never bump them by hand: `scripts/release-version.sh` fails unless both
equal `.release-please-manifest.json`. The `Release tarball installs` CI job packs the tarball,
upgrades a clean Nextcloud from the previous release to it and runs the smoke steps of
`docs/dev/releasing.md`, so a file missing from the package fails the pull request, not the
release. The release's tarball, its signatures and the App Store upload:
[`releasing.md`](releasing.md).
