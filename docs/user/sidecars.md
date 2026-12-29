# Sidecars and digiKam

honeycomb writes your decisions — stars, flag, colour label, *Keep RAW* and tags — into XMP
sidecars next to your photos, where digiKam, darktable and Lightroom read them. The photos
themselves are never changed.

Stars, colour labels and tags are written into the sidecars at once, without a setting to turn on.
Flags (pick, reject) and *Keep RAW* are kept by honeycomb itself, one per photo for everyone who
reaches it, and by default written into the sidecars too: digiKam sees your picks at its next scan,
and a pick or reject you change in digiKam shows in honeycomb the next time you open the folder.
Turn off *Write picks, rejects and Keep RAW to XMP sidecars* in
[settings](settings.md#xmp-sidecars) to keep them in honeycomb alone; they then reach the sidecars
only when you choose *Write picks/rejects to XMP* in the ⋯ menu, whose entry shows how many sidecars
differ, and a pick or reject changed in digiKam is still taken over when you open the folder. A
sidecar that holds no pick, reject or *Keep RAW* never takes yours away, whatever else another
program changes in it; to unflag a photo there, set digiKam's pick label to none.

## When honeycomb writes

honeycomb writes the sidecars of every photo you may change, without a setting and without asking
first, shared folders and folders without file versions included. In a folder you may only read
nothing can be rated, and a single photo shared with you without the *Edit* right gets no sidecar
([shared folders and permissions](shared-folders.md)).

## What honeycomb writes

- **Names.** honeycomb reads `IMG_0001.NEF.xmp` and `IMG_0001.xmp`. It creates the first form,
  one per file: a pair without sidecars gets `IMG_0001.NEF.xmp` and `IMG_0001.JPG.xmp`. In a
  folder whose sidecars are all named like `IMG_0001.xmp`, it creates one shared sidecar of that
  form instead. Files with an ambiguous name, such as `A.JPG` next to `A.jpg`, always get their
  own, such as `A.JPG.xmp`.
  darktable's duplicates such as `IMG_0001_01.NEF.xmp` are neither read nor written, but are
  deleted with the photo.
- **Merging.** Only the fields you changed are written; everything else another program stored in
  the sidecar stays, also when it edited the file directly on the storage: such an edit is noticed
  at the next save and merged in. A new sidecar starts from the stars, flag and colour label the
  photo's other sidecars already state; a tag change or an edit takes their tags over too, and a
  rotation writes only the orientation, unless the JPEG has embedded XMP. A JPEG's new sidecar
  starts from everything the JPEG's embedded XMP holds, such as title, description, tags and faces,
  because digiKam reads only the sidecar once there is one, and the RAW's sidecar created with it
  always gets the same stars, flag, colour label and orientation. Only develop settings and the
  *extended XMP* some programs add for very large data stay in the JPEG.
- **When.** Changes to a photo are saved when you go on to another photo, or two seconds after the
  last change; until then its tile in the grid and the loupe's title row show *Not saved yet*.
  Leaving the page saves at once, and so does starting a search, which waits for the save.
- **Rotation.** *Rotate left* and *Rotate right* in the loupe's ⋯ menu, or `,` and `.`, turn a
  photo at once and store the orientation as `tiff:Orientation` in its sidecars; the image file is
  never written, also when your admin protects the originals. digiKam, which reads the same tag
  (it writes the file's own EXIF tag by default), shows the photo turned when it reads sidecars.
  A pair turns together; in a series only the shown photo turns. Undo is the opposite turn.
  honeycomb does not detect on its own that a photo needs turning.
- **Versions.** An existing sidecar is only replaced where its folder keeps file versions, so the
  version before honeycomb's write can be restored in Nextcloud's *Versions* tab.

How each value shows in the other programs: [ratings, flags and colour
labels](ratings-flags-colours.md); tags: [tags](tags.md).

## Set up digiKam

digiKam ignores sidecars by default. Turn on reading and writing of sidecars, keep the
`IMG_0001.NEF.xmp` naming, and let the Nextcloud desktop client sync the folder to the computer
that runs digiKam. The settings step by step: [digiKam
settings](ratings-flags-colours.md#digikam-settings). digiKam sees honeycomb's changes at its next
scan of the folder.

## When a sidecar changes elsewhere

- **While honeycomb writes.** honeycomb checks that a sidecar is still the one it read just before
  it replaces it. If digiKam or a sync changed it in between, honeycomb reads it again, merges your
  change into it and saves once more, without asking. If it changed yet again, the write fails
  with *The sidecar changed again while honeycomb wrote it*. The same holds for a sidecar
  honeycomb is about to create: if another program, tab or device created it in the meantime,
  honeycomb reads that one, merges your change into it and saves once more. This is how culling
  writes. The Duplicates cleanup does not merge: it skips the group and keeps its copies. Nor does
  *Remove RAWs* merge the sidecar it starts for the JPEG; the RAW then stays.
- **Before you undo.** *Undo* takes back only what honeycomb wrote. If another program gave the photo
  another rating, label or flag since, its sidecar keeps that value and the message says *Another
  program changed the photo since; undo keeps its value*.
- **Between two culls.** When you open a folder set, honeycomb takes over the decisions in the
  sidecars of photos it has no decision for yet. For a photo you already decided, honeycomb
  remembers which version of each sidecar it last wrote or read. If digiKam changed the pick,
  reject or *Keep RAW* since, honeycomb takes it over and writes it to the photo's other sidecars.
  It does the same for a sidecar it never saw, where the photo is unflagged without *Keep RAW*.
  Otherwise it writes its own decision to the sidecars that differ. So when both changed, digiKam's
  wins. With *Write picks, rejects and Keep RAW to XMP sidecars* off, honeycomb still takes over a
  change made on the desktop, but writes nothing to the sidecars; where nothing changed it keeps
  its own decision. Photos in folders you may only read are left as they are.
- **Before deleting.** Deleting reads each rejected photo's sidecars afresh and leaves a photo
  alone when they no longer say rejected ([deleting photos](deleting.md)).

- **When you close the tab.** A photo's last steps wait two seconds before they are written; closing
  or hiding the tab writes them at once, in small requests the browser finishes after the tab has
  gone. Nothing writes sidecars while no tab is open.

## When a sidecar cannot be written

honeycomb checks the stored size after each write; a sidecar that was stored with another size
counts as a failed write, and honeycomb leaves the file as it is and reads it again on the next
round. Keep the Versions app on for folders with sidecars
([ADR 0080](../dev/adr/0080-sidecar-write-guarantees.md)).

A failed write names its reason, for example *Could not write 2 sidecars. You may not change this
sidecar or create files in its folder* (with *More reasons in Details* when they differ);
the change is taken back for that photo, so it shows what its sidecars still hold, and
**Details** lists each file with the reason. Change the photo again to try once more. A pick,
reject or *Keep RAW* is not taken back: honeycomb keeps it and tries the sidecar again the next
time you open the folder. honeycomb
never overwrites a sidecar it cannot read — not
well-formed XML, not UTF-8, larger than 1 MiB — and then leaves that photo unchanged until you
open the folder again. honeycomb sends and reads sidecars in requests of at most 16 MiB; it splits
larger batches itself, so you notice nothing. Folders you may only read, and shared folders: [shared
folders](shared-folders.md).

## Clean up orphaned sidecars

When a photo is deleted outside honeycomb, for example on the desktop, its sidecar can stay
behind. Open **Orphaned sidecars** in the navigation to find and remove such sidecars:

1. Choose a folder in the folder tree (its subfolders are always included), or press **Whole
   library**.
2. Press **Find orphaned sidecars**. Nothing changes yet. The scan runs as a background job: a bar
   shows how many sidecars it found, their size, the folders and the folder it is looking at, with
   **Pause**, **Resume** and **Stop**; **Stop** keeps what it found. After a reload the view offers
   **Resume scan**. The list shows every orphaned sidecar by folder, with each folder's count and
   size, each file name and size, and the total above.
3. Check the list, then press **Move N sidecars to trash**. Choosing another folder or finding
   again drops the list without moving anything.
4. The button turns busy at once and the count reads "0 of N sidecars moved", then grows. The move
   runs **on the server**: you can close the tab, reload or switch device, and it goes on. When you
   open honeycomb again, the job shows in the job strip and the view shows its count or, once it
   ended, its report. With the page open the move starts at once; with every page closed it goes
   on at the next run of Nextcloud's background jobs (cron, usually every five minutes; with the
   *AJAX* setting only while someone uses Nextcloud). Nextcloud's activity lists the sidecars as
   deleted by you. **Stop** ends it after the 20 sidecars on
   their way. Only one move runs per account; scan and move never run together: the view says
   "Locked while a job is running". The end says how many moved to the trash bin, how many the
   server skipped (each with its reason) and how many are left. **Retry** moves the ones left or
   locked as a new move, and **Open trash bin** opens Nextcloud's trash bin, where you can restore
   a sidecar.

If the page loses contact with the server twice in a row, it stops following the move and says
"it may have run on the server": the move goes on there. Press **Retry** to follow it again.

Moving a sidecar costs about 50–60 ms, almost all of it Nextcloud's own move into the trash bin, so
2,000 sidecars take about two minutes.

A sidecar is orphaned when no photo or video it belongs to is **in its own folder**:
`IMG_0001.CR2.xmp` (digiKam, darktable) belongs to `IMG_0001.CR2`, `IMG_0001.xmp` (Lightroom)
belongs to any `IMG_0001.*` photo or video, and a darktable duplicate `IMG_0001_01.CR2.xmp`
belongs to `IMG_0001.CR2`; upper and lower case do not matter. A photo in another folder does not
count, so if you keep RAW files in a subfolder of their own, check the list before you confirm.

A sidecar is skipped rather than moved when, since the list was made, a photo or video it belongs
to arrived in its folder, the sidecar changed or is gone, you may not delete it, or the trash bin
would not keep it; honeycomb never deletes an orphaned sidecar for good. Hidden folders and
folders shared with you, group folders and external storage are not searched.
