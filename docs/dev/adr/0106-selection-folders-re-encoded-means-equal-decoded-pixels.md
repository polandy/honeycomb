<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0106 – Selection folders: a re-encoded copy has equal decoded pixels

- Status: accepted
- Date: 2026-12-14
- Extends: [0105](0105-selection-folders-match-order.md) (the match that finds the pair),
  [0097](0097-duplicates-content-hashes-and-server-visual-hash.md) (the content hash and GD on the
  server)

## Context

The owner approved the selection-folders mockup on 2026-12-14
(`docs/dev/mockup/selection-folders/index.html`) with the rule that a copy counts as unedited only
when its pixels match the original's; anything else is *edited* and stays. Re-encoded copies go to
the trash bin with the identical ones. A re-encoded copy is a JPEG whose bytes differ from its
original (other metadata, a resave) but whose picture is the same. "The same" needs one checkable
definition, because it decides which copy may leave.

Options:

- **A similarity threshold** on the visual hash (ADR 0097): cheap and already stored, but a crop of
  a few pixels or a colour tweak passes it. A copy with a real edit would be trashed.
- **Equal JPEG scan data** (the entropy-coded segments, metadata segments ignored): exact and
  cheap, but a lossless transcode (baseline to progressive) has other scan bytes and equal pixels,
  so it would count as edited. Safe, only less complete.
- **Equal decoded pixels:** decode both files with the same decoder on the server and compare a
  hash of the pixel buffers. Exact by the owner's words; costs a full decode of both files.

## Decision

- **Re-encoded means equal decoded pixels.** The server decodes the copy and its original with GD
  (the decoder ADR 0097 already uses), at full size, with no scaling, rotation or colour
  conversion, and takes SHA-256 of the raw pixel buffer, width and height included (the *pixel
  hash*). Equal pixel hashes with different content hashes make a pair *re-encoded*; any
  difference, including size or orientation, makes it *edited*. There is no tolerance.
- **Only where needed.** The pixel hash is taken only for a pair the match found whose content
  hashes differ and whose original is a rendered file (a RAW or DNG original has no comparable
  pixels; that pair is *DNG only* or *edited*).
- **Bounded.** A file above 60 megapixels or one GD cannot decode gets no pixel hash; its pair is
  *edited* and stays, and the scan says why. The limit is one constant.
- **Stored with its etag** in the module's own table (ADR 0104), so a scan again reuses it while the
  file is unchanged, and the trash re-check (SELFOLDERS-005) recomputes it for an original whose
  etag moved.

## Consequences

- A copy that differs in a single pixel stays. Fewer copies leave than a threshold would let go;
  none leaves that holds an edit.
- Decoding two full JPEGs costs about a second and up to a few hundred MB of memory per pair on
  the server; the scan runs it per chunk, so the request time stays bounded (SELFOLDERS-002).
- The same server and the same GD decode both files, so the result does not depend on the browser.

## Note 2026-12-26: the orientation

GD decodes a JPEG without applying its EXIF orientation, so a copy rotated losslessly (only the
orientation tag changed) had the pixel hash of its original and went to the trash bin as
*re-encoded*. The pixel hash now takes the EXIF orientation (none or an invalid one counts as 1) in
with the pixels. It is stored as `2:` and the Base64 of the SHA-256. A stored hash without that
start left the orientation out: it is read as missing, so the next scan takes it again, and the
trash re-check keeps a copy whose pixel hash is missing. No migration is needed.

## Note 2026-12-29: the memory

The pixel buffer GD wrote was collected in full before it was hashed, so a photo took its picture's
memory up to three times, and one of 45 megapixels ended the process at a limit of 512 MB. The
output is now hashed as GD writes it. The hash is the same as of the picture in one piece. A photo
that does not fit the memory left gets no pixel hash, like one above 60 megapixels, and the try is
stored before the decode, so the run a photo still ends goes on without it (SELFOLDERS-002.46).

## Note 2026-12-29: the whole picture or no hash

GD writes its output through a temporary file and reports success even when that file had no room.
Nothing arrived then, only the orientation was hashed, and different photos had the same pixel hash,
so an edited copy could go to the trash bin as *re-encoded*. The bytes that arrive are now counted,
and a photo has a pixel hash only when exactly the whole picture arrived. A hash taken before cannot
be told from a wrong one, so the format is raised to `3:`: every earlier hash is read as missing,
never compared, and taken again by the background job or the next scan (SELFOLDERS-002.47). No
migration is needed.
