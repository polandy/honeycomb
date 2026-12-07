# 0087 – Report unexpected browser errors to the server log

- Status: accepted
- Date: 2026-12-07

## Context

An unexpected error in the browser showed the toast of APP-001.31 and a line in the browser
console, and nothing else. The admin, who reads the server log, never learned of it unless a user
copied the console (arch review H42). The owner asked for the browser to report these errors to
the server log, without leaking where the user's photos are.

## Decision

- **One route, nothing stored.** `POST /api/v1/client-errors` takes `name` (100 characters),
  `message` (500), `stack` (4,000), `version` (20) and `count` and writes one `warning` line
  `honeycomb client error` with them and the user id. It needs no admin, has its own limit of
  10 requests a minute per user, and stores nothing in the database (APP-004.13, .16).
- **What is sent, and why.** Only what tells a developer which code failed: the error's name and
  message, its stack, the app version and how often it happened. No folder, file name, setting or
  photo data is added by the client.
- **Scrubbed on the server.** Before logging, the server replaces every URL with `<url>`, every
  path with `<path>` and every query with `<query>` in `message` and `stack`; a URL of the app's
  own script keeps only `honeycomb/js/<file>` and its line and column (APP-004.14). The server
  does it, so an old or changed client cannot skip it.
- **Sent once per error.** The browser sends each distinct error (name, message, first stack
  frame) at once, and the repeats since then at page hide with `keepalive`. An `AbortError` is
  never sent. The first send that fails, a `429` included, stops reporting for the page load and
  is only logged in the console, so a report can never raise another error (APP-001.35, .36).
- **An admin switch.** The app config `client_error_log` (`yes` by default, `no` off) turns the
  route into a `204` that logs nothing, and the page data tells the browser not to send. A value
  that cannot be read turns it off (APP-004.15, APP-001.37).
- **Log context keys.** Nextcloud's log puts its own `message` over a context key of that name,
  so the line carries `userId`, `errorName`, `errorMessage`, `stack`, `appVersion` and `count`.

## Consequences

- An admin sees browser errors next to the server errors, with the user and the app version.
- A user path the scrubber does not recognise as one (a bare file name without a slash) can still
  reach the log; the privacy page says so.
- A page in an error loop costs at most one request per distinct error and ten a minute per user.
