# Keyboard shortcuts

honeycomb uses the Lightroom Classic Library keys wherever it has the same function, so if you
cull in Lightroom your hands already know them. The keys are the same on every screen: the grid,
the loupe, the series compare and the series viewer. On a Mac, `Ctrl` is `⌘`.

In the grid the keys act on the selection, or on the focused photo if nothing is selected. In the
loupe, the series compare and the series viewer they act on the photo you see (the outlined one
in the series compare). Press `Ctrl+/` at any time to see this list in the app.

Every control names itself and its key in a tooltip: rest the mouse on it, go to it with `Tab`, or
press and hold it on a touch screen. The tooltip stays for a moment after you lift your finger, and
holding does not run the control. The decision buttons (such as **Pick** and **Reject**), sliders and
other controls you hold or drag do their own work at once instead. The tooltip of a dimmed control says
why it cannot run now.

## Flag, rate and label

| Keys | What it does |
|---|---|
| `P` | **Pick** the photo. Press it again to unflag. |
| `X` | **Reject** the photo. Press it again to unflag. |
| `U` | **Unflag** the photo. |
| `Shift+X`, `Shift+U` | Reject or unflag, then go to the next photo. `Shift+P` keeps its own meaning (see *Series*). |
| `Caps Lock` | With it on, every flag, rating or colour label key also goes to the next photo, in *Browse* and *Cull* alike. |
| `` ` `` (backtick) | Toggle **Picked**. |
| `0`–`5` | Set the rating. `0` clears it. |
| `Shift+0`–`Shift+5` | Set the rating, then go to the next photo. |
| `[` and `]` | One star down, one star up. |
| `6` `7` `8` `9` | Colour label red, yellow, green, blue. Press again to remove it. |
| `R` | Toggle **Keep RAW** on a pair. |
| `T` | Open the tag entry for the photo or the selection: type to find a tag, `Tab` or the arrows to go through the matches, `Enter` to add, `Backspace` in the empty field to remove the last tag, `Esc` to close. |

The flag buttons run **Pick** (`P`), **Unflag** (`U`), **Reject** (`X`) from left to right on
every screen; each button's tooltip names its key.

## Move around and look

| Keys | What it does |
|---|---|
| `←` `→` `↑` `↓` | Grid and series compare: move the focus, `↑` `↓` by a row. Loupe and series viewer: switch to the previous or next photo. |
| `Home` and `End` | Go to the first or last photo. |
| `,` and `.` | Loupe: rotate the photo a quarter turn to the left or right (also `<` and `>`). It is stored in the photo's XMP sidecar, never in the image. |
| `Alt+←` and `Alt+→` | Grid: move the focus to the first photo of the previous or next series. |
| `Alt+↑` and `Alt+↓` | Open the previous or next folder in the folder tree's order, skipping folders without photos of their own. In the loupe the next folder opens at its first photo, the previous at its last. |
| `Alt+Shift+↓` | Mark the open folder done and open the next folder; at the end of the library only mark it done. Undo is in the toast. Not in Browse. |
| `Enter` | Open the focused photo in the loupe. In the series compare: view the active photo full screen. |
| `G` | Back to the grid. |
| `E` | Open the loupe. |
| `V` | Grid and loupe: switch between the *Browse* and the *Cull* view. |
| `N` | Open the series compare. In the loupe: compare the shown photo's series. |
| `S` | Loupe: open or close the copies and similar photos of the shown photo, the same as the chip beside the series chip. |
| `P`, `X`, `U`, `Shift+P`, `Ctrl+Z` | In the copies and similar photos group: pick, reject or unflag the focused similar photo, pick it and reject the other photos shown, and undo the group's last step. |
| `Space` and `Shift+Space` | Loupe, series viewer: show the next photo, and the previous one; in the grid, move the focus on and back. |
| `Z` | Loupe and series viewer: switch between fit and 100 %. |
| `Ctrl+=` and `Ctrl+-` | Zoom in and out. |
| `F` | Fullscreen. |
| `Tab` | Show or hide the header; in the loupe, the controls. |
| `I` | Loupe: show or hide the info panel. |
| `Shift+I` | Loupe and *Edit*: show the histogram over the photo, then its details, then neither. The *Photo info overlay* button and a two-finger tap on the photo do the same. |
| `Esc` | Close the loupe, dialog or selection mode. While the first-series hint shows in the loupe, `Esc` dismisses it first. |
| `B` | Show or hide the flag buttons in the loupe and the series viewer. The keys and swipes keep working. |
| `Shift+J` | Grid: show or hide the file names above the photos. |

## Edit

These keys work while a photo is open in *Edit*; the culling keys do nothing there.

| Keys | What it does |
|---|---|
| `Shift+E` | Loupe: open *Edit* on the shown photo. It is not offered for a photo you may not change, a video or a photo in Immich. |
| `Shift+C` | Loupe and *Edit*: choose the settings to copy. In the dialog `Space` checks a row, `Enter` copies and `Esc` closes without copying. |
| `Shift+V` | Loupe and *Edit*: paste the copied settings. In *Edit* they are saved with *Done*, in the loupe at once. |
| `Shift+S` | Loupe and *Edit*: **Export** a copy of the photo as a JPEG. In *Edit* your changes are saved first. In the dialog `Enter` in the name exports and `Esc` closes without exporting; in its folder tree the arrow keys move, `Enter` takes a folder and `Esc` goes back. See [exporting a copy](export.md). |
| `A` | **Auto**: set the Light and Colour sliders. |
| `←` and `→` | On a slider: change its value. Elsewhere: save, then edit the previous or next photo. |
| `Y` (hold) | **Before**: show the photo without the edit while the key is down. Holding the *Before* button or the photo does the same; the *Split view* button shows both halves with a divider to drag (`←` and `→`, with `Shift` in bigger steps). |
| Arrow keys on a crop handle | Move the handle by 1 % of the photo's long edge, with `Shift` by 5 %. |
| Arrow keys on an aspect chip | Pick the previous or next aspect of the crop. |
| `Z` | Switch between fit and 100 %. |
| `Ctrl+Z` and `Ctrl+Shift+Z` | Undo and redo a change of the open edit. Back in the loupe they undo and redo the saved edit. |
| `Enter`, `Esc` | **Done**: save the edit and go back to the loupe. `Enter` on a button presses that button; `Esc` closes an open tooltip, menu or dialog first. |

## Filter and select

| Keys | What it does |
|---|---|
| `/` | Search folders and photos. On *Folders* it opens *Browse* with the search field. In the field `↓` moves to the results and `↑` on the first result back; `Esc` stops a running search, a second `Esc` closes it and puts the grid back where it was. |
| `\` (backslash) | Show or hide the filter bar, over search results too, with and without the vi keys. |
| `Ctrl+L` | Switch the filters off, and on again. |
| `Ctrl+A` | Select all photos that match the filter. |
| `Ctrl+D` | Select none. |
| `Shift` + click | Select a range. |

## Compare two photos

In the two-photo compare ([culling](culling.md#compare-two-photos)) these keys apply; `?` lists
them in the app.

| Key | What it does |
|---|---|
| `V` | Cycle side by side, blink and wipe. |
| `Space` | Blink: show the other photo. |
| `Z` | Cycle Fit, 100 % and 200 %. |
| `+` `-` | Zoom in or out at the centre. |
| `←` `→` `↑` `↓` | Pan, with `Shift` further. On the wipe handle: move it. |
| `L` | Link or unlink zoom and pan. |
| `S` | Swap A and B. |
| `Tab` | Make the other photo active. |
| `P` `U` `X` | Pick, unflag or reject the active photo. |
| `W` | Winner mode on or off. |
| `N` | Winner mode: the next candidate without deciding. |
| `I` `H` `C` | Show or hide the info, the histogram and the clipping. |
| `Shift+F` | Focus peaking on or off. |
| `J` | Zoom both photos to the next face. |
| `Shift+J` | Zoom both photos to the eyes of the next face. |
| `Ctrl+Z` | Undo the last decision. |
| `?`, `Ctrl+/` | List the keys. |
| `Esc` | Back to side by side, then close. |

## Series

Photos of one camera taken within a few seconds of each other, or up to 30 seconds apart while
they look alike, form a series. A series ends a minute after its first photo; a later photo starts
the next one. The series compare (`N`) shows a series as a grid that fills the screen; where a
long series does not fit, it scrolls down. In the series compare and the series viewer the flag,
rating and label keys act on the active photo (in the compare the one with the primary frame) and
the arrow keys switch it, as in Lightroom's Survey view: in the compare `←` `→` go in reading
order and `↑` `↓` to the photo above or below. The bottom bar's *Pick this, reject the rest*
acts on the active photo.

In the loupe's filmstrip a primary frame surrounds the photos of a series, so you see where a burst
starts and ends before you page into it. Rejected photos stay outside the frame; a series with
fewer than two photos left that are not rejected loses it.

When the shown photo belongs to a series, the loupe's title row shows a chip after the position,
such as "⧉ Series 2/5" (on a phone "⧉ 2/5"): the photo is the second of five. A tap on the chip,
`N`, or the "⧉ 5" tab at the start of a frame in the filmstrip opens the series compare on that one
series, decided photos included, with the shown photo active. `Esc` or the close button returns to
the loupe on the active photo. *Pick this, reject the rest* returns to the loupe on the first photo
after the series, or stays on the picked one when the series is the last.
In the grid a bracket marks each series, and the badge on its first tile opens the compare the same
way; the grid then lands on the active photo. `Alt+←` and `Alt+→` jump to the previous or next
series.

The first time the loupe shows a photo of a series, the chip pulses twice and a hint under it
explains the chip, `N` and `Shift+P`. *Got it* or `Esc` dismisses it for good, on every device;
using the chip, `N`, the frame's tab or *Pick this, reject the rest* does too. Paging to a photo
outside any series only hides it until the next series photo.

While the loupe shows a photo of a series, its rating row ends with *Pick this, reject the rest*,
and `Shift+P` does the same: the shown photo is picked, the others of its series rejected, and the
loupe moves on to the first photo after the series. One *Undo* puts all of them back.

A plain *Pick* (`P`, the button or a swipe) never rejects the other photos of a series. When
another photo of the picked one's series is still unflagged, the toast "Picked IMG_0002" offers
*Reject the other 4* next to *Undo*: one tap does what *Pick this, reject the rest* does, and the
loupe moves on to the first photo after the series if it still shows a photo of that series. The
same works after a *Pick* in the series viewer. `Shift+P` does the same while the picked photo
still shows.

In the series compare a tap or click on a photo makes it the active one. To look at a photo
closely, press the *View full screen* button (⤢) in its top right corner, double-tap or
double-click it, or press `Enter` for the active photo: the series viewer shows it full screen,
where you zoom with `Z`, page through the series with `←` `→` and decide. *Back to the series* or
`Esc` returns to the compare with that photo active.

| Keys | What it does |
|---|---|
| `Shift+P` | **Pick this, reject the rest** of the series, as one undo step: in the series compare and viewer the active photo, in the loupe the shown one, in the grid the focused one. A photo outside a series stays as it is and a short hint shows. |
| `Enter` | Series compare: view the active photo full screen. |
| `Esc` | Series viewer: back to the series. Series compare: close it. |

## Undo, delete and more

| Keys | What it does |
|---|---|
| `Ctrl+Z` | Undo. |
| `Ctrl+Shift+Z` | Redo. |
| `Delete` | Show the delete summary for the selection, else the focused photo; in the loupe, for the photo shown. |
| `Ctrl+Backspace` | Review the rejected photos before deleting them; closes the loupe first. The ⋯ menu has it too, as *Review rejects*. |
| `M` | Move the selection, else the focused photo, to another folder; in the loupe, the photo shown. In that dialog, `1`–`9` choose a favourite or recent folder and `Enter` moves. |
| `C` | Copy the selection, else the focused photo, to any folder of your files; in the loupe, the photo shown. In that dialog, `1`–`9` choose a favourite or recent folder and `Enter` goes on. |
| `D` | Download the selection, else the focused photo; in the loupe, the photo shown. One photo arrives as itself, several as one ZIP. |
| `Ctrl+/` | Show the shortcut help. `?` does the same. |

Deleted photos go to the Nextcloud trash bin, where you can restore them until it empties itself.
A file the trash bin would not keep is deleted for good only after a warning. More in [Deleting photos](deleting.md).

## Vi keys

Turn on *Settings › Keyboard › Vi keys* to move around as in vi. They are off by default,
because `g` then starts `g g` instead of opening the grid; with them on, `Esc` leads back to
the grid. Like every [setting](settings.md), it follows you to every device.

| Keys | What it does |
|---|---|
| `h` and `l` | Previous and next photo; in the grid, move the focus left and right. |
| `j` and `k` | Grid and series compare: one row down and up. Elsewhere: next and previous photo. |
| `g g` | Go to the first photo. |
| `Shift+G` | Go to the last photo. |

The other vi keys keep their honeycomb meaning: `x` rejects, `u` unflags, `p` picks and the
digits set the rating. Undo is `Ctrl+Z`.

## Where honeycomb differs from Lightroom

- `` ` `` toggles **Picked**; Lightroom cycles through pick, reject and unflagged.
- `Space` shows the next photo in the loupe and `Shift+Space` the previous one; fit and 100 %
  stay on `Z`. Lightroom uses `Space` to leave the grid.
- `Tab` shows or hides the header, not Lightroom's side panels.
- `N` opens the series compare, from the loupe on the shown photo's series; in Lightroom it opens
  Survey.
- `Shift+P` picks the photo and rejects the rest of its series; in Lightroom it picks and goes to
  the next photo, which `Caps Lock` with `P` does here.
- `M`, `B` and `R` exist only in honeycomb; in Lightroom `R` is Crop, which honeycomb
  does not have.
- `T` opens the tag entry; Lightroom's `T` shows or hides the toolbar.
