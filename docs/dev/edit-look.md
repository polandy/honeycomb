# Measuring the look of the edit

honeycomb's edit should look like the same settings in a crs-aware developer: a program that develops
photos and reads and writes the Camera Raw settings (`crs:`). This runbook makes the reference
pictures from such a program and compares honeycomb's render with them. What is compared, and the
limits, are in [EDIT-002](specs/edit/EDIT-002-render-and-look.md) ("The look is verified").

You need the export once. Repeat it only when the fixture list or a sample picture changes; the
comparison then names the fixture that is missing.

## What you need

- A checkout of honeycomb with Node, and once in it: `npm ci` and `npx playwright install chromium`.
- A crs-aware developer that edits JPEG files. Nothing below depends on a certain one.
- About half an hour.

Run every command in the root of the checkout.

## The export, step by step

1. **Write the folder.** Name a new folder outside the checkout:

   ```sh
   node scripts/edit-fit/prepare.ts ~/look/prepared
   ```

   It holds 41 pictures, such as `contrast-low.jpg`, and beside each a sidecar of the same name,
   `contrast-low.xmp`. The settings are in the sidecar and inside the picture, so it does not matter
   which of the two the program reads.

2. **Open the folder** in the crs-aware developer. If it imports pictures into a catalogue, import
   them without a preset, without automatic corrections and without renaming.

3. **Check that the settings are taken over.** Change nothing, only look:

   - `exposure-high` shows Exposure +1.00 and every other slider at its rest,
   - `contrast-low` shows Contrast −50,
   - `grayscale` is black and white,
   - `vignette-shaped` shows Vignette −50, Midpoint 25 and Feather 25,
   - `look-crisp` shows Texture +25, Clarity +30, Dehaze +20 and Sharpening 60.

   If the sliders are all at rest, tell the program to read the metadata from the files; most have
   such a command. If they still are, stop: this program does not read `crs:` settings from a JPEG,
   and its exports would be the unedited samples.

4. **Export all 41 pictures** into a second, empty folder, for example `~/look/exported`, with:

   - format JPEG at quality 100, or PNG with 8 bits,
   - colour space sRGB,
   - full size: no resizing and no crop,
   - no sharpening for output, no watermark and no border,
   - the file names unchanged.

   The folder must hold only these exports. Any other file is refused by name.

5. **Import the exports:**

   ```sh
   node scripts/edit-fit/import.ts ~/look/exported
   ```

   It checks every export and stores nothing unless all are right. Then it writes the references and
   the pixels of the samples to `tests/fixtures/edit/reference/rendered/`. The first import also
   writes the limits to `tests/fixtures/edit/tolerance.json`; a later one keeps those that are there.

6. **Compare:**

   ```sh
   node scripts/edit-fit/compare.ts
   ```

   It takes about a minute and prints a line per fixture: the mean and the 95th percentile of the
   colour difference ΔE00, each with its limit, and last the size of the references. For scale: 1 is
   about the smallest difference a trained eye sees, above 5 two renders look like different edits.
   `FAIL` above a limit is a result, not a mistake of yours: closing that gap is the fit (task T21).
   A difference that is far off for nearly every fixture means the export was not made as in step 4.

7. **Open the pull request** with `tests/fixtures/edit/reference/` and
   `tests/fixtures/edit/tolerance.json`, and paste the printed lines into a comment. Name the program
   and its version there, so that the export can be repeated.

## When a command stops

| Message | What to do |
|---|---|
| `… is not empty; name a new folder` | Prepare into a new folder; nothing is overwritten |
| `… has no export of …` | Export the named pictures too, then import again |
| `… is a sidecar: this is the prepared folder` | Name the folder of the exports, not the prepared one |
| `… belongs to no fixture` | Remove the file, or export without renaming; in the reference folder it is left over from an older fixture list, so delete it |
| `… is there twice` | Keep one file per fixture, not a JPEG and a PNG |
| `… is 1536 × 1022, its sample 768 × 511; export at full size` | Export again without resizing |
| `… is no picture that can be read` | The file is damaged or in another format; export it again |
| `… is missing` | Run the steps above; the message names the file |

## The scripts

Each takes `--kind rendered`, the default, for pictures edited from their rendered file. `--kind raw`
is for the RAW fixtures of slice R17, which has no samples yet.

| File in `scripts/edit-fit/` | Does |
|---|---|
| `fixtures.ts` | The fixture list, generated from the registry of the adjustments |
| `prepare.ts` | Writes the folder of step 1 |
| `import.ts` | Decodes the exports in the pinned Playwright Chromium, scales, blurs and stores them |
| `compare.ts` | Prints the comparison; exit code 1 above a limit or above 10 MB of references |
| `look-check.ts` | `checkLook`, the check `compare.ts` and the look test share |
| `png.ts` | Reads and writes 8-bit RGB PNG files |

`node scripts/edit-fit/compare.ts --synthetic` checks the tool itself, without exports, a browser or
a network. It makes a sample in code, renders its "exports" with Exposure 10 % too strong and imports
them. Every fixture without Exposure must then measure exactly 0, and `exposure-low` the known
difference. The unit tests run the same.

The sample pictures and their licences are listed in `tests/fixtures/edit/samples/SOURCES.md`.
