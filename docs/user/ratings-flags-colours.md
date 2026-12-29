# Ratings, flags and colour labels in other programs

honeycomb keeps your decisions — stars, flags and colour labels — and writes them into the XMP
sidecar files next to your photos (`IMG_0001.NEF.xmp` or `IMG_0001.xmp`). You can rate a photo
only when you may change its folder; a photo in a folder you may only read cannot be rated. Setting
anything on a photo updates the sidecars it already has, and a file without one gets a new
`IMG_0001.NEF.xmp`. A photo you have not touched gets none. digiKam, darktable and Lightroom
Classic read those files, so a photo you rated on a tablet shows the same stars on your desktop.
When you open a folder for the first time, honeycomb also picks up what these programs have already
written.

While you stay on a photo, honeycomb collects your changes and writes them once you move on, or
after two seconds without a change. Until then the grid tile shows a small white ring next to the
stars. Leaving the page, deleting and moving write what still waits first.

Deleting goes by the flags as the server holds them as it deletes, not as honeycomb last showed
them. [*Review rejects*](deleting.md) deletes a photo only while it is still rejected, and *Remove
RAWs* only while it is neither *Keep RAW* nor rejected. If someone changed it in between, the photo
is skipped and the report says why; press *Reload folder* on the message to see its current state. A
deleted photo takes its sidecars into the trash bin with it. Before a RAW goes, its sidecar is read
again and copied into the JPEG's own sidecar, with the rating, colour label, tags and what other
programs such as digiKam stored there (face regions, for example), and with what only the JPEG's
embedded XMP holds, so nothing is lost; the pick or reject and *Keep RAW* stay in honeycomb. If the
sidecar or the JPEG cannot be read, or the new sidecar cannot be written, the RAW stays.

Flags (pick, reject) and *Keep RAW* are kept by honeycomb itself, one per photo for everyone who
reaches it, and by default written into the sidecars at once; a pick you change in digiKam is taken
over at the next visit. With *Write picks, rejects and Keep RAW to XMP sidecars* off, flags and
*Keep RAW* go only through *Write picks/rejects to XMP* in the ⋯ menu, and until then digiKam may
still show an old pick of its own.

Flags and *Keep RAW* belong to the file's Nextcloud file ID, not to its name or content. A photo
you upload again or that a rescan registers under a new ID loses its flag; the sidecar still holds
it, and honeycomb takes it over again when it first sees the new file.

## What each program sees

| In honeycomb | digiKam | darktable | Lightroom Classic |
|---|---|---|---|
| 1–5 stars | the same stars | the same stars | the same stars |
| **Picked** | Accepted | nothing (darktable has no picks) | Picked (13.2 and later) |
| **Rejected** | Rejected | Rejected | Rejected (13.2 and later) |
| **Unflagged** | no pick label | not rejected | unflagged |
| a colour label | the same colour | red, yellow, green, blue and purple only | the label's name, e.g. "Red" |

honeycomb's colours are digiKam's nine: red, orange, yellow, green, blue, magenta, gray, black and
white. Magenta is called "Purple" in darktable and Lightroom.

## digiKam settings

digiKam sees honeycomb's decisions only when it reads sidecars, which it does not do by default.
In digiKam 8, under **Settings → Configure digiKam → Metadata** (the wording may differ between
versions):

- **Behavior:** turn on writing for rating, pick label, colour label and tags.
- **Sidecars:** turn on *Read from sidecar files* and *Write to sidecar files*, with *Write to XMP
  sidecar only* or *Write to image and XMP sidecar*. Leave the option for sidecar file names
  compatible with commercial programs off: digiKam then reads `IMG_0001.NEF.xmp`, the name
  honeycomb creates; with it on, digiKam reads only `IMG_0001.xmp` and ignores honeycomb's file.

Without *Read from sidecar files*, digiKam's own write replaces the sidecar and drops what it does
not know, such as *Keep RAW* and darktable's edit history.

digiKam picks up honeycomb's changes at its next scan of the folder. darktable reads a changed
sidecar only when its crawler runs (**Preferences → Storage → look for updated XMP files on
startup**, off by default) and you confirm the update.

## Whether a decision is saved

A decision looks final the moment you press the key, but its save can still be on its way: the
flag save waits in a queue, and the sidecar write is held for up to two seconds, or until you
leave the picture. A small status next to the progress in the grid's toolbar, and in the loupe's
top bar, tells you where it stands:

- **Saving…** while at least one write is open.
- **All saved** once every write has answered.
- **Not saved**, in the warning colour, when the last write that answered failed and the photo is
  back as it was. It stays until the next write succeeds; the error message and the marks on the
  tiles still say which photos it was.

Below 1200 px the status shows only its icon; the text is its name and its tooltip. The
Immich cull does not show it.

## What can get lost

- **Stars on rejected photos.** darktable stores "rejected" in place of the stars, so a rejected
  photo has no stars in the sidecar. honeycomb remembers them; the other programs do not.
- **Picks in darktable.** darktable has no picked state; it sees a picked photo as not rejected.
- **Lightroom before Classic 13.2** keeps picks and rejects in its catalog only. honeycomb cannot
  see them, and Lightroom does not read honeycomb's. Since 13.2 (February 2024) Lightroom writes
  them to XMP, but it only saves a changed flag together with another change, and Adobe has not
  documented the field.
- **Colours darktable does not have.** Orange, gray, black and white show as no colour in
  darktable.
- **Lightroom and JPEG files.** As far as we know, Lightroom keeps a JPEG's metadata inside the
  JPEG and reads only `IMG_0001.xmp` next to a RAW file, so it may not see decisions made in
  honeycomb for JPEG-only photos.
- **digiKam's "Pending".** honeycomb shows a pending photo as unflagged and keeps it pending in
  the sidecar until you pick or reject it.
- **Tags** are a separate feature: see [tags](tags.md).
- **Keep RAW** is honeycomb's own marker. It is kept in the sidecar, but no other program shows
  it.

## Several colour labels from darktable

darktable lets a photo have more than one colour label; honeycomb shows one. It shows the first in
darktable's order — red, yellow, green, blue, purple — so a photo labelled blue and red appears
red. The other labels stay in the sidecar until you choose a colour label for that photo in
honeycomb; then darktable gets just that one label, matching what you see in honeycomb.

## When programs disagree

If a photo has two sidecars that disagree (one per file of a RAW+JPEG pair, or both
`IMG_0001.NEF.xmp` and `IMG_0001.xmp`), honeycomb uses the one changed most recently, and the RAW
file's sidecar if they were changed at the same time.

A JPEG without a sidecar of its own counts with the XMP stored inside it, as in digiKam; honeycomb
reads it but never changes the photo. When your first change gives such a JPEG a sidecar, its own or
one shared with its RAW, everything its embedded XMP holds is copied into it, except develop
settings, so digiKam shows the same values.

Everything else in a sidecar — darktable's edit history, Lightroom's develop settings — stays as
it was when honeycomb writes it. Tags are the one other thing honeycomb writes ([tags](tags.md)).

## Shared folders

In a folder shared with you, or one you share — with other users, by public link or by mail, as a
group folder or on external storage several users mount — everyone with access sees the sidecars.
honeycomb writes there without asking, like anywhere you may change the folder. In a folder you may
only read nothing can be rated: a message says *Not changed: read only*, and the loupe's info
panel names the reason under *Written to*. A sidecar that cannot be written, because it is locked,
was changed by another program, is not XMP or the storage is full, is reported with its reason.

## When a sidecar cannot be written

If a sidecar cannot be written — you may not change it, it is locked, or it is not valid XML —
honeycomb says *Could not write 2 sidecars* and the reason. **Details** lists each file with the
reason. A rating, colour label or tag that cannot be saved is taken back for that photo, so it
shows what its sidecars still hold; change it again to try once more. A pick, reject or *Keep RAW*
is not taken back: honeycomb keeps it and tries the sidecar again the next time you open the
folder. honeycomb never overwrites a sidecar it cannot read.

If you close or reload the browser tab while a decision is still being saved, the browser asks
before it leaves the page.

A photo you may only read shows a lock on its tile; the decision buttons are greyed. *Clear
picks/rejects* in the ⋯ menu sets every photo of the folders you may change back to *unflagged*,
also those the filters hide; undo brings the flags back.
