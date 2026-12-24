# EDIT-012 – RAW previews, paste and export

- Status: accepted
- Area: edit
- Origin: [RAW develop concept](../raw-develop.md) (The flow), ADR 0126, mockup
  `docs/dev/mockup/raw-develop/` (`desktop-grid.png`, `desktop-copy.png`, `*-export.png`); tasks
  T11, T16, R09, R11, R12 of [the task list](../edit-tasks.md)
- Depends on: EDIT-006, EDIT-007, EDIT-008, EDIT-010, EDIT-011, DELETE-003

## Purpose

An edited RAW picture looks edited everywhere honeycomb shows it, also on a device that has not
developed it; its settings travel to other pictures without pretending that a RAW and a JPEG mean
the same by white balance; and it can be exported.

## Behaviour

Where a device has the photo's proxy, thumbnails and the loupe show the develop. Where it has not,
they show the **approximate preview**: the same settings on the rendered file, with the white
balance as a shift from the as-shot note and the profile as its contrast and saturation. It cannot
show recovered highlights. Opening Edit always develops.

Between pictures of the same input kind every checked setting travels. Between a RAW and a rendered
picture, white balance and profile do not travel, and a value at its kind's neutral arrives as the
target kind's neutral. Noise reduction exists for a RAW picture only and does not travel either.
White balance is As Shot when temperature and tint are both the photo's as-shot values; otherwise
both travel as they are.

Export renders a RAW picture from its proxy for the sizes up to 2560 px. *Full size* develops the
RAW at full resolution and is offered only where the device can do it.

## Acceptance criteria

### EDIT-012.1 – With the proxy, small pictures show the develop

- **Given** an edited RAW picture whose proxy is on the device
- **When** the grid, the filmstrip or the loupe shows it
- **Then** they show the develop with its edit

### EDIT-012.2 – Without the proxy, they show the approximate preview

- **Given** an edited RAW picture whose proxy is not on the device
- **When** the grid, the filmstrip or the loupe shows it
- **Then** they show the same settings on the rendered file, the white balance as a shift from as
  shot and the profile as contrast and saturation, with the same *Edited* mark, and no RAW is
  fetched

### EDIT-012.3 – Paste between a RAW and a rendered picture

- **Given** settings copied from a RAW picture and a rendered target, or the other way round
- **When** the user pastes
- **Then** white balance and profile are not pasted, a value at the source kind's neutral arrives as
  the target kind's neutral (Sharpening 40 of a RAW arrives as 0), and the toast says "Pasted N
  settings. White balance and profile stay as they are." when both were checked, and names the one
  that was ("White balance stays as it is.")

### EDIT-012.4 – Paste between two RAW pictures

- **Given** settings copied from a RAW picture and another RAW picture as target
- **When** the user pastes
- **Then** a custom white balance arrives as the same temperature and tint, and As Shot arrives as
  As Shot, so each photo keeps its own as-shot value

### EDIT-012.5 – A RAW picture exports from the proxy

- **Given** a RAW picture
- **When** Export opens and a size up to 2560 px is chosen
- **Then** the sizes up to 2560 px are offered at once and the copy is rendered from the proxy,
  developing first where the device has none

### EDIT-012.6 – Full size only where the device can

- **Given** a device that cannot develop at full size
- **When** Export opens on a RAW picture
- **Then** *Full size* is not offered and a line says "Full size is available on a computer."

### EDIT-012.7 – A full-size export shows its progress

- **Given** a full-size export of a RAW picture
- **When** it runs, and when it is stopped or fails
- **Then** the dialog shows the develop's progress with *Stop*; Stop or a failure leaves no file

### EDIT-012.8 – The copy of a RAW picture

- **Given** a RAW picture
- **When** it is exported
- **Then** the copy's capture data comes from the RAW, its colour space is sRGB, and it carries no
  `crs:` and no `honeycomb:` setting (EDIT-008.8)

### EDIT-012.9 – The RAW is gone after a RAW edit

- **Given** a picture whose RAW was removed after a RAW edit
- **When** the picture is shown, and Edit opens
- **Then** its edit shows through the approximate preview, the RAW settings stay in the sidecar byte
  for byte, and Edit shows white balance and profile read-only with the reason "The RAW of this
  photo was removed."

### EDIT-012.10 – Remove RAWs names RAW edits

- **Given** a *Remove RAWs* run that covers pictures with a RAW edit
- **When** its summary shows
- **Then** it counts them and says that their edit will be shown approximately

## Out of scope

Edited previews outside honeycomb, an edited image stored on the server (ADR 0124), a proxy kept on
the server, and DNG or 16-bit export.

## History

| Date | Change |
|---|---|
| 2026-12-21 | Accepted with the owner's approval of the RAW develop concept and ADR 0126 (task T00) |
| 2026-12-23 | The paste logic of .3 and .4 (T11); the toast comes with T16 |
| 2026-12-24 | The toast of .3 names what stayed: white balance, profile or both (T16) |
