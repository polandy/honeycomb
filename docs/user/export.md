# Exporting a copy

An export is a new JPEG of a photo with its edit applied. Use it where honeycomb's edits are not
read: to share a photo, to print it, or to see the edited picture in Nextcloud Files and Photos. The
original, its sidecar and the edit stay as they are, and no file is ever replaced.

Open a photo in the loupe or in *Edit* and choose **Export** (`Shift+S`). On a phone it is in the ⋯
menu. From *Edit* your changes are saved first. A photo that has no *Edit* has no *Export*.
A photo in a [share without download](shared-folders.md#shares-without-download) cannot be exported.

## The choices

| Row | What it does |
|---|---|
| **Nextcloud folder** or **Download** | Saves the copy in your files, or on your device |
| **Folder** | Where the copy goes. The first time it is the photo's own folder, afterwards the one you last exported to. **Choose** shows your folders; tap one, take **Root folder** for none of them, or make one with **New folder**, then **Back** |
| **File name** | The name without `.jpg`. It ends in `-edited`, or in `-export` for a photo without an edit |
| **Size** | *Original*, or 2560 px or 1600 px on the long edge. A size larger than the photo is not offered |
| **Quality** | *Best*, *High* or *Small*; the line below shows how large the file gets |
| **Remove the location from the copy** | Leaves out where the photo was taken |

If the folder already holds a file of that name, the dialog says so and which name the copy gets,
for example `a-edited-2.jpg`.

A copy cannot have the name of a RAW file in its folder, for example `IMG_1` beside `IMG_1.NEF`.
honeycomb would show the two as one photo, and deleting the copy would delete the RAW too. The
dialog says so and *Export* waits for another name. If you keep RAW and JPEG files in separate
subfolders, the RAW files in the other subfolder count as well.

## While it uploads

The dialog shows the progress. **Stop** ends the upload, and no file is left in the folder. **Run in
background** closes the dialog and lets the upload go on; keep the page open until then. If it
fails, a message stays on the screen until you close it, and **Try again** in it sends the copy once
more. Once everything is sent, the server saves the copy and *Stop* no longer works. A message then
says where the copy is. **Undo** in it moves only the copy to the trash bin. A copy you changed in
the meantime stays. There is no *Undo* when your server has no trash bin or your admin protects the
originals.

A download has no *Undo*; delete the file on your device.

## Several photos at once

Select photos in the grid and choose **Export** in the selection's **More** menu. With one photo
selected you get the choices above. With more, the copies go into one Nextcloud folder with one size
and quality for all:

- The names are given for you: the photo's name with `-edited` or `-export`, and a number where two
  would be the same or a RAW file in the folder has the name.
- A photo smaller than the size you choose is exported as large as it is.
- Videos and photos you may not change are left out. The dialog says how many before you start.

The export runs in the background and you can go on culling; keep the page open until it is done. A
bar at the bottom shows how far it is. Tap it for the details and for **Stop**, which ends the export
after the current photo. Only one such export runs at a time.

At the end the bar says how many copies are in the folder. Its details list the copies and each photo
that failed, with the reason. When the folder is gone, your storage is full or the connection is
lost, the export ends early. **Try again** exports the photos that have no copy yet. **Undo** moves
the copies to the trash bin and names each one that stayed, for example because you changed it.

Copies in the folder you are looking at appear once you leave the selection, also after an export
of one selected photo.

## When it does not work

With one photo the dialog tells you, with several the details of the bar do. *Download* is a way out
only for one photo.

For one photo the dialog stays open with your choices, and nothing was exported unless it says otherwise.

| Message | What to do |
|---|---|
| The folder is gone, or you may not save files in this folder | Choose another folder. A shared folder needs the permission to create and to edit files |
| The copy would pair with a RAW of the same name | Choose another name |
| Your storage is full | Free some space, or choose *Download* |
| This copy is too large for your server | Choose a smaller size or quality. Your admin sets the limit with PHP's `upload_max_filesize` and `post_max_size` |
| The photo is in a share without download, or it is gone | Ask the person who shares the folder to allow the download. If the photo is gone, reload the folder |
| No connection | Try again once you are online |
| This browser cannot open the photo | Try another browser, or export the photo from another device |
| The photo's file is damaged | Open the original in another program. If it is broken there too, restore an older version in Nextcloud Files |
| The server did not answer. The copy may be in the folder already | Look into the folder before you try again |
