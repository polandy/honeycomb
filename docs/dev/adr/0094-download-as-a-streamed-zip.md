# 0094 – Download the selected photos as one file or a streamed ZIP

- Status: accepted
- Date: 2026-12-09
- Amended by: [0108](0108-download-through-a-ticket-the-page-opens.md)
  (the browser opens a ticket, not a form in a frame)
- Extends: [0086](0086-one-feedback-concept-for-actions-that-take-time.md), [0092](0092-browse-as-a-preset-and-a-stateless-search.md)

## Context

The owner wants to download the selected photos, several at once in one download (honeycomb-305).
A selection may hold thousands of photos from several folders and several GB. Nextcloud's own
multi-file download (the Files app's ZIP, WebDAV `?accept=zip`) packs the files of one folder
only, and `OCP\AppFramework\Http\ZipResponse` opens every file before it writes the first byte, so
thousands of photos hold thousands of open streams. Its writer, `OC\Streamer`, is private API.

## Decision

- **One endpoint, `POST /api/v1/download`, streams the answer** (DOWNLOAD-001). The request
  carries the selected pictures as lists of file ids; the server rechecks each id against the
  user's folder and its read permission. Exactly one readable file is answered as that file,
  byte for byte under its own name; two or more as one ZIP.
- **honeycomb writes the ZIP itself**, as a generator of byte strings answered through
  `StreamTraversableResponse`: stored entries (photos do not compress), data descriptors with the
  CRC computed while the bytes pass, ZIP64 records, UTF-8 names. One file is open at a time, so
  memory and open streams stay constant whatever the selection's size. No new dependency, no
  temporary file.
- **A check before the download, `POST /api/v1/download/check`,** answers how many files are
  readable, how many are left out and their size, so the UI can say what it starts and what it
  skips before the browser takes over. The download itself is a form post into a hidden frame,
  so the browser's own download manager shows its progress and the page stays as it is.
- **The ZIP is flat.** Names repeat across folders; a picture whose name is taken gets “ (2)”,
  “ (3)” … before the extension of each of its files, in the order sent, compared without case,
  so a pair keeps one stem.
- **Strictly read-only.** Files are opened `rb` only; nothing is written, moved or locked for
  writing, and the originals guard (ADR 0079) does not apply.
- **Sidecars are never downloaded** (owner, 2026-12-09): a download carries only the photo
  files, and a requested sidecar is left out.
- **No size limit** beyond the listing's own (ADR 0082). A file that vanishes or fails while the
  ZIP is written is named in a last entry, `download-problems.txt`, since the response has begun.

## Consequences

- A ZIP writer is ours to keep correct; its tests read the result back with PHP's `ZipArchive`.
- The browser shows the download's progress without a total (the size is not sent ahead).
- Immich photos are not downloaded here; their originals live in Immich (ADR 0041).

## Alternatives

- **`ZipResponse`.** Opens every file first; fine for dozens of files, not for thousands.
- **A library such as `maennchen/zipstream-php`.** Proven, but a new dependency for about 150
  lines of writer, with its own release and audit cadence.
- **Per-folder downloads through the Files app.** One download per folder, not per selection.
- **A token the check stores for a later `GET`.** Needs a shared cache that is not always set
  up; the form post carries the selection itself.
