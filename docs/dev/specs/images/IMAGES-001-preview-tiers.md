# IMAGES-001 – Preview tiers and background previews

- Status: implemented
- Area: images
- Origin: plan.md M2.2, Image delivery & performance (Q19); ADR 0010
- Depends on: LISTING-001, LISTING-002

## Purpose

Culling 2,000+ pairs needs the right pixels fast. The server serves each picture in fixed size
tiers under URLs the browser may cache for good, shows a RAW-only picture by its embedded JPEG,
and renders the tiers in the background before they are asked for.

## Behaviour

`GET /apps/honeycomb/api/v1/image?fileId=<id>&size=<tier>&v=<mtime>`, logged in, no CSRF token (an
`<img>` sends none). The older `GET /apps/honeycomb/api/v1/images/{fileId}?size=<tier>&v=<mtime>`
answers the same for one more release (ADR 0084).
Tiers are `256`, `1024` and `4096` px on the long edge, core's preview sizes, never upscaled or
cropped; `0` is the full image (the file itself when the browser shows its type and its share allows
the download, else the largest preview; IMAGES-001.27). Another or a missing size is `400`.

| Request | Answer |
|---|---|
| `v` equals the file's mtime | the tier with `Cache-Control: private, max-age=31536000, immutable` and `ETag: "<fileId>-<mtime>-<size>"` |
| `v` is stale | the current tier with `Cache-Control: private, no-cache` |
| `If-None-Match` matches | `304`, no body |
| Not a file below the user's files, not an image, no preview | `404` |
| An image the user may not read, or whose share allows neither download nor viewing | `403` |
| No user | `401` |

A picture shows its rendered member, else its RAW. For a RAW (`image/x-dcraw`, or a `.cr3` or
`.srw` file that Nextcloud types `application/octet-stream`) honeycomb's preview provider takes
the largest complete JPEG embedded in the file.

`POST /apps/honeycomb/api/v1/previews` with `{"fileIds": [...]}` (at most 16 integers),
with the CSRF token, renders all three tiers of at most 16 files before it answers `200` and
skips what it cannot render. The route has its own rate limit of 3000 requests a minute and stops starting
files once 20 s have passed (IMAGES-001.21); a file it did not reach renders when a tile asks for it.
The client sends it after listing a folder set, in display order, in
chunks of 4 files with at most 4 requests in flight; a failed request is logged and the grid
stays. Nothing waits for cron. The browser skips files it warmed at their current `mtime`, and
opening another folder set stops the running warm-up.

A photo written below the files of a user who has opened honeycomb, by upload or change, queues
a background job that renders its three tiers like the warm-up, so a folder opened later shows
rendered previews. One job per file waits at a time; a job whose user or file is gone does
nothing.

One request at a time renders a file's previews: the tile, the loupe, the warm-up and the
background job wait for each other, since core rewrites a preview file in place when two
requests render it at once, and a request reading it meanwhile would serve it empty. The lock is
core's file locking (ADR 0050): a request that meets it tries again every 50 ms, and after 30 s
renders without it and logs a warning. With core's file locking off the renders run unlocked, as
core's own previews do.

## Acceptance criteria

### IMAGES-001.1 – A tier under an immutable URL

- **Given** a JPEG or a RAW-only picture and the current mtime
- **When** the browser asks for a tier
- **Then** it gets the image with the immutable `Cache-Control` and the tier's `ETag`

### IMAGES-001.2 – A stale version is not kept

- **Given** a `v` that is not the file's mtime
- **When** the browser asks for a tier
- **Then** it gets the current image with `Cache-Control: private, no-cache`

### IMAGES-001.3 – Revalidation

- **Given** an `If-None-Match` that matches the tier's `ETag`
- **When** the browser asks again
- **Then** the answer is `304` and nothing is rendered; an outdated `ETag` gets the image

### IMAGES-001.4 – Tiers keep the shape

- **Given** a tier of 256, 1024 or 4096, or 0
- **When** the image is rendered
- **Then** the tier is the long edge without cropping; 0 is the file itself, or the largest
  preview of a RAW

### IMAGES-001.5 – Only tiers are served

- **Given** a size that is no tier, or none
- **When** the image is asked for
- **Then** the answer is `400`

### IMAGES-001.6 – A RAW shows its embedded JPEG

- **Given** a RAW file with one or more embedded JPEGs
- **When** its preview is rendered
- **Then** the largest complete JPEG is taken, not an EXIF thumbnail or the sensor data, and
  scaled to the tier; only the first 32 MiB of the file are read, as a stream

### IMAGES-001.7 – A RAW without a usable JPEG has no preview

- **Given** a RAW without a complete JPEG, whose JPEG does not decode, that cannot be read, or
  that is larger than 512 MiB
- **When** its preview is asked for
- **Then** there is none and the image endpoint answers `404`

### IMAGES-001.8 – Foreign and unreadable images

- **Given** an id outside the user's files, a folder, a file that is no image, an unreadable
  image, or no user
- **When** it is asked for
- **Then** the answer is `404`, `403` or `401`; the route is a `GET` an `<img>` can load without a
  token

### IMAGES-001.9 – The picture's image

- **Given** a pair, a JPEG single or a RAW single
- **When** the client picks the file to show
- **Then** it shows the rendered member, else the RAW

### IMAGES-001.10 – Previews are rendered right after the listing

- **Given** a listed folder set
- **When** the client sends its file ids in display order
- **Then** chunks of 4 files are rendered, at most 4 requests at a time, every tier of each, skipping
  what cannot be rendered

### IMAGES-001.11 – Warm-up request failures

- **Given** file ids that are not a list of at most 16 integers, no user, or a failed request
- **When** the previews are rendered
- **Then** the answer is `400` or `401` and nothing is rendered; the client stops sending, logs the
  failure and keeps the grid

### IMAGES-001.12 – First sharp image within 500 ms

- **Given** a newly opened folder of 24 MP files whose background jobs ran after the upload
- **When** the grid shows
- **Then** opening it renders no preview on the server, which keeps the first sharp image within
  500 ms; e2e asserts the renders, counted in core's preview files, and only reports the times,
  as a wall-clock limit on a shared runner fails without a regression

### IMAGES-001.13 – RAW files Nextcloud does not type are served

- **Given** a `.CR3` or `.SRW` file typed `application/octet-stream`, and another file of that type
- **When** a tier of each is requested
- **Then** the RAW is served by its embedded JPEG like any RAW; the other file is `404`

### IMAGES-001.14 – Another folder set stops the warm-up

- **Given** a warm-up still running
- **When** another folder set opens
- **Then** no further request is sent for the earlier set, the requests in flight are aborted and
  nothing is logged

### IMAGES-001.15 – Warmed previews are skipped

- **Given** files whose previews this browser warmed at the files' current `mtime`
- **When** a folder set with them opens
- **Then** their ids are not sent again; a file with another `mtime` is; the browser keeps the
  20,000 files warmed or skipped last, and only those whose request succeeded count as warmed

### IMAGES-001.16 – Written photos are rendered in the background

- **Given** a photo written below the files of a user who has opened honeycomb
- **When** the write ends
- **Then** a background job for the file is queued, unless one is already waiting, and when it
  runs it renders the file's three tiers

### IMAGES-001.17 – Nothing is queued for other writes

- **Given** a folder, a file that is no photo, a path outside a user's files, or a user who never
  opened honeycomb
- **When** it is written
- **Then** no job is queued; a job whose user is gone renders nothing

### IMAGES-001.18 – One file renders in one request at a time

- **Given** a tile asking for a tier of a file while the warm-up renders the same file
- **When** both render
- **Then** each renders while it holds the file's lock, and the tile gets the whole image, never
  an empty one

### IMAGES-001.19 – A render waits for the file's lock

- **Given** another request holds the file's lock
- **When** a tile, the loupe or the warm-up renders the file
- **Then** it tries again every 50 ms and renders once the lock is free, under the lock; a
  render that fails still frees the lock

### IMAGES-001.20 – A lock held too long does not block the file

- **Given** the file's lock stays held for 30 s (600 tries), by a stuck or killed request
- **When** a render waits for it
- **Then** it renders without the lock, logs a warning and never frees the lock it did not take

### IMAGES-001.21 – A warm-up request is limited

- **Given** a user who has sent the warm-up limit of 3000 requests in a minute (the grid sends at
  most four at a time, so a big folder of cached previews answers fast and sends many), and a
  request of 16 files whose renders take longer than 20 s together
- **When** the user posts another request, and when the slow request runs
- **Then** the extra request is refused by the rate limit, and the slow one renders no file it
  starts after the 20 s are spent and logs a warning; the files it did not reach render when a
  tile asks for them

### IMAGES-001.22 – A limited warm-up request is sent again

- **Given** a warm-up request answered `429`, with or without a `Retry-After` header
- **When** the client handles the answer
- **Then** it waits the header's seconds (2 s without one, at most 60 s) and sends the same files
  again, at most five times; its concurrency stays at four; an abort ends the wait; after the last
  retry the warm-up fails as for any error and the tiles render the previews when they ask

### IMAGES-001.23 – An embedded preview above the pixel limit is not decoded

- **Given** a RAW whose embedded JPEG declares more than 120,000,000 pixels (width times height),
  a zero width or height, or a frame header that cannot be read
- **When** its preview is rendered
- **Then** that JPEG is never decoded and the next smaller embedded JPEG is tried; with none left
  there is no preview, as in IMAGES-001.7; one debug line names the file id and the size

### IMAGES-001.24 – One fixed path for every image

- **Given** a grid of many pictures
- **When** the client builds the URL of a tier
- **Then** it is `/api/v1/image` with `fileId`, `size` and `v` as query parameters, so every tile
  has the same file name and a crawl rule that counts distinct names counts one; the legacy path
  `/api/v1/images/{fileId}` answers the same way

### IMAGES-001.25 – A tier that cannot be rendered falls back to the next larger one

- **Given** an image whose 256 preview cannot be rendered but whose 1024 preview can
- **When** the 256 tier is asked for
- **Then** the answer is the 1024 preview, not `404`; the largest tier has no fallback, and an
  image that no tier can render answers `404` as in IMAGES-001.7

### IMAGES-001.26 – A browser image no tier can render is served as itself

- **Given** a JPEG, PNG, WebP or GIF whose previews cannot be rendered at any tier
- **When** a tier is asked for
- **Then** the answer is the file itself, not `404`, so a grid tile shows it; a RAW or other type with
  no preview still answers `404` as in IMAGES-001.7

### IMAGES-001.27 – A share without download never hands out the original

- **Given** a JPEG, PNG, WebP or GIF of a share whose sharer turned *Allow download* off
- **When** the full image (`0`), or a tier that cannot be rendered, is asked for
- **Then** the full image is the largest preview, and the tier is `404`, never the file itself; while
  the admin forbids viewing without download (`shareapi_allow_view_without_download` off), every
  size answers `403` and the warm-up renders nothing

## Out of scope

- Which tier a tile or the loupe loads, and prefetch: GRID-001, LOUPE-001.

## History

| Date | Change |
|---|---|
| 2026-11-10 | Written from the merged code of #40 (ADR 0015) |
| 2026-11-11 | `.cr3` and `.srw` files are served and previewed by name (`TODO.md`, owner 2026-11-10) |
| 2026-11-20 | e2e budgets are asserted, not only reported (IMAGES-001.12, LOUPE-001.12) |
| 2026-11-20 | Written photos are rendered in the background; IMAGES-001.12 is gated in e2e by the renders an opening causes (#271, ADR 0045) |
| 2026-11-11 | Tiers 256, 1024 and 4096, core's preview sizes, in place of 512 and 2048 (owner, nc-test analysis) |
| 2026-12-06 | The warm-up has its own limit of 3000 a minute and the client retries a 429 after Retry-After (IMAGES-001.22, 0.5.0 release test) |
| 2026-12-04 | The warm-up is rate limited and has a time budget per request (IMAGES-001.21, review 2026-12-02 B5) |
| 2026-11-20 | One request at a time renders a file's previews; Nextcloud 35.0.0 served an empty tile when the warm-up rendered it too (IMAGES-001.18) |
| 2026-11-22 | The lock is core's file locking, not a System V semaphore, and waits at most 30 s (IMAGES-001.19, IMAGES-001.20, ADR 0050) |
| 2026-11-27 | A render waiting for the lock tries again every 50 ms, not once a second: the warm-up holds the files in the grid's order, so a tile waited up to a second (IMAGES-001.19, ADR 0050) |
| 2026-11-28 | IMAGES-001.12 e2e asserts that opening renders no preview, not a wall-clock limit; the times are reported |
| 2026-12-03 | A RAW is read as a stream, its first 32 MiB only, and one over 512 MiB has no preview (review 2026-12-02 B4) |
| 2026-12-06 | An embedded JPEG above 120 megapixels or with an unreadable frame header is not decoded (IMAGES-001.23, arch review H21) |
| 2026-11-14 | A new folder set stops the warm-up; warmed files are skipped by `fileId` and `mtime` (ADR 0010, amended 2026-11-14) |
| 2026-12-06 | Every image is served on one fixed path with the file id as a query parameter (IMAGES-001.24, ADR 0084) |
| 2026-12-15 | A tier that cannot be rendered answers the next larger one (IMAGES-001.25, 0.12.0 acceptance) |
| 2026-12-17 | A browser image no tier can render is served as itself (IMAGES-001.26, 0.15.0 acceptance) |
| 2026-12-26 | The original of a share without download is not served (IMAGES-001.27) |
