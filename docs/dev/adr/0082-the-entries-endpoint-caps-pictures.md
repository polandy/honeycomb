# 0082 – The entries endpoint pairs and caps pictures

- Status: accepted
- Date: 2026-12-05
- Amends: [0009](0009-listing-endpoint.md)

## Context

The grid shows at most 20,000 pictures. ADR 0009 cut the listing at 60,000 files and the client
cut again after pairing, so a set of 20,300 photos silently lost 300 and no one said so. The
owner decided the server owns the cut and reports it (2026-12-05).

## Decision

- **Pairing on the server, for the cap only:** `GET /api/v1/entries` groups the listed files into
  pictures (a RAW and its rendered file of one base name, sidecars to their member, as
  LISTING-002) with the request's `rawExtensions[]`, `renderedExtensions[]` and, for the
  separate-subfolders mode, `rawSubfolder` and `renderedSubfolder`. The client keeps pairing
  what it gets; the shared extension file keeps both in step.
- **Cap and answer:** above 20,000 pictures the answer holds the files of the 20,000 with the
  earliest capture times and sets `truncated`; `total` is the pictures before the cut. The
  client no longer cuts.
- **Files stay limited apart:** a listing of more than 120,000 files still answers `too-large`.
- **One cut per request:** each ticked folder is cut by itself; the client adds up what the cuts
  left out for its notice.

## Consequences

- The 60,000-entry cut and the client's `capPictures` go; `Limits::ENTRIES` stays for requests.
- Pairing rules live twice (TypeScript, PHP), kept equal by the shared extension list and tests
  on both sides.
- Several ticked folders may show more than 20,000 pictures together.
