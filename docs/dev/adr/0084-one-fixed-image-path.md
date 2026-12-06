# 0084 – Images are served on one fixed path with the file id as a query parameter

- Status: accepted (owner approved 2026-12-06)
- Date: 2026-12-06
- Amends: [0010](0010-image-endpoint-and-background-previews.md)

## Context

The grid loads one tile per picture from `/api/v1/images/{fileId}`. Each tile is a distinct GET
on a path without a file extension. The widely used CrowdSec scenario
`crowdsecurity/http-crawl-non_statics` counts distinct non-static file names per client IP and
overflows at about 40 in a burst, so one grid load looks like an aggressive crawl and the client
IP is banned, typically for hours. Every installation behind a reverse proxy with CrowdSec's
default HTTP collection is affected for users outside whitelisted networks.

## Decision

- **Shape:** `GET /apps/honeycomb/api/v1/image?fileId=<id>&size=<tier>&v=<mtime>`. The file id moves
  from the path into the query, so every image request has one file name (`image`) and the
  scenario's distinct count stays at one.
- **Not chosen:** `/images/{fileId}.jpg`. The parser marks it static, but the extension would
  claim a type the answer may not have (a preview of a PNG or WebP source), and the client does
  not know the type before the request.
- **Unchanged:** the answer, `ETag`, `Cache-Control` (immutable while `v` is the mtime) and the
  errors of ADR 0010. The image route has no rate limit of its own, as before.
- **Legacy path:** `/api/v1/images/{fileId}` stays for one release, so open pages and cached URLs
  keep working, and is removed in the next release.
- **Admin docs:** the troubleshooting page says that intrusion-detection crawl rules count image
  requests and what to whitelist.

## Consequences

- Browser caches filled under the old URLs miss once, then fill under the new ones.
- A parser that counts the whole request including the query would still count each tile; the
  admin page names the whitelist for that case.
