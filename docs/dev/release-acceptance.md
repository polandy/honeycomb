# Release acceptance script

For the maintainer and for an agent or human tester. The fixed walk-through that runs after every
release install, once the [smoke test](../user/admin/smoke-test.md) is green. It is repeatable:
the same scenarios every release, plus one check per user-visible change of that release.

The deterministic parts run as `npm run test:acceptance`, among them the loupe end card's *Back to
the grid* in Browse, the loupe's ⋯ menu, the end card's *Mark done* offer in Cull (read-only,
never pressed; skipped with a reason on a done folder, run on all three projects) and
the switch from Cull to Browse and back (by the navigation, in the open page), each its own short
test. What
needs judgement (layout, look, real-life flow) is walked by hand or by an agent following the
scenarios below. An agent's walk reuses the suite's steps (`tests/acceptance/app.acceptance.ts`):
it waits on the settled app and on roles, never on time, and picks the phone's ⋯ menu by the
viewport width, not by what happens to be visible.

## Preconditions

- A real install of the release under test, not a development container.
- A dedicated account with its own app password (*Settings → Security → Devices & sessions*), so
  the app password can be revoked after the run.
- The admin setting *protect originals* is on (it hides every delete and move surface; S13 checks
  that).
- The account's language is English.
- The account has opened honeycomb once and has a library root in its honeycomb settings, and
  `HONEYCOMB_ACCEPTANCE_FOLDER` lies inside it: the Browse tests store it as the Browse position
  before they open Browse and put the account's own position back afterwards.
- Behind an SSO forward-auth proxy, set `HONEYCOMB_SMOKE_BACKEND` to the Nextcloud upstream (for
  example `http://192.0.2.10:8080`). The run then routes the `HONEYCOMB_SMOKE_URL` host to it with
  the original `Host`, `x-forwarded-proto: https` and the app password as Basic auth, and skips the
  login form; the write rules apply in both modes (see
  [smoke test](../user/admin/smoke-test.md#behind-an-sso-proxy)).
  The route matches every http(s) request of the page, also one with a slash in its query, and a
  request that no route handled fails the test that sent it.
  A request the page sends as `keepalive` while it unloads bypasses the route: Playwright neither
  sees nor routes it, so it goes to the SSO proxy without its login and is lost there. The flush
  of S6 is such a request (XMP-008.27), so walk S6 in a browser logged in through the SSO, or
  without `HONEYCOMB_SMOKE_BACKEND`; a decision lost in the routed run is no finding.
  The grid and the loupe leave through the same flush, so this holds for S6 in either view.

## Test data

The run names its folder through the environment, never in a file of the repository:

```sh
export HONEYCOMB_SMOKE_URL=https://cloud.example.org
export HONEYCOMB_SMOKE_USER=...
export HONEYCOMB_SMOKE_PASSWORD=...          # the dedicated app password
export HONEYCOMB_ACCEPTANCE_FOLDER=Photos/2025
export HONEYCOMB_ACCEPTANCE_LARGE_FOLDER=... # optional, only for the cap check (S10)
npm run test:acceptance
```

**Pick the folder** from a recent year of the last several, one representative of real use. It
must hold many photos, RAW+JPEG pairs, series or bursts, existing ratings and sidecars. Never a
small or old folder: it misses these cases and the run proves nothing. Prefer a folder you can
cull freely, because a write changes it until its undo step ran.

**The large folder** holds more than 20,000 photos. It is used only for the cap check (S10) and
the deep scroll (S11).

## Viewports and themes

| Name | Size |
|---|---|
| Desktop | 1440x900 |
| Phone | 412x915 |
| Tablet portrait | 820x1180 |

Walk each scenario on every viewport where it applies, in light and dark theme where the app
offers both (*Nextcloud → Settings → Appearance and accessibility*). `npm run test:acceptance`
runs its checks on all three sizes.

## Write rules

- Only reversible writes: flags, ratings and view state. Each write names its undo step, and the
  run ends with the "all writes undone" check.
- Never trash, move, delete, clean up, create a folder, write to Immich or clear a cache.
- The harness enforces it: it aborts every non-`GET` request to the honeycomb API that is not on
  the explicit list `ALLOWED_WRITES` in `tests/acceptance/write-guard.ts`, and fails the test that
  sent it. It matches the API with and without `/index.php`, as an instance with pretty URLs calls
  it without. The list holds the bookkeeping writes a folder open sends (`flags/sidecar-etags`,
  `flags/take-over`). It lets the POSTs through that only read (`READ_POSTS`): `immich/<connection>/assets`
  and `immich/<connection>/counts`, so the Immich screen fills under the guard,
  `download/check` and `download`, so a walk can download the selection, and `flags/lookup`,
  which reads the stored flags of the files it names.
  At the end of a test the harness first blocks every request the page starts from then on (the
  route aborts it, so the app cannot start a bookkeeping write such as `xmp-cache/lookup` between
  the settle and the close), then lets every write the page sent before settle, then closes the
  page and waits for every running route handler before it removes the routes, so a request still
  in flight is not mistaken for one that bypassed the route; a request that finished without
  passing the route still fails the test. Playwright reports nothing more for the open requests of
  a closed page, so the close settles them; a write a closed page left open fails the test as
  unsettled instead of being lost. The smoke suite tears down the same way.
  A hand run follows the same rule.
- To try the harness on a production-like instance, start the e2e Nextcloud with pretty URLs
  (`HONEYCOMB_E2E_PRETTY_URLS=1 scripts/e2e-server.sh <port> admin <password>`) and point the
  variables below at it.
- Keep a list of every write and how it was undone for the report.

## Core scenarios

Take the screenshot named in each scenario, on each viewport, and name the file
`<id>-<viewport>-<theme>.png`.

| ID | Scenario | Steps | Expected | Screenshot |
|---|---|---|---|---|
| S1 | First open and home | Open the app. | Home shows real numbers, no error, no `&amp;` or `NaN`. | `home` |
| S2 | Library roots and folder picker | Open *Folder* in the navigation, tick a folder. | Roots are listed first; the count reads *N photos in M folders*. | `picker` |
| S3 | Open a cull | Open the acceptance folder from the picker, then from a deep link (`#cull=…`), then from *Recent*. | Each opens the grid with its first tile; the same folder shows the same count. | `grid` |
| S4 | Pick, reject, rate | In the grid and in the loupe, pick one photo, reject another, rate a third. Reload. Open the sidecar of the rated photo. | The decisions survive the reload; the XMP sidecar holds the rating. Undo step: set each back to its prior state. | `loupe`, `after-reload` |
| S5 | Undo | Make a decision, undo it with the undo control and with the key. | The photo returns to its prior state; the save indicator settles. | `undo` |
| S6 | Leave with pending saves | Decide several photos quickly, then leave the cull at once. Reopen. | No decision is lost and no unsaved-changes loss occurs. | `leave`, `reopened` |
| S7 | Filters and select mode | Filter by flag and by rating; enter select mode and select a range. | The count matches the filter; clearing the filter restores all; no write happens from selecting. | `filter`, `select` |
| S8 | Series compare | Open a series and compare its members. | The members show side by side; a hint or key moves between them. | `series` |
| S9 | Statistics | Open *Statistics*. | Figures are real; the numbers moved by S4 are back after the undo steps. | `statistics` |
| S10 | The 20,000-photo cap | Open the large folder. | The cull holds at most 20,000 photos and shows its cut notice. | `cap-notice` |
| S11 | Deep scroll and skimming | In the large folder, scroll far down and skim by the scrubber. | Tiles load, the position holds, no blank area stays. | `deep-scroll` |
| S12 | Settings, read-only | Open *Settings* and read every section. Change nothing. | Every section opens; no write is sent. | `settings` |
| S13 | Protect originals | Look in the grid, loupe, select mode, menus and settings. | No delete, move, cleanup or create-folder control is offered anywhere. | `protected` |
| S14 | All writes undone | Compare each written photo and view-state value with its prior value. | Every one equals its prior value. | none |

## Release-specific checks

Filled per release from its [release notes](../user/admin/release-notes.md): every user-visible
change gets one check. Copy this table into the report and fill it before the run.

| Change (release notes line) | Check | Expected | Screenshot |
|---|---|---|---|
| | | | |

## Report

Hand the report to the maintainer; turn every finding into a task (`/todo`).

```markdown
# Release acceptance <version>, <date>

Install: <version, signed or not>. Folder: <description, not the path>. Viewports: <list>.

## Scenarios

| ID | Result (works / broken / not verifiable) | Evidence (screenshot, request, text) |
|---|---|---|

## Release-specific checks

| Change | Result | Evidence |
|---|---|---|

## Findings, most severe first

1. <severity: blocker / major / minor / cosmetic> <what, where, viewport, steps to repeat>

## Writes and their undo

| Write | Undone by | Verified |
|---|---|---|
```

Revoke the app password and delete `test-results-acceptance/` after the run.
