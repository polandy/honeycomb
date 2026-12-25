# Exporting a copy

An export is a new JPEG of one photo with its edit applied. Use it where honeycomb's edits are not
read: to share a photo, to print it, or to see the edited picture in Nextcloud Files and Photos. The
original, its sidecar and the edit stay as they are, and no file is ever replaced.

Open a photo in the loupe or in *Edit* and choose **Export** (`Shift+S`). On a phone it is in the ⋯
menu. From *Edit* your changes are saved first. A photo that has no *Edit* has no *Export*.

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

## While it uploads

The dialog shows the progress. **Stop** ends the upload, and no file is left in the folder. **Run in
background** closes the dialog and lets the upload go on; keep the page open until then. If it
fails, a message stays on the screen until you close it, and **Try again** in it sends the copy once
more. Once everything is sent, the server saves the copy and *Stop* no longer works. A message then
says where the copy is. **Undo** in it moves only the copy to the trash bin. A copy you changed in
the meantime stays. There is no *Undo* when your server has no trash bin or your admin protects the
originals.

A download has no *Undo*; delete the file on your device.

## When it does not work

The dialog stays open with your choices, and nothing was exported unless it says otherwise.

| Message | What to do |
|---|---|
| The folder is gone, or you may not save files in this folder | Choose another folder. A shared folder needs the permission to create and to edit files |
| Your storage is full | Free some space, or choose *Download* |
| This copy is too large for your server | Choose a smaller size or quality. Your admin sets the limit with PHP's `upload_max_filesize` and `post_max_size` |
| No connection | Try again once you are online |
| The server did not answer. The copy may be in the folder already | Look into the folder before you try again |
