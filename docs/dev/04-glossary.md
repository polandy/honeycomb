# 4. Glossary

Binding terms. Code, UI strings and docs use these words and no synonyms.

| Term | Meaning |
|---|---|
| **release text** | What `whatsnew.md` says about one release: up to five **points**, or `nothing visible` (APP-007). |
| **picture** | What the user sees and decides on: one pair or one single. In code: `Picture`. |
| **pair** | A RAW file and a rendered file with the same base name that belong together. |
| **single** | A picture with only one image file: *JPEG only* or *RAW only*. |
| **file kind chip** | The two-slot chip on a tile, in the loupe's title row and, as two squares, on a filmstrip thumbnail: `RAW` and `JPG` (or `HEIC`), a missing member struck out (GRID-001.4). |
| **member** | One image file of a picture (the RAW member or the rendered member). |
| **rendered file** | A camera-rendered image file (JPEG or HEIF; the extensions are a setting, Q15). Shown in the app. |
| **RAW file** | A camera RAW file, recognised by its extension (configurable list). |
| **embedded preview** | The JPEG a camera stores inside a RAW file; the loupe shows it, also at 100 %, for a RAW-only picture, and says so (LOUPE-001.28). |
| **sidecar** | An `.xmp` file that holds metadata for a member; deleted together with its picture. |
| **orphaned sidecar** | A sidecar with no photo or video in its own folder that it belongs to; the page *Orphaned sidecars* finds them and moves them to the trash bin after the user confirms (XMP-009). |
| **XMP cache** | The values honeycomb derived from one sidecar or one JPEG's embedded XMP, kept per user and ETag so a folder visit reads only changed files; rebuilt at any time (ADR 0032). |
| **waiting picture** | The one picture whose sidecar writes honeycomb holds until the user leaves it or 2 s pass idle; its grid tile and the loupe's title row show a ring, read as *Not saved yet* (ADR 0032). |
| **base name** | The file name up to the last `.`, compared case-insensitively. |
| **folder mode** | *Same folder* (pairs side by side) or *separate subfolders* (e.g. `RAW/`, `JPG/`). |
| **rating** | 0 to 5 stars. 0 means unrated. |
| **capture time** | When a picture was taken: the RAW member's EXIF capture time, else the rendered member's, else the file's modification time. |
| **colour label** | One of digiKam's nine colours, or none (Q5). |
| **flag** | *Picked*, *rejected* or *unflagged*; digiKam calls it a pick label (Q4). Kept per picture in the database, the same for every user (ADR 0040). |
| **rateable** | A picture whose every member's folder grants the user UPDATE and CREATE, so it can be flagged, rated, labelled, marked *Keep RAW* and tagged (ADR 0040). |
| **read only** | A picture that is not rateable: it is shown with a lock, and nothing of it can be changed (ADR 0040). |
| **save order** | The page's random session id and the number of each flag save it sends, so the server never lets a late save of a page overwrite a newer one of the same page (ADR 0116). |
| **take-over** | Recording, once, the flag and *Keep RAW* a picture's sidecars state when honeycomb first sees it; from then on the database holds them (ADR 0040). |
| **Write picks/rejects to XMP** | The ⋯ entry that writes the flag and *Keep RAW* of every rateable picture of the open folder set into its sidecars that differ (ADR 0040); with the setting on they are written with each step too (ADR 0056). |
| **Clear picks/rejects** | The ⋯ entry that sets every rateable picture of the open folder set to *unflagged* without *Keep RAW*, as one undo step; the sidecars stay as they are (ADR 0040). |
| **Keep RAW** | A marker on a pair, independent of rating, colour label and flag: its RAW member stays when *Remove RAWs* runs. |
| **Remove RAWs** | The bulk action that moves the RAW member and its own sidecar of every unmarked, not rejected pair in the view to the trash bin; the JPEG and the decisions stay. |
| **cull** | Going through a folder set and rating, labelling, flagging and deleting pictures. |
| **Browse** | The view of the cull page that shows a folder's photos without the feel of a cull: no flag filter by default, no auto-advance, a count line instead of the progress bar, rejected photos dimmed with a cross mark; also the navigation entry that opens it. German: *Ansehen*, never *Durchsuchen* (ADR 0092, BROWSE-002). |
| **Cull view** | The other view of the same page, with the cull's preset; *Browse* and *Cull* are switched by the view switch, never two pages (ADR 0092). |
| **view switch** | The two navigation entries *Browse* and *Cull*; with a folder set open either switches the view in place, keeping folder, focused photo and scroll position (BROWSE-002). Also `V` and the loupe's ⋯ entry. |
| **mode label** | The icon and word of the shown view, in *Cull* with the progress "d/n": at the start of the toolbar's first row and in the loupe's title row; in a row under 1060 px the icon alone, with a bubble. Status text, not a control (BROWSE-002). |
| **folder tree** | The tree of the library's folders beside the grid in both views, built from the folder summaries; a sidebar on desktop and tablet landscape, a drawer on tablet portrait, a bottom sheet on a phone (BROWSE-001). |
| **Browse position** | The one folder and photo per user that the navigation entry *Browse* reopens; not a resume position and not in *Recent* (BROWSE-004). |
| **end card** | The card after the last photo of a folder in the loupe and at the grid's foot that offers the next folder (BROWSE-003). |
| **search** | Finding folders and photos by name across the library or one subtree; the UI says *Search*, German *Suche*. Not a *filter*: a filter narrows the open grid, a search lists matches from many folders (SEARCH-001). |
| **search run** | One query walked page by page through the search endpoint until it is finished, stopped, partial or failed; a new query aborts the run in flight (SEARCH-002). |
| **search scope** | *Library* (every library root) or *This folder* (the selected folder with its subfolders); *Library* by default (SEARCH-001). |
| **results** | The view that replaces the grid during a search: *Folders (n)* as rows, then *Photos (n)* as tiles grouped by folder, only appended while the run is active (SEARCH-003). |
| **folder set** | The folders one cull covers: the ticked folders and, with *Include subfolders*, every folder below them but the *excluded* ones. Not a *selection*. |
| **library root** | A folder of the user's home storage below which *Folders* lists and counts folders; one or more, none inside another, chosen on the first run (ADR 0049). The UI calls them together the *Library*. |
| **folder summary** | The counts of one folder's own photos (photos, bytes, bursts, capture times, last activity) the server caches per folder by etag; picked, rejected and undecided are counted live (ADR 0049). |
| **burst** | A photo taken at most 3 s after its predecessor, by capture time; ranks folders, unlike a *series* it needs no visual hash (ADR 0049). |
| **complete** | A folder with no undecided photo; derived, unlike *done*. |
| **folder done** | The status a user gives a folder they have been through; shared per folder like the flags, with the user who marked it (cleared when that user is deleted), and needs UPDATE. New photos leave it done and show as *n new* (ADR 0049). Not *series done*. |
| **excluded folder** | A folder below a ticked one that *Include subfolders* leaves out, with everything inside it but ticked folders (ADR 0035). |
| **level** | The folder of *Folders* that the view shows with its subfolders as rows; built in the client from the folder summaries, never stored (ADR 0060). |
| **Include subfolders** | In *Folders*, the switch (on by default, saved per user) that makes a row's numbers and *Cull* cover its whole subtree (ADR 0060); in the folder picker, the choice of the *folder set*. |
| **Photos directly in ⟨folder⟩** | The row of a level that culls only the photos of that folder, not its subfolders (FOLDERS-009). |
| **Mark all done** / **Reopen all** | *Mark done* and *Reopen* for every rateable folder with photos in a subtree, in one call; the parent's *done* is derived from them, never stored (ADR 0060). |
| **resume position** | Where a user stands in a folder set (the current picture and how many are decided), stored on the server so a cull continues on another device. |
| **undecided** | A picture whose flag is unflagged and that is in neither a done series nor a done folder; picked and rejected pictures, the unflagged pictures of a done series (SERIES-005.14) and those of a done folder but its *n new* (FOLDERS-006.19, owner 2026-12-12) are *decided*. |
| **reject review** | The grid of all rejected pictures, where single ones can be rescued before the delete summary. |
| **rescue** | In a reject review: tap a rejected picture so it is unflagged again and stays out of the delete (DELETE-002, DELETE-005). |
| **Delete rejected…** | The action of the *Library* screen that moves the rejected photos of a folder, the shown level or the whole library to the trash bin after a reject review; its result offers **Restore** (DELETE-005, ADR 0091). |
| **Delete folder…** | The last entry of a folder's ⋯ menu on *Folders*, in red: it moves the whole folder with everything in it to the trash bin after a confirm that names what is in it, never for good; its toast offers **Restore** (DELETE-007, ADR 0118). |
| **job strip** | The small card (bottom right on a desktop, a full-width bar above the thumb zone on a phone) that shows a running delete and its end; it opens the **panel** (ADR 0093, ADR 0108, DELETE-005). |
| **panel** | The view a **job strip** opens (a bottom sheet on a phone): progress per folder, time left, *Stop*, *Hide*, and at the end *Try again*, *Restore* and *Close* (ADR 0093). |
| **Hide** | Hides the **job strip** while its run goes on; the run then shows only under *Background jobs* (DELETE-005.25). |
| **delete run** | The server-side run a started *Delete rejected…* becomes: it trashes the files fixed at the start until done, with every page closed, and any page of the user takes it up after a reload or on another device (DELETE-005.44, .46, ADR 0108). |
| **series** | Pictures taken within a short interval that look alike, compared side by side to pick the best. |
| **automatic series** | A series computed from capture time and visual hash (SERIES-001) out of the pictures that are neither in a stored series nor kept out. |
| **stored series** | A series the user has made, changed, merged or marked done; stored on the server and never changed automatically (ADR 0027). |
| **kept out** | A picture the user removed from a series: no automatic series takes it again; by hand it can still join one. |
| **series done** | The status of a stored series the user has finished: its unflagged pictures count as decided but stay unflagged. Its opposite is *open*. |
| **visual hash** | A 64-bit fingerprint of a picture's small preview; two pictures look alike when their visual hashes differ in few bits (ADR 0024). |
| **content hash** | The SHA-256 of a file's bytes, stored per file version for the photos whose size another photo shares; two files with the same content hash are exact copies (ADR 0097). |
| **duplicate group** | Copies of one photo in the user's library: *Exact copy* (the same bytes) or *Same image* (the same picture in another file), each copy a picture with its RAW and sidecars; computed on request, never stored (DUPLICATES-002). Not a *series*, which is a burst. |
| **keeper** | The copy of a duplicate group that stays; honeycomb suggests one by rules and names the rule, the user may choose another (DUPLICATES-002). |
| **similar photo** | A photo that looks alike (at most 10 of 64 hash bits) to the shown one in its own folder, its sibling folders or its parent folder; neither a *copy* nor a *series* member by time (ADR 0123). |
| **folder kind** | What a folder is for, as *Duplicates* sees it: *Trip*, *Other*, *Import*, *Export*, *Backup*, *Selection folder* or *Slideshow folder*; detected by the folder's name, overridable per folder and user; the kind ranks which copy is kept (DUPLICATES-008). |
| **folder pair** | Two folders that share at least one duplicate group, with their shared groups, copies, bytes, coverage and state; derived from the groups, never stored (DUPLICATES-008, ADR 0119). |
| **pair rule** | The rule of a folder pair: *Keep the copies in* one of its two folders, or *Decide per group*; the first keeper rule, previewed before it acts, stored per user (DUPLICATES-007, ADR 0121). Replaces the folder priority `duplicateFolders`. |
| **locked copy** | A duplicate copy in a selection or slideshow folder that *Selection folders* has not resolved; *Duplicates* shows it as *Locked: selection folder* and never removes it, the server refuses it with `400 locked` (DUPLICATES-006). |
| **copy that stays** | A duplicate copy that is a digiKam *version*, that the user may not delete or that the trash bin would not keep; *Duplicates* shows *Version, kept* or *Kept: …* with the reason and never offers it for removal (DUPLICATES-006, ADR 0136). Not the *keeper*. |
| **version** | A photo digiKam saved as an edit of another one, told by `digiKam:ImageHistory` in its XMP; *Duplicates* always keeps it (DUPLICATES-002, ADR 0137). |
| **cleanup run** | One confirmed duplicates cleanup: its groups in a job, and the files it moved, written to the server's run log under a run key so *Restore* works after a reload; listed under **Recent cleanups** for 30 days (DUPLICATES-006, ADR 0122). |
| **selection folder** | A folder into which the user once copied favourite photos of one trip (`selektion-trip-a-2010`); the page *Selection folders* tags their originals with `Selektion/<trip>` and moves verified copies to the trash bin (SELFOLDERS-001). Not a *selection*. |
| **slideshow folder** | A *selection folder* of the kind *slideshow*: one into which the user once copied photos for a slideshow (`Diashow Rom 2015`); found by its name holding `diashow` or `slideshow`, tagged `Diashow/<trip>`, otherwise resolved like any selection folder (SELFOLDERS-001, SELFOLDERS-003). |
| **copy class** | What the *Selection folders* page found for one photo of a selection folder: *Identical*, *Re-encoded* (equal pixels, other bytes), *Edited*, *DNG only* or *No original*; only the first two may go to the trash bin (SELFOLDERS-002). |
| **selection-only photo** | A photo of a selection folder with no original in the library (*No original*); it is tagged and never trashed (SELFOLDERS-006). |
| **quality value** | A measurement of a photo's preview, stored per file version: today its sharpness and focus tile (ADR 0046). Never a decision, never written to a sidecar. |
| **sharpest** | The mark on the photo of a series whose sharpness lies at least 5 % above every other member's; a mark only, never a pick or the active card. |
| **two-photo compare** | The series compare's mode for exactly two pictures, A and B, at one linked zoom; *Compare*, *Compare 2 photos* or *Compare with …* opens it (SERIES-010). |
| **blink** | The two-photo compare view that shows A or B in the same place, `Space` switching. |
| **wipe** | The two-photo compare view that shows A left and B right of a movable handle. |
| **focus peaking** | In the two-photo compare: the sharp edges of the visible part tinted, filtered from the full-size image (SERIES-010, ADR 0095). |
| **sharper hint** | In the two-photo compare: the note naming the photo that is sharper in the visible part (SERIES-010, ADR 0095). |
| **face jump** | In the two-photo compare: `J` zooms both photos to the next XMP face region, `Shift J` to its eyes (SERIES-010, ADR 0096). |
| **winner mode** | In the two-photo compare: a decision keeps one picture and slides the series' next candidate in for the other (SERIES-010). |
| **series reduction** | *Reduce series to the sharpest…*: one reviewed step that picks the sharpest photo of every open series that has one and rejects the rest; a series without a sharpest is left out (SERIES-008). |
| **quality hint** | A note that a picture may be shaken (shake risk, from EXIF) or clipped (clipping, from the preview); shown in the info panel, as a filter and as a small icon on the tile; never a suggestion to reject. |
| **grid** | The thumbnail view of a folder set. |
| **skeleton tile** | A tile drawn before its photo is there: its empty face pulses while the listing or the tile's thumbnail is on its way. |
| **loupe** | The full-screen view of one picture, with swipe, zoom and the decision buttons. |
| **chrome-free mode** | The loupe showing only the photo, every overlay and panel hidden; `Tab` or a double-tap toggles it. |
| **filmstrip** | The row of small thumbnails of the neighbouring pictures along the loupe's bottom edge. |
| **info panel** | The loupe's resizable side panel with the picture's file facts, its decision and the preload state. |
| **gesture guide** | The card on the first loupe opening that lists the swipes, tap zones, pinch, double-tap and keys. |
| **view state** | The loupe's per-user state that is not a setting: whether the info panel is open and whether the gesture guide was dismissed. Stored on the server (ADR 0019). |
| **tap zone** | The left or right 30 % of the whole photo area in the loupe and series viewer, margins beside, above and below the photo included; a tap there goes to the previous or next photo. The middle shows or hides the overlays (`plan.md`, *Tap zones*). |
| **name bar** | The strip above a grid tile that shows its picture's base name, when *Show file names* is on. |
| **edit** | The saved settings of a picture: Light, Colour, Effects, Detail, the crop and the angle, and for a RAW picture its white balance and profile, as `crs:` properties in its sidecars; the original stays unchanged (ADR 0124, ADR 0126, EDIT-001). *Edit* is also the action in the loupe that opens them (EDIT-004). |
| **Edited** (mark) | The mark on a picture that has an edit, on every thumbnail and as a chip in the loupe (EDIT-007). Not the copy class *Edited*. |
| **Edited elsewhere** | The chip on a picture whose sidecar holds settings honeycomb does not render (EDIT-004.19). |
| **Auto** | Sets the Light and Colour sliders from the picture, as one undo step (EDIT-003). |
| **Copy settings**, **Paste settings**, **Copy to next**, **Reset edit** | Take the checked settings of an edit; put them on other pictures; put them on the next picture; remove the edit (EDIT-006, EDIT-004.14). Not *copy* (MOVE-006). |
| **Before** | The unedited look of a picture in Edit, shown while held or in the split view; it keeps the crop (EDIT-004.15). For a RAW picture it is the unedited develop. |
| **input kind** | What a picture is edited from: its rendered file (*rendered*), or the sensor data of its RAW when the camera is supported (*raw*). It belongs to the picture, not to the device; a video has none and is never edited (EDIT-010, ADR 0126). |
| **RAW picture** | In the edit specs: a picture whose input kind is *raw*. Carries the chip *RAW* in Edit. |
| **develop** | Render a picture from its RAW's sensor data. It happens when Edit opens on a RAW picture, and for showing an edited one; an unedited RAW picture is never developed for viewing (EDIT-010). |
| **proxy** | The small linear picture a RAW is decoded to once per device; a cache in the browser, never a file of the user's (EDIT-010). |
| **Profile** | The base look a RAW picture is developed with: Standard, Neutral, Vivid (EDIT-011). Not another program's camera profile. |
| **As Shot** | The white balance the camera stored with the RAW; the neutral white balance of a RAW picture (EDIT-011). |
| **approximate preview** | A RAW picture's edit shown on its rendered file where the device has no proxy; it cannot show recovered highlights (EDIT-012.2). |
| **info overlay** | The histogram or the details shown over the photo, stepped by a two-finger tap or `Shift+I` (EDIT-009). Not the info panel and not the tile info. |
| **Export** | Writing a new JPEG with the edit applied, into a Nextcloud folder or as a download (EDIT-008). Not *copy*, not *download* alone. |
| **exported copy** | The file an export wrote; the original is never replaced. Not a *copy* of MOVE-006. |
| **tile info** | The bubble with a tile's full name, capture time, camera and rating, shown when the mouse rests on the tile. On touch the ⓘ button in the tile's name bar opens it. Not the tooltip. |
| **tooltip** | The bubble that names a control and its key, on hover, keyboard focus or long-press. One for the whole app; not the browser's `title`. |
| **filter** | A condition on rating, colour label, flag, pairing, *Keep RAW* or folder that narrows the grid and loupe. |
| **flag filter** | The toolbar chips *Picked*, *Unflagged* and *Rejected*, the same state as the *Flag* group of the filter bar. They combine; none pressed shows every picture; picked and unflagged are pressed by default. |
| **selection** | The set of pictures marked in selection mode for a bulk action. |
| **bulk action** | Rate, label, flag, move or delete applied to the whole selection at once. |
| **move** | Moving whole pictures (all members and sidecars) into a target folder, renamed by the name template. The files leave the source folder. |
| **copy** | Copying whole pictures, or only their JPEG or RAW files, into any folder of the user's Nextcloud, as a server job (MOVE-006). The files stay where they are. The UI calls the action *Copy…*. Not: *duplicate*, *export*. |
| **outside the library** | A folder that is neither a library root nor below one. A copy there is not shown in honeycomb; with no root set every folder is inside. |
| **target folder** | The Nextcloud folder pictures are moved into. |
| **favourite target** | A target folder the user starred; offered first in the move dialog. |
| **recent target** | One of the last 5 target folders, offered after the favourite targets. |
| **move summary** | The list of every picture's new name and its files' new paths, grouped by target subfolder, with conflicts, shown before a move. The UI calls it *New names*, never "renamings". Not: *renamings* → *New names*. |
| **conflict** | A new path that already exists in the target folder; resolved by suffix, skip or replace. |
| **name template** | The pattern that builds a moved picture's path, e.g. `{date:%Y}/{name}.{ext}` (`docs/dev/05-name-templates.md`). |
| **job code** | A short text naming the shoot, typed in the move dialog and rendered by `{job}` (MOVE-005). |
| **sequence** | A picture's position among the pictures of one move, from 1, in view order; rendered by `{seq}` and never stored (MOVE-001.18). |
| **delete summary** | The dialog that lists pictures, files, bytes freed and the trash-bin note before deleting. |
| **removable RAW** | The RAW of a pair of one RAW and a rendered file, neither rejected nor marked *Keep RAW* on any member; what *Remove RAWs* takes (ADR 0114). |
| **RAWs to decide** | The *Library* filter chip of the done folders that hold a removable RAW and whose RAWs were not kept; its rows offer **RAWs…** and the card **Remove RAWs…** (DELETE-006). |
| **Keep all RAWs** | The choice that keeps every RAW of a done folder, stored on its done mark, so it leaves *RAWs to decide* until it is marked done again (ADR 0114). |
| **remove RAWs summary** | The same dialog before *Remove RAWs*, which also says how many pictures were skipped and why. |
| **skipped photo** | A photo a delete by decision leaves alone because its sidecars changed, cannot be read or do not agree, or, from M8 PR 8, because its members changed or the server finds its flag changed; listed in the delete report (ADR 0032, ADR 0040). |
| **permanent delete warning** | The dialog *N files will be deleted permanently* that lists the files the trash bin would not keep, with *Cancel* focused and a destructive *Delete permanently* (ADR 0036). |
| **permanent replace warning** | The dialog *N files will be replaced permanently* that lists the files a move's *Replace* would delete for good, with *Cancel* focused and a destructive *Replace permanently* (ADR 0048). |
| **trash bin** | Nextcloud's trash bin (`files_trashbin`), where deleted files can be restored from. |
| **tag** | A path of names, `Places/Italy/Dolomites`, given to a picture; digiKam's tag. Not a *keyword* or *label* (a label is a colour label). |
| **tag list** | Every tag the user has, offered by the tag entry and the filter. |
| **tag entry** | The field `T` opens, with autocomplete, to add and remove tags. |
| **tag filter** | The filter bar's *Tags* group: a picture passes when it has every chosen tag or a tag beneath it. |
| **statistics** | The daily counters of what honeycomb did for a user (pictures decided, moved to the trash bin, sidecars created and updated, series done, active time), and the page that shows them; no file ids (ADR 0039). |
| **active time** | The seconds of a cull with an input at most 2 minutes earlier; a longer pause counts its first 2 minutes only. A *Browse* visit counts from its first decision. |
| **year in review** | The section of the statistics page with the year's totals, the calendar of active days, the busiest day and the longest streak; shown in December and January, with a one-time hint in the navigation from 1 December. |
| **period** | What the statistics page sums: a calendar week (from the locale's first day of the week), month or year, or all time since the first counted day; *Previous period*, *Next period* and *Today* step through them (STATS-001.52). |
| **active day** | A day of a period with at least one counted action; the hero divides the photos decided by them. |
| **keep rate** | The pictures that are not rejected among the decided of a period, in whole percent; none without a decided picture (STATS-001.97, owner 2026-12-12). Until that is built the page shows the picked among the picked and rejected (STATS-001.60). |
| **reject rate** | The rejected among the decided pictures of a period, in whole percent; the complement of the *keep rate* (STATS-001.98). |
| **space freed** | The bytes of a period moved to the trash bin, deleted for good and of the RAW files removed (STATS-001.61). |
| **pace** | The photos decided per minute of active time, to one decimal; none below one active minute (STATS-001.62). |
| **streak** | Consecutive days, up to today or yesterday, with at least one counted action. Not a *series*. |
| **Immich source** | The second source beside Nextcloud folders: one connection's upload library, reached only through the Immich API, never as files (ADR 0041). |
| **capabilities** | What the opened source allows beside deciding: series, similarity, tags, delete, move, RAW removal, *Keep RAW* and XMP. Nextcloud folders allow all of them, the Immich source none in Phase 1 (ADR 0041, IMMICH-002.17). |
| **connection** | One Immich account a user culls: Nextcloud user, label, Immich URL and key file, declared by the admin in the connections file; several per user (ADR 0041, ADR 0042). |
| **connections file** | The read-only JSON file the server configuration generates with every connection; its path is app config, and no key ever enters the database or the UI (ADR 0041, format and rules in ADR 0042). |
| **asset** | One picture or video in Immich, keyed by its asset id; a live photo is one asset, a stack shows but only the chosen asset goes (ADR 0041). |
| **album** | An Immich album of one connection, culled as a scope of it, not a third source; the source list shows *Library* (the whole upload library) first, then the albums (ADR 0077, IMMICH-005). |
| **Could not count** | The state of an album row whose numbers failed, with *Try again*; the stored Done status stays (IMMICH-005.39). |
| **Shared** (album) | The pill of an album shared with or by the connection's account; it is listed and culled like any other (IMMICH-005.29). |
| **Empty**, **Could not count** | An album row's line for an album without assets, and for one whose summary failed (IMMICH-005.10, .39). |
| **Screenshots**, **Messenger images** | Two kinds of the Immich source's *Kind* filter, told by honeycomb's classification from the file name and the missing camera data, never by Immich (IMMICH-006). |
| **Not available yet** | What the two classified kinds say until a connection's first classification has finished; not the same as counted 0 (IMMICH-006.8). |
| **Back to the source list** | The button that leaves an album Immich no longer holds for its connection's *Library* (IMMICH-005.42). |
| **picture id** | What identifies a picture in the browser, `PictureId`: the Nextcloud file id as a number, the Immich asset id as a string (ADR 0041). |
| **decision table** | The table that holds an Immich asset's whole decision, rating, colour label, flag and *Keep RAW*, per (connection, asset id); a `UserRowStore`, never a `FileRowStore` (ADR 0041, columns and endpoints in ADR 0043). |
| **stub Immich** | The e2e stand-in for Immich, built from the pinned OpenAPI schema and run inside the e2e Nextcloud container; a real Immich is the owner's hand test only (ADR 0041). |
| **Write to Immich** | The explicit step (Phase 2) that sends picks, rejects and ratings of Immich assets to Immich after the `updatedAt` conflict check; a reject becomes the Immich trash bin by default (ADR 0041). |
| **move to Nextcloud** | Copying whole Immich pictures (all members of a pair, the motion part of a live photo, a new sidecar) into a Nextcloud target folder, renamed by the name template, each copy verified by size and SHA-1; then, after a separate confirmation, removing the verified ones into Immich's trash (phase 2). The UI never says "delete" for the removal (IMMICH-008, ADR 0102). |

## Words and conventions in the UI

The owner asked for one vocabulary and one look for every decision, wherever it is made (grid,
loupe, series compare, series viewer). The controls come from the shared components in
[`plan.md`](plan.md#shared-ui-components).

| Action | Resulting state | Icon | Colour | Key |
|---|---|---|---|---|
| **Pick** | *Picked* | `flagPick`, a filled flag | green | `P` |
| **Reject** | *Rejected* | `flagX`, a flag with an x | red | `X` |
| **Unflag** | *Unflagged* | `flag`, an empty flag outline | neutral | `U` |
| **Next** | the next photo of the view; nothing is written | a chevron | neutral | `Space`, `→` (KEYS-001.20) |
| **Reject the rest** | the rest of the shown photo's series *Rejected*, the shown one left as it is | `flagX` | secondary | none; in the loupe's series slot |
| **Pick this, reject the rest** | one *Picked*, the rest of the series *Rejected* | `flagPick` | primary | `Shift+P` in the series compare and viewer |
| **Rating** 0–5 ★ (0 clears it) | *n stars* | ★ | primary | `0`–`5` |
| **Label** (colour label) | the colour's name | a colour dot | the label's colour | `6`–`9` |
| **Keep RAW** (toggle) | *Keep RAW* | the text "Keep RAW" | primary when pressed | `R` |

- **Primary** is Nextcloud's primary colour (`--color-primary-element`), blue by default; the
  mockup draws it in honey.
- **Order.** The flag buttons are always *Pick*, *Unflag*, *Reject*. An action bar shows rating,
  colour label and flags; where flags are the main action (loupe, series viewer) they get a row
  of large buttons of their own, or in landscape *Pick* at the left edge, *Reject* at the right
  edge and *Unflag* at the bottom centre above the filmstrip. *Show flag buttons* (setting) and
  *Flag buttons* (toggle, `B`) hide them there.
- **Reject first** (owner 2026-12-12, LOUPE-002.21–.33; the bar is built, the edges not yet). In
  the loupe of the *Cull* view the controls are *Undo*, *Reject*, *Next* in this order, with
  *Pick* as a toggle in the rating row and no *Unflag* button; the order above stays for the grid,
  the series views and the setting *Pick, Unflag, Reject*. A photo the user goes past stays
  *unflagged*: the UI says "n of m photos stay" for the not rejected ones and never calls them
  *kept*.
- **Toggle.** Pressing the flag a picture already has, by button or key, unflags it.
- **Photo.** The UI and the user docs say *photo* for a picture; code and specs say *picture*.
- **Retry, Close, primary frame.** The UI says *Try again* for every retry, *Close* on a
  display-only dialog (*Done* only leaves a mode or the filter sheet), and *primary* for the
  emphasised frame; `scripts/words.sh` checks.
- **Quality.** The UI says *Sharpest*, *Shake risk* and *Clipping*, and the filter group *Hints*;
  code and specs say *quality value*, *sharpest* and *quality hint*.
- **Similarity.** The UI says *similarity* for the progress of the visual hashes, and *Comparing
  photos* and *Photos compared* in the strip over the grid; code and specs say *visual hash*.
- **Avoid** *keep*, *discard*, *accept*, *unreject* and *clear flag*: they are *Pick*, *Reject*
  and *Unflag*. *Keep RAW* is the one exception: it names the RAW marker, never a flag.
  Not: *discard*, *accept*, *unreject*, *clear flag* → *Pick, Reject or Unflag*
- **Toasts.** One undoable change, one toast: the change in the past tense, the photo's name or
  "n photos", then *Undo* — "Rejected IMG_0001 · Undo", "Picked IMG_0001 · rejected 2 · Undo",
  "Rated 3 photos ★★★ · Undo". Undo and redo answer "Undid: …" and "Redid: …". A flag set in the
  reject-first loupe shows the same words without *Undo* in the status line, not in a toast
  (LOUPE-002.26).
- **Browse and search.** The UI says *Browse* and *Cull* for the two views, *Search* for the
  field, *Library* and *This folder* for its scope, *Results* for the found folders and photos,
  *Show in folder* and *Search the rest*; not *Viewer*, *Library view*, *Open folders…* or *Find*.
  Not: *Library view*, *Durchsuchen* → *Browse*
  German docs say *Ansehen* and *Suche* (ADR 0092).
- **Folders.** The UI says *Folders* for the start screen that lists the folders to cull,
  *Library* for the library roots together and their progress, *Suggested* for the default
  filter and sort, *New photos* for done folders with undecided photos, and *Mark done* and
  *Reopen* for setting and clearing the done status, *Mark all done* and *Reopen all* for a
  subtree, *Include subfolders* for its switch and *Photos directly in ⟨folder⟩*; not *Clean up*,
  *Finish* or *Archive*. Code and specs say *library root*, *folder summary* and *folder done*.
- **Series edits.** *New series from n photos*, *Add n photos to series*, *Merge n series*,
  *Merge with the next series*, *Remove from this series*, *Dissolve this series* and *Series
  done* (SERIES-005); not *group*, *split* or *ungroup*.
  Not: *ungroup* → *Remove from this series* or *Dissolve this series*
- **Not: lists.** An entry may end with a line `Not: *word*, *word* → *Term*`; a table row ends
  its cell with `Not: *word* → *Term*.`. `scripts/words.sh` fails on each *word* (whole word, any
  case) in a UI string of `src/` and in the prose of `docs/user/`, naming the file:line and the
  *Term* to use. List only words that are never right elsewhere: not *group*, *keep* or *viewer*.
  Code identifiers, code spans and `docs/dev/` are not checked.
- **Dialogs.** The footer reads *Back*, then *Cancel* (or *Close* when the dialog only shows
  something), then the confirming action on the right: primary, or red for deleting. Its label
  says what happens, e.g. "Move 12 files to trash".
- **Touch.** Every control is at least 44 × 44 px on a touch screen, 34 px with a mouse or
  trackpad ([Control sizes](plan.md#control-sizes)), and works without hover; icons carry their word
  as `aria-label` and as a tooltip with the key, e.g. "Pick `P`" (see
  [`plan.md`](plan.md#tooltip)).
