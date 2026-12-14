# Selection folders

Many photo libraries hold old *selection folders*: folders such as `selektion-trip-asia-2009` or
`Auswahl 2011` into which the best photos of a trip were once copied. The **Selection folders** page
finds those copies, names the original each one came from, and shows how sure that is. It writes
nothing while it scans. **1 · Tag photos** then writes the trip tag into the originals' sidecars;
moving verified copies to the trash bin follows in a later release, each step only after your
confirmation.

## Choose the folders

Open **Selection folders** in the navigation. The page lists the folders below your library roots
whose name contains `selekt`, `auswahl`, `selection` or `best of`, with their photo counts, ticked.
A folder whose name says only *best of* reads "not a selection?" and starts unticked. **Add a
folder…** opens the folder tree and adds any other folder, ticked. **Scan 3 folders** starts the
scan; with nothing ticked it is off and says "Tick at least one folder".

## The scan

The scan reads the library, then the copies, then matches them, and shows "Matching 1,240 of 2,010
photos…" with the counts per rule. **Pause** waits and **Resume** goes on; **Stop** ends the scan,
and the folders it did not finish read **Not scanned**. **Keep culling** goes back to the cull while
the scan goes on; it shows under **Background jobs**. Leaving honeycomb stops the scan; the next
visit reads "The scan stopped at … photos." with **Resume**.

A copy is matched to its original by the document id Lightroom or digiKam wrote, by the same bytes,
or by the capture time, camera serial and image number. Only photos outside the ticked folders, below
your library roots and not in hidden or shared folders, count as originals.

## The preview

The top shows the ticked folders and their photos, one bar and its legend:

- **Identical**: the same bytes as the original.
- **Re-encoded**: other bytes, the same pixels (saved again).
- **Edited**: cropped, retouched or exported differently, or the pixels could not be compared.
- **DNG only**: the original exists only as a RAW file.
- **No original**: nothing matched, more than one original matched, or the file could not be read.

Each folder row has its own bar; unticking a folder leaves it out. Press a row to open its detail:
the trip, the tag the originals will get (`Selektion/<trip>`, with **Edit tag**), the folders that
hold the originals, and the pairs, which the class chips filter. Each pair shows the copy, the
original, the class and why; a thumbnail opens the file in Files. Under **More**, **Exclude** leaves
a pair out of every later step and **Not a copy** treats it as having no original; both can be taken
back and are kept with the scan.

On a phone the detail opens as its own view with **Back to Selection folders**; on a tablet in
landscape and on a desktop it stands beside the list.

**Scan again** scans the same folders and reads only the files that changed; **Choose folders** goes
back to the list of folders.

## Step 1: tag the originals

Under the list a footer shows the steps, *1 Scan · 2 Tag originals · 3 Trash copies*, and the button
**1 · Tag 2,010 photos**. Step 2 stays locked ("Step 2 unlocks when the tags are written.").
The button opens a confirm that counts what gets the tag `Selektion/<trip>`:

- the originals of identical and re-encoded copies;
- the originals of edited copies, and those copies too, which also get `Derivative`;
- the originals of DNG-only copies, in their RAW's sidecar;
- copies without an original, which get the tag themselves.

Excluded pairs and unticked folders take no part. No file moves in this step: honeycomb writes the tag
into `digiKam:TagsList`, `lr:hierarchicalSubject` and `dc:subject` of each photo's sidecar and creates
a missing sidecar beside the photo; the JPEG itself is not changed. It also works with *protect
originals* on.

The step runs as the job **Tagging photos** with **Stop**; the first frame already reads
"Tagging 0 of 2,010 photos…". A photo that has the tag already counts as done and is not
logged. It ends as "Tagged 2,010 photos", or "Tagged 1,990 photos · 20 failed" with **Details**
(each file and why: *changed since it was read*, *read only*, *could not be saved*) and
**Try failed files again**, or "Stopped: tagged 400 of 2,010 photos".

### Remove these tags

The result line carries **Remove these tags**, and so does the page after a reload while the tags of
the last run are on. It takes off exactly the tags that run added, from exactly those files; tags a
photo had before stay, and a tag you removed meanwhile is skipped. Until you press it, the folder's
**Edit tag** is disabled ("Remove these tags first to change the tag").
