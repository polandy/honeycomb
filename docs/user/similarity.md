# Similarity

honeycomb groups photos taken one after another into **series** when they look alike: a few shots
of one scene that you compare in the cull to choose among. Copies of the same shot are a different
thing, found by [Duplicates](duplicates.md). To tell, it
needs the similarity of every photo, which the grid computes while you cull. For a large folder you
can compute it ahead of the cull, once, so series show at once on every device.

## Compute the similarity of folders

1. Open **Similarity** in the navigation. It opens inside honeycomb, in place of the cull.
2. Tick one folder or several in the tree. Their subfolders are always included. The ticked
   folders show on the *Chosen folders* card; **×** lets one go and **Clear all** lets every one
   go. A folder inside another chosen one says *covered by* that folder: it is done with it. The
   choice is remembered for your next visit.
3. Press **Start**. The folders are done one after the other. A row per folder says whether it is
   waiting, in work, done or stopped, and how many of its photos are done. Above, the view shows
   how many photos it found, how many are done, how many failed and how many are left. *Found*
   ends in `+` while it is still looking for more.

While a run goes the choice stays as it is. **Back to the cull** or **Keep culling** closes the
view and the run goes on: *Background jobs* at the foot of the navigation shows where it stands,
with **Pause**, **Resume**, **Stop** and **Open**, and on a phone a dot on the menu button says a
job is running. While the run computes the similarity, the grid computes none itself and says so;
it picks up again once the run moves on to the sharpness.

This run computes the similarity in your browser, so it only advances while a honeycomb tab is
open. Opening *Statistics*, or closing the tab, stops it. On your next visit the view offers
**Resume run** with the same folders. The server also computes it on its own, see below.

Only your own photos count: shared folders, group folders and external storage are skipped. Photos
whose similarity is already known are skipped too, so a second run is quick.

Once the folder summaries have scanned a library root, the server also computes the similarity of
its photos in the background, a few hundred at a time, with or without a tab. Photos it has done
already count as known here, so a run over a library root is quick.

Once the similarity is done, the view measures how sharp each photo of a series is, over every
chosen folder, so the series compare marks the sharpest at once. *Sharpness* shows how many photos
it has to measure, how many are done, how many failed and how many are left. Photos outside a
series and photos already measured are skipped.

## On the server

The server computes the similarity of your library folders every hour in the background, with no
tab open, so even a large library gets there; it only reads small previews and never changes a
photo file. The card *On the server* at the foot of the Similarity view shows a row per folder:

- *Waiting*: queued, the server starts it with its next background run.
- *Hashing… 1,200 done, 1,500 found so far*, then *Hashing 1,300 of 1,500 photos…* once it found
  every photo that needs it. The server works in steps of about a minute, so the row moves in steps.
- *Hashed 1,500 photos*, with how many cannot be compared, *Nothing new since the last run* when
  only failures remain, *None of the 65 photos can be compared* when every photo fails, or *Up to
  date* when nothing was missing. Where photos failed, the row also says how many
  of the found photos are compared, and a list names each failed photo.
  A photo that failed because it has no preview is not loaded again until the file changes; it still
  counts as failed in each later run. Once a run is done, *Series show in the cull* opens the cull.
- *Failed* with the reason: the folder no longer exists, cannot be read, or the run broke off (the
  next run goes on from there).

**Run on the server** queues the chosen folders at once instead of waiting for the hour. The card
asks for news every 10 seconds while a run waits or goes. Photos the server has done are skipped
by the browser run, and the other way round. The sharpness of the series is still measured in the
browser.

## Pause, resume and failures

- **Pause** stops handing out photos; the run finishes the ones in work and saves them first.
  **Resume** goes on. It pauses the sharpness the same way.
- **Stop** ends the run the same way. What is saved stays, and **Start** goes on where it stopped.
- While a run goes the view shows about how long it still takes.
- If saving or loading fails, the run pauses and says so. **Resume** tries again.
- A photo that cannot be compared, for example because it has no preview, is listed under
  *Photos that could not be compared* and is not tried again in this run.
- The old address `/apps/honeycomb/similarity` opens the view inside honeycomb.

## Correct a series

In the grid, press **Select**, select photos and open **Series…** in the action bar. Its heading
says how many of the selected photos are in a series. Then choose:

- **New series from n photos** makes one series of the selection, taking the photos out of their
  series.
- **Add n photos to series ⧉ k** adds the selected photos outside the series to the one series the
  selection touches.
- **Merge k series · m photos**, offered when the selection touches two series or more, makes one
  series of their whole series and the other selected photos.
- **Remove n photos from their series** takes the photos out; they are never grouped
  automatically again.

An entry that does not fit the selection is greyed out and says why. Every change shows a message
with **Undo**, and a series you changed stays as you made it.

In the series compare, the **⋯** menu above the photos offers **Merge with the next series** and
**Merge with the previous series**, for a burst that was cut in two. Each says how many photos the
other series has and when it starts; the compare then shows the merged series.
