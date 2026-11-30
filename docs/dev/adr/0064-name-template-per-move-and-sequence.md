# 0064 – A name template per move, the sequence token and the job code in the file name

- Status: accepted
- Date: 2026-11-30
- Extends: [0004](0004-name-templates-use-framehive-language.md), [0063](0063-folder-move-and-job-code.md)

## Context

Owner testing of the job code (ADR 0063) found the move dialog hard to use. No preset used
`{job}`, so the *Job code* field never showed. The template could only be changed in the
settings, away from the move it names. The move summary was one flat list of files. A photo
whose name had no trailing digits could not be moved at all with a `{number}` template.

The owner reviewed a redesign in the mockup and decided:

- The job code belongs in the file name, not only in the folder, so a file keeps the shoot's
  name after it leaves the folder.
- The original file number stays in the new name, so a photo can still be found by the number
  the camera gave it.
- A counter that runs across moves needs a stored state that drifts between devices; a number
  that only counts the pictures of one move needs none.

## Decision

- **Template per move:** the move dialog offers the presets and a *Custom* editor and starts with
  the stored template. A switch, on by default, saves the move's template as the setting
  (`moveTemplate`) once the move moved a file.
- **Presets:** *By day and job* is the new default,
  `{date:%Y}/{date:%Y-%m-%d}_{job}/{date:%Y%m%d}-{date:%H%M%S}_{job}_{number}.{ext}`; then *By job*,
  *By day* (the old default), *Job and number* and *Keep names*. *By day, full date in the name*
  is no longer a preset; a stored template equal to it stays the user's own.
- **`{seq}` and `{seq:N}`:** the picture's position among the move's pictures in view order, from
  1, at least N digits (1–6). Nothing is stored.
- **`{number}` falls back to the sequence** when the base name has no trailing digits; the move
  summary notes it per photo instead of refusing the photo.
- **Job code:** always asked; required only when the template uses `{job}`.

## Consequences

- No new setting, table or endpoint; `moveTemplate` is written from the move dialog too.
- Every photo can be named, so the move summary loses its "cannot be named" state (MOVE-004.15
  removed); only a photo that would leave its storage is not moved.
- The same template can give different names to the same photo in two moves when `{seq}` is in it,
  because the position depends on the move. The preset that uses it keeps `{number}` next to it.
- Users without a stored template get the new default and are asked for a job code.
