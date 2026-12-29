# CI

When the costly jobs run, then how CI gets its container images.

## The merge turn

The CI workflow (`.github/workflows/ci.yml`) has quick and costly jobs. The repository variable
`FULL_AT_TURN` decides when the costly ones run:

| Value | Effect |
|---|---|
| unset, or anything not listed here (`TRUE`, `1`, ...) | every run is full, the release pull request too |
| `release` | only the release pull request runs light; every other run is full |
| `true` | an ordinary pull request runs the quick jobs only, the costly ones run on a push to `fanin/full` or `fanin/train`; the release pull request runs light |

### Switch it on

The order matters, because GitHub merges a pull request without a check that is not required:

1. Merge the change that adds `full set`. The variable is unset, so nothing runs less than before.
2. Require `full set` next to `CI gate` in the ruleset of `main`. Every full run reports both. The name
   `full set (at the merge turn)` never belongs in the ruleset.
3. Only then set `FULL_AT_TURN`, to `release` or to `true`.

With `true`, check on the first pull request that `full set` from the push to `fanin/full` satisfies
the required check. If it does not, delete the variable: every run is full again. On the way back from
`true`, keep `full set` required after the variable is deleted until the open pull requests have run
again.

### The costly jobs

| Job in `ci.yml` | What it proves | Measured |
|---|---|---|
| `e2e` | build and Playwright, on every Nextcloud version of the run | 4,912 job seconds for the 8 runners of one version (run 51098687321, 2026-12-22) |
| `php-db` | the PHP mappers and the schema upgrade on SQLite, MariaDB and PostgreSQL | 3.7 to 8 min of tests per database plus 2 min of setup (2026-12-26, before the split into two parts) |
| `mutation-safety-php`, `mutation-safety-ts` | the mutation floors of the file-safety code | about 6 min for both (2026-12-07) |
| `package-install` | the release tarball installs into a clean Nextcloud | no recorded time; it builds the app and starts a Nextcloud, like an e2e runner |

Every other job is quick and stays on every push.

**Time limits.** In a job that downloads its setup and then runs tests, the limit that catches a hang
sits on the test step; the job limit is a wider backstop, so a slow checkout or download does not cut
off green tests. `TypeScript tests` keeps its 10-minute job limit, so only 5 minutes are sure for its
setup. The step limits come from measured times; `scripts/test-ci-typescript.sh` lists these jobs (a
new one is added there) and checks both limits.

**Stalled git transfers.** git has no limit for a transfer that stops, so `actions/checkout` would
wait until the job's limit and never retry. Every workflow that checks out sets
`GIT_HTTP_LOW_SPEED_LIMIT: 1` and `GIT_HTTP_LOW_SPEED_TIME: 30` in its `env` (`scripts/pins.sh`):
under one byte a second for 30 s ends the fetch, and checkout tries up to three times. A server that
is still preparing the pack sends a keepalive every 5 s, which stays above the limit. It does not
cover a connection whose TLS handshake never completes.

### Which run starts what

| Run | unset | `release` | `true` |
|---|---|---|---|
| Pull request of this repository | full | full | quick jobs |
| Pull request of a fork | full | full | full |
| Release pull request, first attempt | full | light | light |
| Release pull request, re-run | full | full | full |
| Push to `fanin/full` or `fanin/train` | full | full | full |
| Push to `main`, nightly, manual | full, or reuse on `main` ([§2.6](02-workflow.md)) | the same | the same |

"Full" is every quick and costly job whose paths changed. `fanin/full` takes the head of one pull
request at its merge turn, `fanin/train` a commit that joins several. Each ref has one run at a time;
a newer push cancels the older one. GitHub gives a fork's run no repository variables, and
`scripts/ci-turn.sh` also checks that the head is from this repository.

- **The release pull request** is only the branch `release-please--branches--main--components--honeycomb`
  of this repository, opened by `polandy-release[bot]`. Any other pull request from a branch that
  starts with `release-please--` runs everything, on both Nextcloud versions.
- **Changed paths.** With `true`, a push to `fanin/full` skips a job whose paths did not change since
  the merge base with `main`, as a pull request run does. The list comes from the compare API; an
  error, an empty list, 300 files (the most the API lists) or a list with
  `.release-please-manifest.json` (a release) runs everything. `fanin/train` never skips by path.
- **The quick jobs run again on `fanin/full`.** Its checks are the newest of their name on the pull
  request's head, so a skipped one would hide a red or unfinished one of the pull request run.
  `Convention gates` runs its pull request steps there too, against `main`. `commit-order.sh` sees the
  branch name `fanin/full` there, so a Dependabot head has no exemption from it.
- **What is tested.** Both refs test the pushed commit as it is; a pull request run tests its merge
  with `main`. So the head must contain the current `main` at its turn; otherwise the merged tree
  was not tested before the merge, and `main` runs everything.
- **`fanin/train` takes joined commits only**, never the head of a single pull request: the pull
  request steps of `Convention gates` do not run there, so its check would replace a stricter one.
- **Nextcloud versions.** Both refs run the e2e on the oldest and the newest Nextcloud.

### The two summary checks

- **`CI gate`** judges the jobs of its run. When a pull request run leaves the costly jobs out, its
  output says that the full set did not run.
- **`full set`** (`scripts/ci-full-set.sh`) needs every other job, quick and costly, and always runs.
  It is green only when each one succeeded on this commit, or was skipped for a reason the script
  checks: the run reads changed paths and none of that job changed, or `main` reuses a proven tree.
  Workflow lint, REUSE lint and Convention gates may never be skipped. Anything else is red: a
  failed, cancelled or unexplained skipped job, failed changed paths, the light release run.

GitHub counts a skipped required check as passed, and a red check can keep a pull request blocked
after a green one of the same name (release pull request #973). So a pull request run that leaves out
the costly jobs reports as `full set (at the merge turn)`. The name `full set` is then missing on the
commit, and a missing required check blocks the merge until the merge turn reports it.

`scripts/test-ci-full-set.sh` plays whole runs of `ci.yml` with its own conditions and names, and
fails when a check named `full set` is green or skipped without the jobs behind it.

### Who reads the checks

Main reuse (`scripts/ci-tree-reuse.sh`) and the release gate (`scripts/release-gate.sh`) accept a
commit only with a green `CI gate` **and** a green `full set`. Dependabot auto-merge
(`scripts/main-requires-gate.sh`) needs a rule on `main` for `CI gate` and, with `true`, for `full set`
too; without them it stays off. The nightly run
(`scripts/nightly-issue.sh`) reads both checks from its jobs, opens its issue when either is not
green or is missing, and names both results.

## CI images

CI must not fail because Docker Hub does not answer. On 2026-12-16 every Docker Hub pull on the
GitHub-hosted runners answered `401 Unauthorized` (the runner's own credentials, not ours) and
the e2e shards, the package install and the XMP interop went red with no code cause.

### How an image is pulled

Every image is pinned by digest (`scripts/pins.sh`). A script never runs `docker pull`, or a
`docker run` that pulls, on its own: it asks `image_resolve` (`scripts/image-registry.sh`) for the
reference to run.

1. An image already in the local Docker store is used as is.
2. Otherwise it is pulled **by the same digest** from each registry in `IMAGE_MIRRORS` (default
   `mirror.gcr.io`, Google's pull-through cache of Docker Hub). The digest makes the copy
   identical, so a mirror cannot serve other content.
3. Only when no mirror serves it, Docker Hub is the fallback.

Each pull is bounded by `IMAGE_PULL_SECONDS` (120). The Actions cache of saved images
(`scripts/e2e-image.sh`, `database-image.sh`, `xmp-interop.sh`) stays in front of this: a cold
cache, the first run after a pin change, is the only run that pulls. The `reuse` job runs
`uvx --from reuse==<version>` (PyPI) and needs no image. `scripts/php.sh` pulls the composer
image only on a machine without PHP.

`mirror.gcr.io` caches images that were pulled through it; an image it does not hold falls back
to Docker Hub. An image of another registry (`ghcr.io/...`) has no mirror path and needs none.

### The guard

`scripts/image-mirrors.sh` (CI job `conventions`, `scripts/verify.sh`, `scripts/mirror.sh`) fails
when:

- a `*_IMAGE=` constant in `scripts/` is named by no script that calls `image_resolve`;
- a workflow uses `container:`, `image:` or `uses: docker://`, which cannot go through the helper;
- a Dockerfile `FROM` is not a build `ARG` the caller resolves first.

`scripts/test-image-mirrors.sh` is its table test and also covers the mirror order.

### Add an image

1. Define `NAME_IMAGE=repo:tag@sha256:<digest>` in a script.
2. Run it through `image_resolve "$NAME_IMAGE"` (source `scripts/image-registry.sh`) and use the
   printed reference in `docker run` or as a build `ARG`.
3. A job that runs it on every CI run saves it with `docker save` into an Actions cache, like
   `scripts/e2e-image.sh`.
4. `scripts/image-mirrors.sh` is green.

## Adding and deleting a user in an e2e spec

Every `occ` run (`tests/e2e/server.ts`) first waits until the server has answered every open request.
`addUser` and `deleteUser` there run `occ user:add` and `occ user:delete`;
`scripts/e2e-user-delete.sh` (job `conventions`) names any other caller
([coding standards](03-coding-standards.md)).
