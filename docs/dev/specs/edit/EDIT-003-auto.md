# EDIT-003 – Auto

- Status: accepted
- Area: edit
- Origin: [photo editing concept](../minimal-edit.md) (Auto), ADR 0124; tasks T10, T21
- Depends on: EDIT-001, EDIT-002, EDIT-004

## Purpose

One tap sets the Light and Colour sliders from the picture, so the owner's first tap is usually
the last one for Light. Auto is a small, deterministic analysis anyone can read, test and tune,
not a trained model.

## Behaviour

Input: the picture as shown, reduced to at most 480 px after the crop: a 256-bin histogram of
gamma-encoded luminance, its percentiles, the mean saturation and the average colour of the
near-neutral pixels (low saturation, mid-tones). Each step works on the statistics as predicted
after the steps before it. For a RAW picture (EDIT-010) the picture as shown is its unedited
develop, and step 6 returns a temperature and a tint (EDIT-011) instead of increments.

| Step | Slider | Rule |
|---|---|---|
| 1 | Exposure | Move the median towards 0.46 by 60 % of the distance in stops; never push the 99.5th percentile beyond 1.5 × white in linear light; clamp to ±2.00, round to 0.05, leave 0 below 0.10 |
| 2 | Highlights | Negative in proportion to how far the 90th percentile sits above 0.78, down to −60 |
| 3 | Shadows | Positive in proportion to how far the 10th percentile sits below 0.22, up to +50 |
| 4 | Whites, Blacks | Bring the 99.5th percentile to 0.97 and the 0.5th to 0.03; clamp to ±40 |
| 5 | Contrast | From the spread of the 25th to 75th percentile: up to +30 for a flat picture, down to −10 for a harsh one |
| 6 | Temp, Tint | 60 % of the correction that makes the near-neutral average grey, only with at least 2 % near-neutral pixels; clamp to ±25 |
| 7 | Vibrance | From the mean saturation: up to +28 for a dull picture, 0 for a colourful one |
| – | Saturation | Always 0 |

A picture without tonal range (empty, or every pixel in one bin of the histogram) gives nothing to
analyse: Auto sets its Light and Colour sliders to neutral.

The constants are the mockup's until task T21 fits them; the rules stay.

## Acceptance criteria

### EDIT-003.1 – Auto sets Light and Colour as one step

- **Given** a picture open in Edit
- **When** the user taps *Auto* or presses `A`
- **Then** the Light and Colour sliders take the values of the rules above, on their steps and in
  range, as one undo step labelled *Auto*, and a toast says "Auto set the Light and Colour sliders"
  with *Undo*; every slider stays editable

### EDIT-003.2 – Auto leaves the rest alone

- **Given** an edit with a crop, an angle, Effects and Detail
- **When** Auto runs
- **Then** the crop, the angle, Black and white, Effects and Detail are unchanged; on an edited
  picture only the Light and Colour values are replaced

### EDIT-003.3 – Black and white gets no colour moves

- **Given** a picture with Black and white on
- **When** Auto runs
- **Then** Temp, Tint and Vibrance stay as they were

### EDIT-003.4 – No neutral pixels, no white balance

- **Given** a picture with fewer than 2 % near-neutral pixels
- **When** Auto runs
- **Then** Temp and Tint are neutral: 0, and *As Shot* for a RAW picture

### EDIT-003.5 – Same input, same output

- **Given** the same statistics and the same current edit
- **When** Auto runs twice
- **Then** it gives the same values; it uses no randomness, no clock and no network

### EDIT-003.6 – Auto behaves on synthetic histograms

- **Given** synthetic histograms, among them a dark, a flat and a bright one with fixed expected
  values
- **When** Auto runs on them
- **Then** it gives the expected values, of pictures with tonal range a darker one never gets a
  lower Exposure, Auto over its own slider values moves Exposure by less than 0.15 (it reads the
  unedited picture, so nothing adds up), and the share of clipped pixels at either end stays below
  0.5 %; for a grey picture of one narrow tone band whose median is within a third of a stop of
  the target, Auto on the rendered result also finds less than 0.15 of Exposure to move (farther
  off, the 60 % share of step 1 and the other sliders can leave more)

### EDIT-003.7 – Auto recovers a degraded picture

- **Given** a sample picture degraded with the reference renderer (−1.5 and +1 stop, flat, harsh, a
  cool and a warm cast, two combinations)
- **When** Auto runs on the degraded picture and the result is rendered
- **Then** the result is at least 40 % closer to the original in mean ΔE00 in every case, and never
  further away

### EDIT-003.8 – Auto does little on a good picture

- **Given** a good sample picture
- **When** Auto runs
- **Then** Exposure stays within ±0.25 and every other slider within ±15

### EDIT-003.9 – Auto on a RAW picture sets an absolute white balance

- **Given** a RAW picture with a warm cast, and one whose near-neutral pixels are grey
- **When** Auto runs
- **Then** the first gets *White balance* *Custom* with a temperature below its as-shot value,
  inside 2000 to 50000 K, and no increment; the second stays *As Shot*

## Out of scope

Saturation, Effects, Detail and the crop; a trained model; the owner's contact sheet of task T21,
which decides whether the targets are right but gates nothing.

## History

| Date | Change |
|---|---|
| 2026-12-21 | Accepted with the owner's approval of the editing concept and mockup (step E0) |
| 2026-12-21 | Auto for a RAW picture: its input and EDIT-003.9 (ADR 0126, task T00) |
| 2026-12-24 | The analyser for a rendered picture: EDIT-003.2 to .6; a picture without tonal range is neutral, and .6 says what "its own result" means (task T10) |
| 2026-12-24 | *Auto* in the edit screen, by button and by `A`: EDIT-003.1 (task T13) |
