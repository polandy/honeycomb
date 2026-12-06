# 0080 – What a sidecar save guarantees and what it does not

- Status: accepted
- Date: 2026-12-06
- Extends: [0017](0017-sidecar-endpoints.md), [0032](0032-sidecar-is-the-source-of-truth.md)

## Context

`SidecarWriter` replaces a sidecar with `putContent()` in place. `OCP\Files` has no conditional put,
so the ETag check and the write are two steps (arch review H08). The guarantees were never written down.

## Decision

- **A checked save guarantees:**
  - no overwrite of a sidecar whose ETag or size differs from what the client read (XMP-002.5);
  - no overwrite of one changed on the storage behind the file cache (XMP-002.15);
  - content must be an XMP packet (XMP-002.14);
  - the stored size is verified: after the write the node's size must equal the length sent, else
    the sidecar answers `failed`, an error with the file id and both sizes is logged, and the file is
    left as it is (XMP-002.18). The previous bytes are a version where versions are kept, and the
    client's next round reads the file again.
- **It does not guarantee, and this is accepted:**
  - *No lock spans check and write.* A writer through Nextcloud inside that window of one request is
    lost to the version history. The public `OCP\Files` API has no conditional put, and holding a
    node lock around `putContent()` conflicts with the lock `putContent()` takes itself.
  - *The write is in place, not atomic.* It is chosen so the file id and the versions survive
    (XMP-002.3, XMP-002.11). A full disk or an interrupted write can leave a shorter file; the free-space
    check narrows this and the size check reports it, neither closes it.
- **For operators:** keep the Versions app on for folders with sidecars; a version is the only way
  back from a lost or short write.
- **Not done:** temp-and-rename, locks, reading the bytes back from the storage.

## Consequences

A short write is reported; a racing write is recoverable where versions are kept. The rest is the
price of keeping the file id and versions.
