# Smoke test after an install

For Nextcloud admins. A read-only check that a freshly installed or updated honeycomb works on
your server. It is a Playwright suite that logs in as one account, opens the app in a phone and a
desktop window and reads. It never writes: the harness aborts any non-`GET` request to the
honeycomb API and fails the test that sent it. It is not part of the normal CI run.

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
(`npm ci && npx playwright install chromium`). Use an account that has opened honeycomb once and
has a library root in its honeycomb settings; an app password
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

## After the smoke test

The maintainer's [release acceptance script](../../dev/release-acceptance.md) follows the smoke
test after a release install.

## When it fails

A red case names what failed. *the smoke suite must not write* means the app sent a write while
loading, which is a bug to report. For the other messages see [Troubleshooting](troubleshooting.md).
