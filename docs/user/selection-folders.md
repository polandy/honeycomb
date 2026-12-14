# Selection folders

Many photo libraries hold old *selection folders*: folders such as `selektion-trip-asia-2009` or
`Auswahl 2011` into which the best photos of a trip were once copied. The **Selection folders** page
finds those copies, names the original each one came from, and shows how sure that is. It writes
nothing and moves nothing yet; tagging the originals and moving verified copies to the trash bin
follow in a later release, each only after your confirmation.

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
