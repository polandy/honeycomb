# EDIT-010 – RAW develop: source, proxy and wait

- Status: accepted
- Area: edit
- Origin: [RAW develop concept](../raw-develop.md) (Which photos are developed, The flow), ADR 0126,
  mockup `docs/dev/mockup/raw-develop/` (`*-developing.png`, `*-edit.png`); tasks R01, R02, R06, R07
  of [the task list](../edit-tasks.md)
- Depends on: EDIT-001, EDIT-002, EDIT-004, LISTING-002, APP-005

## Purpose

A picture with a RAW of a supported camera is edited from the RAW's sensor data, so highlights,
white balance and the look are no longer fixed by the camera's JPEG. This spec fixes which pictures
are developed, what the user sees while a RAW is prepared, and what is kept on the device.

## Behaviour

A picture's **input kind** is `raw` when it has a RAW file of a supported camera, else `rendered`.
A video has no input kind: it is never edited (EDIT-004.2).
The kind belongs to the picture, not to the device. Supported cameras are an explicit list, each
proven by a fixture; the first is the Fujifilm X-T5 (uncompressed, lossless and lossy compressed
RAF, full frame and crop modes).

To **develop** a RAW picture the browser fetches the RAW once, decodes it in a background worker and
reduces it to a **proxy**: a linear picture of one third of the camera's image size in each
direction (2576 × 1717 px for the X-T5). The proxy is kept on the device, so the next Edit of the
photo starts at once and works without a connection. It is a cache: under a size limit the least
recently used proxies go first, and a changed original is developed again. The server stores no
proxy and no developed image.

While a RAW is prepared, the picture on screen stays, and a progress line on it names the step
(*Loading RAW · 41 MB*, *Decoding RAW*, *Building the proxy*) with a bar and *Cancel*. A failure
shows one of three sentences with *Try again* and *Cancel*:

| Failure | Sentence |
|---|---|
| no connection, or the fetch failed | "The RAW could not be loaded. Check the connection." |
| the file is missing, damaged or of an unsupported form | "This RAW file cannot be developed." |
| the device runs out of memory | "This device does not have enough memory to develop this RAW." |

A device that refuses to store the proxy develops all the same and keeps the proxy only while Edit
is open.

## Acceptance criteria

### EDIT-010.1 – A supported RAW is edited from its sensor data

- **Given** a picture with a RAW of a supported camera
- **When** Edit opens
- **Then** the edit is rendered from the RAW's sensor data and the title shows the chip *RAW* (on a
  phone, a tag on the photo)

### EDIT-010.2 – Every other picture is edited on its rendered file

- **Given** a picture whose RAW is of another camera, or a picture without a RAW
- **When** Edit opens
- **Then** it is edited on its rendered file as EDIT-002 says, and no *RAW* chip shows

### EDIT-010.3 – An unedited RAW picture is not developed for viewing

- **Given** an unedited RAW picture
- **When** the grid, the filmstrip or the loupe shows it
- **Then** it is the JPEG of the pair or the RAW's embedded preview, and no RAW is fetched

### EDIT-010.4 – The first develop shows its progress

- **Given** a RAW that was not developed on this device before
- **When** Edit opens
- **Then** the picture on screen stays, a progress line names the step and shows a bar, the panel's
  controls do not react, and *Cancel* leaves Edit and stops the fetch

### EDIT-010.5 – A developed photo opens at once, also offline

- **Given** a photo whose develop finished on this device
- **When** Edit opens it again, also without a connection
- **Then** the developed picture shows without a progress line

### EDIT-010.6 – A changed original is developed again

- **Given** a photo with a proxy on the device whose RAW changed since (another etag)
- **When** Edit opens
- **Then** the photo is developed again and the old proxy is not used

### EDIT-010.7 – A failed develop says so and saves nothing

- **Given** a develop that fails for one of the reasons of the table above
- **When** it fails
- **Then** the photo area shows that reason's sentence with *Try again* and *Cancel*, no error text
  of the browser shows, and nothing is saved

### EDIT-010.8 – The proxy cache is bounded

- **Given** a device whose proxies reach the size limit
- **When** a new proxy is stored
- **Then** the least recently used proxies are removed first and no message shows; a device that
  refuses storage still develops

### EDIT-010.9 – The proxy has the camera's frame and no pattern

- **Given** an X-T5 RAF, uncompressed, lossless or lossy compressed, full frame or a crop mode
- **When** it is developed
- **Then** the proxy is one third of the camera's image size in each direction, and a uniform grey
  patch stays uniform within 1 % per channel

### EDIT-010.10 – Opening and closing changes nothing

- **Given** an unedited RAW picture
- **When** Edit is opened and closed without a change
- **Then** no property is written and no *Edited* mark shows

## Out of scope

White balance, profile, highlights and lens corrections (EDIT-011); thumbnails, paste and export of
a RAW picture (EDIT-012); developing on the server, a proxy kept on the server, the view of single
sensor pixels inside Edit, cameras beyond the list, and Immich assets (ADR 0041).

## History

| Date | Change |
|---|---|
| 2026-12-21 | Accepted with the owner's approval of the RAW develop concept and ADR 0126 (task T00) |
| 2026-12-22 | A video has no input kind (ADR 0125) |
