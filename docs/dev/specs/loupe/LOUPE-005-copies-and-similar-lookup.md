# LOUPE-005 – Copies and similar photos: the look-up flow

- Status: accepted
- Area: loupe
- Origin: owner decision 2026-12-18, `docs/dev/plans/loupe-similar-concept.md` (step L2)
- Depends on: LOUPE-001, DUPLICATES-009

## Purpose

Finds the copies and similar photos of the photo the loupe shows without costing a request per
page turn. The browser asks `GET /api/v1/photos/{fileId}/lookalikes` only for a photo the user
stays on, and keeps what it learned.

## Behaviour

**States.** One look-up follows the shown photo: *idle* (the loupe is closed), *waiting* (the dwell
runs), *checking* (the request is under way), *ready* (with the server's answer) and *failed*. The
module is pure TypeScript; the clock and the request are injected, so a test advances time by hand.

**Dwell.** A photo is looked up only after it has been shown for 400 ms. Showing another photo
before then restarts the wait and sends nothing.

**Abort.** Showing another photo, or closing the loupe, aborts the request under way. An answer
that arrives after that is dropped and never replaces the state of the photo now shown.

**Cache.** An answer is kept for the session by file id and etag. Showing a photo with a cached
answer of the same etag is *ready* at once, with no wait and no request. A changed etag is a new
look-up. A failure is never cached.

**Failure and retry.** A failed request leaves *failed*. Only an explicit retry asks again, at once
without the dwell; paging on starts the next photo's look-up as usual.

**Invalidation.** When photos are trashed, moved or flagged, the cache forgets the entry of each
and every entry whose answer names one of them. If the shown photo is touched, it is looked up
again from the dwell, and a request under way for it is aborted.

## Acceptance criteria

### LOUPE-005.1 – Paging fast asks nothing

- **Given** the loupe pages from photo to photo, each shown for less than 400 ms
- **When** the user stops on a photo
- **Then** no request was sent for any photo paged past, and one is sent 400 ms after the last
  photo appeared

### LOUPE-005.2 – A stale answer is dropped

- **Given** the request of a photo is under way
- **When** another photo is shown and the first answer arrives afterwards
- **Then** the request was aborted and the late answer changes nothing

### LOUPE-005.3 – A seen photo answers from the cache

- **Given** a photo was looked up and the user paged away and back
- **When** it is shown again with the same etag
- **Then** the state is *ready* at once and no request is sent

### LOUPE-005.4 – A failure is retried on demand

- **Given** a look-up that failed
- **When** the user retries
- **Then** the request is sent again at once, and its answer is cached; the failure was not

### LOUPE-005.5 – A change clears what it touches

- **Given** a photo's answer is cached
- **When** that photo, or one its answer names, is trashed, moved or flagged
- **Then** the entry is gone and the shown photo is looked up again

## Not in the spec

- The chip and the keys: LOUPE-001.44. The group view is a later step of the concept.
- Precomputing the answers on the server.

## History

- 2026-12-19: added.
