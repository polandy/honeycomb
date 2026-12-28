# Smoke test after an install

For Nextcloud admins. A read-only check that a freshly installed or updated honeycomb works on
your server. It is a Playwright suite that logs in as one account, opens the app in a phone and a
desktop window and reads. It never decides: the harness aborts any write to the honeycomb API
and fails the test that sent it. Only the bookkeeping the app writes on its own while it lists and
shows photos goes through (positions, caches, previews, the library scan), as do the two Immich
queries that only read (`POST immich/<connection>/counts` and `.../assets`, POST only for the request
body); decisions, view state,
settings, moves and the trash stay blocked. The suite hides the installed version from the page, so
the account keeps its note of what is new. It is not part of the normal CI run.

## What it checks

- The app loads and settles, and the settings, statistics, view-state and library folders
  endpoints answer 200.
- The home page shows real numbers and no error state, and no number carries an escaped entity
  such as `&amp;` or `NaN`.
- The statistics page shows its figures.
- The folder picker opens, and ticking a folder shows its count (*N photos in M folders*).
- A cull deep link opens the grid and shows its first tile.

## Run it

You need Node.js, the repository checkout and a browser for Playwright
(`npm ci && npx playwright install chromium`). Use an account that has opened honeycomb once,
has decided at least one picture and has a library root in its honeycomb settings; an app password
(*Settings → Security → Devices & sessions*) works in place of the password. The suite reads the
English interface, so give the account the English language.

```sh
export HONEYCOMB_SMOKE_URL=https://cloud.example.org
export HONEYCOMB_SMOKE_USER=andy
export HONEYCOMB_SMOKE_PASSWORD=...
npm run test:smoke
```

The three variables are read from the environment only; never commit them or put them in a file
of the repository. A missing one stops the run and names it. Playwright keeps the logged-in
session in `test-results-smoke/` (ignored by git); delete that folder after the run.

### Behind an SSO proxy

When a forward-auth SSO proxy sits in front of the Nextcloud web login, the login form is not
reachable and the setup fails. Set `HONEYCOMB_SMOKE_BACKEND` to the address of the Nextcloud
behind the proxy (the container or upstream, for example `http://192.0.2.10:8080`):

```sh
export HONEYCOMB_SMOKE_BACKEND=http://192.0.2.10:8080
npm run test:smoke
```

Playwright then sends every request for the `HONEYCOMB_SMOKE_URL` host to that backend, keeps the
original `Host` header, sets `x-forwarded-proto: https` and signs in with the app password as HTTP
Basic auth instead of the login form. The backend must list `HONEYCOMB_SMOKE_URL`'s host as a trusted
domain. The suite still refuses every write to the app API, with or without `/index.php` in its
address. Node sends the requests to the backend, not Playwright, so the app password never shows in
a Playwright call log or trace, and an error names the request with the credential blanked out.
Both suites block service workers: Nextcloud registers its own (Files previews, notifications) for
the whole site, and a request of a page they control would bypass the route, so it would reach the
proxy without Basic auth and get a 401.

### In the Playwright container

Without a local browser, run the suite in Playwright's container as your own user, so `test-results-smoke/`
is not owned by root (the three variables as above):

```sh
docker run --rm --network host --user "$(id -u):$(id -g)" -v "$PWD":/work -w /work \
  -e HONEYCOMB_SMOKE_URL -e HONEYCOMB_SMOKE_USER -e HONEYCOMB_SMOKE_PASSWORD \
  "$(scripts/playwright-image.sh)" npm run test:smoke
```

The image tag is the `@playwright/test` version in `package-lock.json`;
`scripts/playwright-image.sh` prints it.

## After the smoke test

The maintainer's [release acceptance script](../../dev/release-acceptance.md) follows the smoke
test after a release install.

## When it fails

A red case names what failed. *the smoke suite must not write* means the app sent a write while
loading, which is a bug to report. For the other messages see [Troubleshooting](troubleshooting.md).
