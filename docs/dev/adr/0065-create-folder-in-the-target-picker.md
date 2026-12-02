# 0065 – Create a folder in the target folder picker

- Status: accepted
- Date: 2026-12-01
- Extends: [0018](0018-move-endpoint-and-pair-atomicity.md), [0064](0064-name-template-per-move-and-sequence.md)

## Context

The owner wants to create the target folder while choosing it in *Move to folder*, instead of
leaving the dialog to make it in Files. A move already creates the folders its template names, but
only at the moment of the move; the picker needs the folder to exist to choose it.

## Decision

- **One new route:** `POST /api/v1/folders` with `{parent, name}` creates the folder through
  `OCP\Files` and answers `201` with `{folder: {name, path}}`.
- **New error codes:** `folder-not-writable` (`403`) and `folder-exists` (`409`); an invalid name is
  a `400` `request` with the reason `bad-value`.
- **The server rechecks the name** with the rules the client checks; the client's check only spares
  a request.
- **The picker selects the new folder** as the target at once.

## Consequences

- A folder created in the picker stays when the user then cancels the move; it is empty and visible
  in Files.
- No new table or setting.
