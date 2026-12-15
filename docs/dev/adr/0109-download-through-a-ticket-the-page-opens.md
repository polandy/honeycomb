<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0109 – Download through a single-use ticket the page opens itself

- Status: accepted
- Date: 2026-12-15
- Amends: [0094](0094-download-as-a-streamed-zip.md) (how the browser fetches the download)

## Context

ADR 0094 had the browser fetch a download by posting a form into a hidden frame, after the check.
The owner reported on 2026-12-15 that on an iPad (Safari and Brave) the toast said "Downloading
photo…" but no file arrived. iOS WebKit, and every iPadOS browser runs on it, does not turn an
attachment answered inside a sub-frame into a download; it drops it. The page also said "started"
without knowing whether the browser took anything.

Playwright's WebKit is the Linux port: it saves a download from a frame, so it cannot show the
fault; the e2e can only prove that the new path works in WebKit and Chromium.

## Decision

- **The check hands out a ticket.** `POST /api/v1/download/check` keeps the checked selection under
  a random 32-character ticket in the user's Nextcloud session and answers it with the counts. A
  ticket is single-use, belongs to its user, and starts a download only within 60 s.
- **The page opens the ticket itself:** `GET /api/v1/download/{ticket}` as a top-level navigation.
  A main-frame navigation to an attachment is the one download path every browser handles, iPadOS
  included, and it needs no user gesture, so the await on the check does no harm. The page stays,
  since an attachment does not replace it.
- **A failed ticket answers 204 No Content,** never an error page, so a navigation that cannot
  download leaves the page as it is: a used, expired, unknown or foreign ticket, files that became
  unreadable since the check, or a failure before the first byte.
- **The page says "started" only on the server's word.** The server records each ticket's state
  (waiting, started, unreadable, failed, expired); the page asks
  `GET /api/v1/download/{ticket}/state` every 500 ms until it is no longer waiting, for at most
  70 s, and only `started` gives the "Downloading…" toast.
- **CSRF:** the GET carries no request token (a navigation cannot send the header); the ticket,
  unguessable, single-use, short-lived and bound to the session and user, is the proof that the
  page asked for it. The check and the state read keep Nextcloud's CSRF check.

## Consequences

- The session holds the selection for at most 120 s, up to 60,000 file ids; it is written by the
  check and the download only (`#[UseSession]`), and closed before the ZIP streams.
- A navigation fires `beforeunload`: while a write is pending, a desktop browser may ask once
  whether to leave the page; staying cancels the download, leaving keeps both the page and the
  write, since the page does not unload for an attachment.
- `POST /api/v1/download` is gone; the app is its only client.
- The download e2e runs in Chromium and WebKit (desktop and iPad); Firefox is left out of this
  change and keeps the manual desktop check.

## Alternatives

- **The form post into the page itself, in the tap's task.** Works on iPadOS, but an error answer
  replaces the app, and the check could no longer come first.
- **An `<a download>` click on the ticket's URL.** Fires no `beforeunload`, but a failure leaves a
  failed entry in the browser's download list, and WKWebView browsers differ in its support.
- **A signed, stateless token instead of the session.** A selection of 60,000 ids does not fit a
  URL, so the server must keep it somewhere; the session is there for every logged-in user, unlike
  a distributed cache, and needs no table.
