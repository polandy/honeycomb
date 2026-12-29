<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0136 – digiKam versions are told by reading the files of the page

- Status: accepted
- Date: 2026-12-29
- Extends: [0135](0135-duplicate-copies-that-stay-checked-per-page.md) (two more reasons why a copy
  stays)

## Context

A digiKam version is a deliberate edit of a photo and often looks the same to the visual hash, so
*Duplicates* offered it, or its original, for removal. digiKam marks a version with
`digiKam:ImageHistory` in the file's own XMP (DUPLICATES-002, *digiKam versions*). The server's XMP
cache holds what the client read from sidecars and knows nothing of this property.

## Decision

- **The server searches the bytes for the property name,** without parsing the XMP: ADR 0006 keeps
  XMP logic in TypeScript, and the question is only whether the property is there. A false hit keeps
  a copy too many, which is the safe side.
- **At the listing, for the page asked for,** beside the check of ADR 0135, with the answer kept in
  Nextcloud's distributed cache per file id and etag for 30 days. No table: a lost cache costs a read.
- **At the removal, from the file itself,** for the copies that go and for the kept one. It answers
  the new result `version`.
- **What cannot be read counts as a version.**

## Options considered

- **Read it in the browser** with the embedded XMP it already fetches for the merge: the listing could
  not show it, and the server could not refuse it.
- **A column filled by the hashing job:** quicker pages, but a new table or a rescan of every library,
  and the removal has to read the file anyway.
- **`digiKam:ImageUniqueID`:** any file digiKam saved has one.

## Consequences

- The first listing of a page reads the start of each JPEG and of each HEIC without XMP, and every
  other HEIC, PNG, TIFF and the like in full. Later ones read only changed files.
- A file whose XMP was removed after digiKam saved it is no version any more.
