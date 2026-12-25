<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0128 – Small pictures outside the open folder read their edit by sidecar id

- Status: accepted
- Date: 2026-12-24

## Context

A thumbnail shows the edit the XMP cache holds (EDIT-007). The cache is keyed by the sidecar's file
id (ADR 0032), and only the open folder's listing names the sidecars of a photo. Views of other
folders (Duplicates, the library reviews, similar photos, the pairs of the selection folders) need
them too.

## Decision

- **The answers that list photos name their sidecars** where they did not: each similar photo of the
  look-up carries `sidecarIds`, each original of the last selection-folder scan carries `sidecars`
  like its copy. The fields are added; nothing else changes.
- **The client asks the existing cache look-up** for those ids, in one request per view. No new
  route and no new column.
- **A crop needs the photo's orientation**, which these answers lack: the client lists the folder of
  a cropped photo, once, instead of adding the orientation to every answer.

## Consequences

- A folder honeycomb never listed has no cache row, so its photos show unedited there.
- Folder covers read the ids from the stored folder summary: a nullable column `preview_sidecars`
  beside `previews`, which keeps its format and length (FOLDERS-005.35, added 2026-12-25).
