# CI

When the costly jobs run, then how CI gets its container images.

## The merge turn

The CI workflow (`.github/workflows/ci.yml`) has quick and costly jobs. The repository variable
`FULL_AT_TURN` decides when the costly ones run. **Until it is exactly `true`, every run starts both
halves**, as if the variable did not exist: unset, empty, `TRUE` or `1` all count as off.

### The costly jobs

| Job in `ci.yml` | What it proves | Measured |
|---|---|---|
| `e2e` | build and Playwright, on every Nextcloud version of the run | 4,912 job seconds for the 8 runners of one version (run 51098687321, 2026-12-22) |
| `php-db` | the PHP mappers and the schema upgrade on SQLite, MariaDB and PostgreSQL | 3.7 to 8 min of tests per database plus 2 min of setup (2026-12-26, before the split into two parts) |
| `mutation-safety-php`, `mutation-safety-ts` | the mutation floors of the file-safety code | about 6 min for both (2026-12-07) |
| `package-install` | the release tarball installs into a clean Nextcloud | no recorded time; it builds the app and starts a Nextcloud, like an e2e runner |

Every other job is quick and stays on every push.

### Which run starts what

| Run | Switch off | Switch on |
|---|---|---|
| Pull request of this repository | quick and costly | quick |
| Pull request of a fork | quick and costly | quick and costly |
| Release pull request | light, all on a re-run ([`releasing.md`](releasing.md)) | the same |
| Push to `fanin/full` | quick and costly | costly |
| Push to `fanin/train` | quick and costly | quick and costly |
| Push to `main`, nightly, manual | quick and costly, or reuse on `main` ([§2.6](02-workflow.md)) | the same |

`fanin/full` takes the head of one pull request at its merge turn, `fanin/train` a commit that joins
several. Each ref has one run at a time; a newer push cancels the older one. GitHub gives a fork's run
no repository variables, and `scripts/ci-turn.sh` also checks that the head is from this repository.

- **Changed paths.** With the switch on, a push to `fanin/full` skips a costly job whose paths did not
  change since the merge base with `main`, as a pull request run does. The list comes from the
  compare API; an error, an empty list or 300 files (the most the API lists) runs everything.
  `fanin/train` never skips by path.
- **Nextcloud versions.** Both refs run the e2e on the oldest and the newest Nextcloud.

### The two summary checks

- **`CI gate`** judges the jobs of its run. In a pull request run with the switch on these are the
  quick jobs, and its output says that the full set did not run.
- **`full set`** (`scripts/ci-full-set.sh`) needs every costly job and always runs. It is green only
  when each one succeeded on this commit, or was skipped for a reason the script checks: the run
  reads changed paths and none of that job changed, or `main` reuses a proven tree. Anything else is
  red: a failed, cancelled or unexplained skipped job, failed changed paths, the light release run.

GitHub counts a skipped required check as passed, and a red check can keep a pull request blocked
after a green one of the same name (release pull request #973). So a run that leaves out one half
reports under another name: `full set (at the merge turn)` in a pull request run with the switch
on, and `CI gate (quick jobs not run)` on `fanin/full`. The real name is then missing on the
commit, and a required check that is missing blocks the merge until the merge turn reports it.

`scripts/test-ci-full-set.sh` plays whole runs of `ci.yml` with its own conditions and names, and fails
when a check named `full set` is green or skipped without the costly jobs.

### Who reads the checks

Main reuse (`scripts/ci-tree-reuse.sh`) and the release gate (`scripts/release-gate.sh`) accept a
commit only with a green `CI gate` **and** a green `full set`. Dependabot auto-merge
(`scripts/main-requires-gate.sh`) needs a rule on `main` for `CI gate` and, with the switch on, for
`full set` too.

### Switch it on

1. Require both `CI gate` and `full set` in the ruleset of `main`. With the switch off every pull
   request run reports both. The names in brackets above never belong in the ruleset.
2. Set the variable `FULL_AT_TURN` to `true`.
3. On the first pull request, check that `full set` from the push to `fanin/full` satisfies the
   required check of the pull request. If it does not, delete the variable: everything runs on every
   push again.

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

## Deleting a user in an e2e spec

`deleteUser` (`tests/e2e/server.ts`) waits until the server has answered every open request, then runs
`occ user:delete`; `scripts/e2e-user-delete.sh` (job `conventions`) names any other caller
([coding standards](03-coding-standards.md)).
