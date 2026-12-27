# Releasing honeycomb

For the maintainer. How a release becomes a tarball on GitHub and in the Nextcloud App Store.

## The full run of the release pull request

The release pull request is rebuilt after every merge to `main`. The repository variable
`FULL_AT_TURN` decides what its `pull_request` run does ([`ci.md`](ci.md)): while it is unset, every
attempt runs every job group on both Nextcloud versions. With `release` or `true` the first attempt
is light: changed paths, workflow lint, REUSE lint, markdownlint, Convention gates, `CI gate` and
`full set`. Both checks are then **red** on purpose ("the full set did not run"): a green `full set`
always means that every job ran or was not needed. Only the branch
`release-please--branches--main--components--honeycomb` of this repository, opened by
`polandy-release[bot]`, runs light; any other branch that starts with `release-please--`, a fork's
included, runs every job group on both Nextcloud versions.

When a release is wanted, re-run the light run, all jobs, and merge once it is green. The red
`CI gate` names the command with the run id, and this finds it too:

```sh
gh run list --workflow ci.yml --event pull_request --limit 1 \
  --branch release-please--branches--main--components--honeycomb
gh run rerun <run id>
```

A second or later attempt runs every job group on both the oldest and the newest Nextcloud, and its
`CI gate` and `full set` replace the red ones on the pull request. The release pull request
never waits for the merge turn, with `true` neither. Do not pass `--failed`:
it keeps the light result of `changed paths`, so both checks stay red. A later merge to `main` moves
the branch: the new head has only the red light checks, so re-run its run. A problem that only the
version-bump tree has (changelog, version files, release fixture) shows in this run, not after each
merge.

GitHub allows a re-run only for 30 days after the first attempt. For an older light run, close and
reopen the release pull request: that starts a new light run, which you then re-run.

Do not start the full run with `gh workflow run`: a `workflow_dispatch` run's `CI gate` does not
count for the required check of a pull request. On release pull request #973 such a run was green on
the head commit and the pull request stayed blocked (2026-12-23).

## What happens on a release

Merging the release pull request makes release-please tag the release and publish it on GitHub.
The `package and publish` job of `.github/workflows/release-please.yml` first runs
`scripts/release-gate.sh`: the released tree must have a successful `CI gate` and a successful
`full set` check run (the newest one of each decides), or the job fails and publishes nothing.

The release commit is the squashed release pull request, so its tree usually equals the tree of that
pull request's head, whose CI already ran. The script therefore first asks GitHub for the merged
pull requests of the released commit whose head branch starts with `release-please--`; when one's
head has exactly the released tree (the same git tree hash) and its newest `CI gate` and `full set`
runs are a success, the gate passes at once. A different tree, a red, pending or missing check on
that head, no such pull request or any API doubt skips this shortcut.

Without the shortcut, the released commit itself needs both checks green. CI on it is often still
queued when the job starts, so the script waits for both to appear and finish (every 20 s, up to 90
polls, about 30 minutes; `RELEASE_GATE_POLLS` and `RELEASE_GATE_INTERVAL` change this). A red check
fails at once naming the result; one that does not finish in time fails with "CI gate did not
finish": re-run the job once CI is done. A commit that still lacks one of them after the wait gets
one by running the CI workflow on it by hand (*Actions → CI → Run workflow*, or
`gh workflow run ci.yml --ref <branch>`) and then re-running the job. The job then:

1. builds the frontend (`npm ci`, `npm run build`) and runs `scripts/package.sh`, which packs
   `appinfo`, `img`, `js`, `l10n`, `lib`, `templates`, `CHANGELOG.md`, `LICENSE`,
   `README.md` and `licenses/` (the RAW decoder's `NOTICE.md` and the texts of LGPL-2.1-only, MIT,
   Apache-2.0 and the LLVM exception) into `build/artifacts/honeycomb-<version>.tar.gz`, with the
   single folder `honeycomb/`;
2. with the signing secrets, signs the code first (`appinfo/signature.json`, made by
   `occ integrity:sign-app` in a throwaway Nextcloud container, `scripts/sign-app.sh`) and then the
   tarball (`honeycomb-<version>.tar.gz.sig`, the SHA-512 signature the App Store checks);
3. attaches the tarball, and the signature if there is one, to the GitHub release;
4. with the App Store token, registers the release in the App Store, which downloads the tarball
   from GitHub. Without the token it stops after step 3 and says so.

Until the secrets exist, releases are unsigned tarballs on GitHub only.

Every pull request that touches the app also runs `scripts/package-install.sh` in CI, against the
packaged tarball only: it starts a clean Nextcloud and runs `scripts/package-smoke.sh`, which
prints one line per step and ends on the first that fails, with its name and the app's `enabled`
and `installed_version` values; `scripts/package-install.sh` then prints the end of the Nextcloud
log, or says it is empty. The smoke:

1. checks the server has no persistent local cache (`web cache`): `memcache.local` must be unset
   or `\OC\Memcache\ArrayCache`;
2. installs the previous release (the version in `.release-please-manifest.json`, downloaded from
   its GitHub release; on the release pull request, where the manifest names the unpublished
   version, the version its `CHANGELOG.md` entry compares against), saves one decision through the
   API, unpacks the new tarball over it (the old app folder is removed first) and runs
   `occ upgrade`; offline or without that release it says `skip`, unpacks the new tarball into
   the clean server and goes on;
3. requests the app page and every script and stylesheet it references, each must answer 200;
4. uploads a JPEG through WebDAV, finds it in the entries API, saves the sidecar
   `tests/fixtures/package-smoke/rating.xmp` through `PUT /api/v1/sidecars` and reads it back
   through WebDAV with its rating;
5. checks the decision from step 2 survived the upgrade (skipped with step 2).

A file missing from the package, such as a controller that carries a route, turns it red.
`scripts/test-package-install.sh` runs the steps against a fake `curl`, `occ` and `unpack-app`.

The smoke server has no persistent local cache: `scripts/package-install.sh` adds
`config/zz-package-install.config.php`, merged after the image's `apcu.config.php`, which sets
`memcache.local` to `\OC\Memcache\ArrayCache`. With APCu the web server keeps the app config for
3 seconds, so a request right after `occ app:enable` or `occ upgrade` would route without
honeycomb and the app page would answer 404.

Never bump `appinfo/info.xml` by hand; the release pull request does, and
`scripts/release-version.sh` guards it.

## The text people read after the update

`whatsnew.md` holds it ([APP-007](specs/app/APP-007-whats-new.md)). A release with Features and no
section for its version makes the full run of the release pull request red in *Convention gates*.
Then run `/whatsnew release`: it adds the section through a
`docs(whatsnew):` pull request to `main`, never onto the release branch, and release-please rebuilds
the release pull request.

## The schema fixture of a release

`SchemaUpgradeTest` upgrades from the schema of every release since 0.2.0, with one row per table,
on SQLite, MariaDB and PostgreSQL. A release therefore adds two files to its release pull request,
and `scripts/release-fixture.sh` (the `Convention gates` job) stays red on it until both exist. The
`release-please` workflow adds them itself: after it opens or updates the release pull request it
runs `scripts/release-fixture-write.sh` on the pull request branch and pushes the files as one
commit (with the app token, so CI runs on it):

1. `scripts/schema-fixture.sh <version>` writes
   `tests/fixtures/schema/honeycomb-<version>.json`: it runs the migrations of tag `v<version>`
   (of `HEAD` while the tag does not exist yet) in a throwaway Nextcloud container.
2. `tests/fixtures/schema/release-<version>.php` lists the migrations that release ran and one row per
   table with only the columns that release had. A release without a schema change keeps the file
   and returns its predecessor's: `return require __DIR__ . '/release-<previous>.php';`. The workflow
   writes exactly that when no rows file is pending and the new schema file equals the previous
   release's.

**Pending rows files.** A pull request with a migration writes its rows before anyone knows the
version of the next release, so its file may carry another version than the release gets. A rows
file of a version after the last released one is *pending*, and the script folds every pending file
into `release-<version>.php` and deletes it:

- The last released version is the newest one with a `honeycomb-<version>.json` on `main`. The script
  always fetches `main` and lists the tags of the remote (in the workflow with the step's token), as
  a local `origin/main` may be older than the last release.
- The arrays of the pending files become steps of one file, each on the `$previous` of the step
  before it. The steps follow the number of their first migration; a file that builds on another
  pending file comes after that one. The author's doc comments are not kept.
- A second run changes nothing. When release-please raises the version of the open release pull
  request, the fixtures of the version it was to have count as pending and move into the new one.
- A rows file of this version stays as it is when no other file is pending. The fixtures of a version
  that is on `main` with both files are never changed: when the manifest names such a version, the
  script passes and writes nothing. No schema file that is on `main` is deleted.
- The script folds only on the release pull request's branch (`release-please--*`). On any other
  branch it writes nothing: it passes when both fixtures of the manifest's version exist, else it
  fails and says where to run it.

Before it writes anything, the script fails, names the cause and leaves every fixture as it was when

- `main` or the tags of the remote cannot be read, or the manifest's version is not newer than the last
  release on `main`.
- a version it would write, fold or delete has a tag `v<version>`: it is released, although its
  fixtures are not on `main`.
- a PHP file under `lib/Migration`, in a subfolder too and whatever its name, is in the `migrations`
  array of no released and no pending rows file (a comment or a row that names it does not count):
  "<file> is listed in no rows file: write tests/fixtures/schema/release-<version>.php by hand".
  This is the case a person writes the file: migrations and rows cannot be derived.
  Exempt by name are only 000206, 000208 and 000209, which were released unlisted, and the helper
  classes `ExistingTablesException` and `ReinstallBeforeBaseline`; a new helper class goes into
  `HELPERS` of the script.
- the fold would lose something: a step, the first included, does not start from
  `$previous['migrations']` and `$previous['rows']`, replaces the row of a released table or of
  another pending file instead of extending `$previous['rows']['<table>']`, or lists a migration that
  another pending file lists with other rows.
- a pending file is not in the form of the existing ones (`$previous = require …;`, then
  `return [` to `];` on their own lines, no code on the line of a comment outside the arrays), or
  pending files build on each other in a circle.
- the steps, compared as sets with the pending files, do not hold every migration and every line of
  code of them.

Fix the pending file on `main` then. When the schema changed although no migration is unlisted or
pending, the script writes the schema file and fails with "Release <version> changes the schema:
write tests/fixtures/schema/release-<version>.php by hand". To run the script by hand, run
`scripts/release-fixture-write.sh` on the pull request branch.

A pull request that adds or changes a migration writes that fixture itself, in the same pull
request: `scripts/release-fixture-pr.sh` (the `Convention gates` job, pull requests only) fails
with "write tests/fixtures/schema/release-<next>.php by hand" while no release after the manifest's
version has a `release-<version>.php`, and while a migration of the pull request is missing from
those files. `<next>` is the manifest's minor version plus one; a second schema pull request in the
same release adds its migration and rows to the same file or to a pending file of its own (any
pending version counts, whatever version the release gets). The release workflow's check above
stays as the backstop.

A fixture is never edited afterwards once its release is tagged. Run
`scripts/php-db-tests.sh --filter SchemaUpgradeTest` (with `HONEYCOMB_DB=mariadb` or `postgres` for
the others) before pushing.

## After the install

Install the release on a real instance, then run the [smoke test](../user/admin/smoke-test.md)
and, when it is green, the [release acceptance script](release-acceptance.md). Turn every finding
into a task.

## One-time steps for the owner

The certificate is personal to the app's owner, so only the owner can do these steps. Nothing
else in the repository has to change.

1. **Request the certificate.** Make a key and a certificate signing request, keep the key
   private and offline:

   ```sh
   openssl req -nodes -newkey rsa:4096 -keyout honeycomb.key -out honeycomb.csr -subj "/CN=honeycomb"
   ```

   Open a pull request against
   [`nextcloud/app-certificate-requests`](https://github.com/nextcloud/app-certificate-requests)
   that adds `honeycomb/honeycomb.csr`, as its README describes. Nextcloud answers with
   `honeycomb.crt`.
2. **Register the app.** Sign in to [apps.nextcloud.com](https://apps.nextcloud.com), open
   *Register app*, paste `honeycomb.crt` and the signature that command prints:

   ```sh
   echo -n "honeycomb" | openssl dgst -sha512 -sign honeycomb.key | openssl base64
   ```

3. **Add the repository secrets** in *Settings → Secrets and variables → Actions*:

   | Secret | Value |
   |---|---|
   | `APP_SIGNING_KEY` | the content of `honeycomb.key` |
   | `APP_SIGNING_CERT` | the content of `honeycomb.crt` |
   | `APPSTORE_TOKEN` | the API token from the App Store account page |
   | `RELEASE_APP_ID` | the ID of the GitHub App that opens the release pull request |
   | `RELEASE_APP_PRIVATE_KEY` | that App's private key (PEM) |

   The App needs *Contents* and *Pull requests* write access. `release-please` fails loudly
   without both secrets: a pull request opened with the default token would run no CI.

4. **Publish the latest release.** Rerun its `release-please` run in *Actions* (*Re-run all
   jobs*), or package it by hand (below) and upload it on the App Store's *Upload app release*
   page.

## Packaging by hand

From a checkout of the release tag, with Docker for the signing step:

```sh
npm ci && npm run build
HONEYCOMB_SIGNING_KEY=~/keys/honeycomb.key HONEYCOMB_SIGNING_CERT=~/keys/honeycomb.crt \
  scripts/package.sh
```

Without the two variables `scripts/package.sh` packs an unsigned tarball.
