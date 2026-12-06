# TAGS-005 – Quick tags on Alt+1 to Alt+9

- Status: draft
- Area: tags
- Origin: owner decision 2026-12-06; `docs/dev/mockup/quick-tags/index.html`
- Depends on: TAGS-002, TAGS-003, TAGS-004, KEYS-001, SETTINGS-001, GRID-003, LOUPE-001, SERIES-002

## Purpose

Tags a photo or a selection with a favourite tag in one key press, and filters by it in one click,
without opening the tag entry.

## Behaviour

**Slots.** The user assigns up to nine *quick tags*, one tag (a full path such as `kalender-2027`
or `Projects/kalender-2027`) to each of the slots `Alt+1` … `Alt+9`. A tag sits in one slot only;
assigning it to another slot moves it. An empty slot does nothing.

**Settings.** *Settings › Tags* lists the nine slots. *Assign…* opens the tag entry's autocomplete
(TAGS-003) for the slot: the known tags and, for a path not known, *Create tag "…"*. A new tag is
allowed because a quick tag is often new; it exists once a press writes it. A slot's × empties it.

**Storage.** One field of the settings object (ADR 0014): `quickTags`, a list of nine entries, each
a tag path or `null`. It changes rarely and by hand, so it needs no list key of its own (ADR 0051).
The client reads a value that is not a list of nine as nine empty slots, and an entry that is not a
valid tag (TAGS-003 *Assigning*) as an empty slot. No new ADR, table or XMP field.

**Press.** `Alt+<digit>` toggles the slot's tag on the targets of the tag entry (`T`): the loupe's
photo, the series viewer's photo, the focused grid photo or the selection in selection mode. A
target without the tag gets it; when every target has it, it is taken off. With mixed state the
press adds it to those that lack it, and the next press removes it from all. The write is the
existing tag change of TAGS-002 (`TagsList`, `hierarchicalSubject`, `dc:subject`, digiKam
compatible); no key creates other fields. A tag matches ignoring case, as in TAGS-003.

**Keys.** The key is recognised by `event.code` (`Digit1` … `Digit9`, also `Numpad1` … when `Alt`
is held), never by `event.key`: on macOS `Option+digit` types a character (`¡`, `™`), so `key`
differs by layout. A press with `Ctrl`, `Meta` or `Shift` held too is not a quick tag. The press
calls `preventDefault`, so a browser that binds `Alt+digit` to a tab does not switch; where the
browser or the OS reserves the combination first (Firefox on Linux and Windows tab switching, some
window managers) the app never sees it and the settings page says "Your browser or system may keep
Alt+digit; the slot then does nothing." Plain digits stay rating and labels (KEYS-001). The key does
nothing while a dialog or the tag entry is open, and in text fields.

**Undo and toast.** Each press that alters pictures is one undo step over those pictures and one
toast with *Undo*, worded as TAGS-003: "Tagged DSC_4103 Dolomites", "Tagged 7 photos kalender-2027",
"Removed kalender-2027 from 7 photos". A press that alters no picture says nothing.

**A failed write.** The toast names only the pictures whose sidecar write succeeded. Pictures that
failed keep their tags as before the press, and the failure is reported as for a decision (TAGS-002.13):
"Tagged 5 of 7 photos. 2 could not be written." with the details. When every write fails there is no
success toast and no undo step. Undo and redo that fail partly report the same way.

**A slot whose tag is gone.** Tags have no registry: a tag exists while a photo or the tag list has
it. When none has the tag, the slot keeps its path and the settings row says *not used yet*; its
press creates the tag again (adds it) and its filter chip finds nothing. The slot is never emptied
or rewritten by the app. When the stored path is invalid the slot reads as empty (see Storage).

**Filter chips.** In the filter bar's *Tags* group (TAGS-004) the assigned quick tags come first as
one-click chips, each with its slot digit. A click on a chip adds the tag to the filter, or takes
it out when it is in; a chip is pressed when its tag is chosen. A chosen tag that is a quick tag is
drawn once, as the chip. Matching, the count badge and *Clear filters* are as in TAGS-004. With no
quick tag the group is as before.

**Shortcut sheet.** One row, `Alt + 1 – 9`, "Quick tag: add the slot's tag, or take it off".

## Acceptance criteria

### TAGS-005.1 – A press adds the tag

- **Given** slot 3 holds `Projects/kalender-2027` and a photo in the loupe, the series viewer, the
  focused grid photo, or a selection of 7 photos, without the tag
- **When** the user presses `Alt+3`
- **Then** the target(s) have the tag, written through the sidecars (TAGS-002), and one toast says
  "Tagged DSC_4103 Projects/kalender-2027" or "Tagged 7 photos Projects/kalender-2027"

### TAGS-005.2 – A second press removes it

- **Given** every target has the tag
- **When** the user presses `Alt+3`
- **Then** it is taken off every target and the toast says "Removed … from …"

### TAGS-005.3 – Mixed state adds first

- **Given** a selection of 7 of which 2 have the tag
- **When** the user presses `Alt+3`, and again
- **Then** the first press adds it to the 5 that lack it ("Tagged 5 photos …"), the second removes
  it from all 7

### TAGS-005.4 – One undo step

- **Given** a press that altered pictures
- **When** the user presses undo, then redo
- **Then** exactly those pictures lose, then get the tag back, in one step each

### TAGS-005.5 – Keys by `event.code`

- **Given** key events with `code` `Digit3` and `key` `™` (macOS Option), `Numpad3`, and `Digit3`
  with `Ctrl`, `Meta` or `Shift` held or with the tag entry open
- **When** they arrive
- **Then** the first two toggle slot 3, `preventDefault` is called, and the others do nothing

### TAGS-005.6 – Empty slot

- **Given** slot 7 is empty
- **When** the user presses `Alt+7`
- **Then** nothing changes and no toast shows

### TAGS-005.7 – A failed write tells the truth

- **Given** a selection of 7 of which 2 sidecars answer `notPermitted`
- **When** the user presses `Alt+3`
- **Then** the toast says "Tagged 5 of 7 photos. 2 could not be written." with the report of
  TAGS-002.13, the 2 keep their tags, and undo changes only the 5; when all 7 fail no success toast
  and no undo step exist

### TAGS-005.8 – The slot of a vanished tag

- **Given** slot 3 holds a tag no photo and no tag list has
- **When** the settings show, and the user presses `Alt+3`
- **Then** the row says *not used yet* and the slot is unchanged; the press adds the tag

### TAGS-005.9 – Assigning in the settings

- **Given** *Settings › Tags*
- **When** the user chooses *Assign…* for slot 4, picks a known tag, types a new path and picks
  *Create tag*, assigns a tag already in slot 1, or uses ×
- **Then** slot 4 holds the tag, then the new path, the tag moves from slot 1 to its new slot, and
  × empties the slot; a path with an empty name or a `|` is refused with the reason of TAGS-003

### TAGS-005.10 – Stored in the settings object

- **Given** a stored `quickTags` that is a list of nine valid paths and `null`s, one that is not a
  list, and one with an invalid entry
- **When** the settings are read and a slot is changed
- **Then** the first fills its slots, the second reads as nine empty slots, the third empties the
  invalid slot only; the change saves the object (SETTINGS-001.11) and no other key

### TAGS-005.11 – Quick-tag chips in the filter

- **Given** slots 1 and 3 assigned and the filter bar open
- **When** the user clicks the chip of slot 3, then clicks it again
- **Then** the tag is chosen and the grid narrows as in TAGS-004.1 and .2, then the tag leaves the
  filter; the chip shows its digit, is pressed while chosen, and a chosen quick tag is drawn once

### TAGS-005.12 – Shortcut sheet row

- **Given** the shortcut sheet
- **When** it opens
- **Then** it lists `Alt + 1 – 9` with "Quick tag: add the slot's tag, or take it off"

## Follow-ups for the implementation task

- `docs/dev/specs/keys/KEYS-001-key-map.md`: add `Alt+1`–`Alt+9` to the key table and criterion for
  the sheet row.
- `docs/dev/specs/settings/SETTINGS-001-settings.md`: the `quickTags` field and its defaults.
- `docs/user/keyboard-shortcuts.md`: the quick-tag keys and the macOS and browser notes.
- `docs/user/tags.md`: set up quick tags, press behaviour, filter chips.
- Set this spec to `accepted` once the owner signs off the mockup.

## Out of scope

More than nine slots, slot sets per folder, a rename of a tag, quick tags on the phone layout's
action bar.

## History

| Date | Change |
|---|---|
| 2026-12-06 | Drafted with the mockup (owner decisions of 2026-12-06) |
