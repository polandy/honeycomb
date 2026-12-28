# Design concept

The single binding source for UI work in honeycomb ([ADR 0100](adr/0100-one-binding-design-concept.md)).
It consolidates what the mockups, the plan, the UX reviews, the glossary and the code already
agree on, and decides the points where they disagree. Its [mockup](design-concept/index.html)
shows every token, every shared component in all its states and three key screens; open it in a
browser, no build.

How to use it:

- **Building UI:** read the sections your change touches, then run the checklist in §9.
- **Reviewing UI:** apply §9; `/pr-review` does so.
- **Where an older document disagrees, this one wins**, and the older one is corrected (§10.2).
  Three documents stay binding for their own detail and are only summarised here:
  [`ux/feedback-concept.md`](ux/feedback-concept.md) (actions that take time, ADR 0086),
  [`ux/disclosure-and-time-jump.md`](ux/disclosure-and-time-jump.md) (disclosure, filter sheet)
  and [`04-glossary.md`](04-glossary.md) (words). Feature mockups in `mockup/` stay the spec of
  their feature's flow (ADR 0003); their look follows this concept.
- **A deviation needs an ADR**, or it changes this concept and its mockup in the same pull
  request.
- Today's code does not meet every rule yet. §10.1 lists each gap as a follow-up; new and
  changed code meets the rule.

## 1. Principles

honeycomb is a tool for one job: going through many photos fast and deciding. Six principles
decide every question the rules below leave open.

| # | Principle | Do | Don't |
|---|---|---|---|
| 1 | **The photo is the content.** Chrome is quiet, neutral and gets out of the way. | Neutral greys; the dark stage behind a single photo; marks on one dark shade. | Tint surfaces, decorate tiles, or put a control over the middle of a photo. |
| 2 | **A decision is one press, and reversible.** | Flag, rate and label at once and offer *Undo*. | Ask "Are you sure?" for something *Undo* can take back. |
| 3 | **Files are sacred.** Whatever leaves a folder is confirmed with exact counts and goes to the trash bin. | Name the count and the files on the confirm button: "Move 12 files to trash". | Delete, replace or move files behind a vague "OK", or in the background for good. |
| 4 | **A guest in Nextcloud.** honeycomb looks and behaves like the host it lives in. | Nextcloud variables and `@nextcloud/vue` components; the primary colour only as accent. | Bring an own palette, own fonts, own form controls or the brand's honey into the UI. |
| 5 | **Touch and keyboard are equals.** Every action has a visible control big enough for a thumb and a key for the desk. | Size from the pointer type; show the key in the tooltip. | Hide an action behind hover, a gesture or a key alone. |
| 6 | **Never silent, never jumping.** Every press answers in the first frame, every wait says what it does, and nothing moves under the finger. | Reserve room for what appears later; disable rather than hide. | Shift the layout after an action, or let a press end without a visible result. |

## 2. Layout

### 2.1 Shell

- One `AppLayout` for every page: Nextcloud's header, the app navigation on the left, the content.
  A page of its own (Statistics, Similarity, Orphaned sidecars) uses `PageLayout` with a
  `PageTitleRow`; its content is at most `--honeycomb-page-width` (1040 px) wide and centred.
- The shell is `100dvh`; only the content scrolls (the grid, the list), never the page.
- A toolbar is one row of `--honeycomb-toolbar-height` (44 px). In the grid it hides on scroll
  and comes back on focus; while hidden it is inert, so no action exists twice.
- Order inside a screen, top to bottom: where am I (title, breadcrumb) → scope and filters →
  content → actions on the selection. On a phone the actions sit in the lower half, in reach of
  the thumb.
- Safe areas: `viewport-fit=cover` with `env(safe-area-inset-*)` padding; no control under the
  camera, the status bar or the home indicator.
- The single photo (loupe, series viewer, compare) is a full-screen **stage** above the shell
  (§3.2), not a page inside it.

### 2.2 Breakpoints

Four widths, and no other number in a `@media` rule or a `matchMedia` call. Each is written
`max-width: N-1` or `min-width: N`, and JavaScript reads them from one module.

| Name | Width | What changes |
|---|---|---|
| `phone` | below 520 px (or the shorter side below 520 px for the stage) | Dialogs and panels become bottom sheets; chips show icons only; one scope button; progress takes a full row. |
| `narrow` | below 900 px | Filters live in the `FilterSheet`; secondary toolbar actions fold into *More*; the folder tree is a drawer. |
| `mobile` | below 1024 px | Nextcloud's own `useIsMobile()`: the navigation overlays the content; toolbar buttons show icons without labels. |
| `wide` | from 1280 px | The navigation starts open; the toolbar shows every label; lists show their extra columns. |

- A **component** that depends on its own width, not the window's, uses a container query on a
  named container. Its thresholds are its own and are stated once, in the component.
- `(pointer: coarse)` decides sizes (§3.4), `(orientation: landscape)` decides the loupe's
  layout. Neither stands in for a width.
- Height: only the stage and the pickers may react to height (rows shrink below 640 px).

### 2.3 Reference devices

Every screen fits, without clipping or horizontal scroll, in portrait and landscape on the
reference devices of [`plan.md`](plan.md#reference-devices): Pixel 9 Pro (427 × 952), iPad mini
(744 × 1133), iPad Pro 11″ (834 × 1210), laptop (1280 × 800) and desktop (1440 × 900).
Screenshots for a UI pull request use these sizes, not ad-hoc ones (`02-workflow.md` §2.7).

### 2.4 Grids and density

- Spacing comes from the 4 px baseline (§3.3). Page padding is 16 px, 12 px on a `phone`.
- The photo grid is a fluid grid of square tiles with a 4 px gap; the tile size is the user's
  choice (*More* › tile size), never a breakpoint's.
- Lists (folders, albums, jobs) are single-column cards; from `wide` on they may add columns
  inside the row, never a second column of rows.
- Text lines stay below about 75 characters: prose blocks are at most 640 px wide.

## 3. Tokens

A value in CSS is a token, never a literal. Colour, spacing, type, radius and shadow come from
Nextcloud's variables, so light, dark, high-contrast and custom themes work without a rule of
ours. honeycomb adds a token only where the host has none; each is named `--honeycomb-*`,
defined once and listed here.

### 3.1 Colour from the host

| Role | Variable |
|---|---|
| Page and card surface | `--color-main-background` |
| Hover, quiet fill, skeleton | `--color-background-hover`, `--color-background-dark` |
| Track of a bar, neutral badge | `--color-background-darker` |
| Text | `--color-main-text` |
| Secondary text, hints, counts | `--color-text-maxcontrast` |
| Separator | `--color-border` |
| Border of a control | `--color-border-maxcontrast` |
| Accent: primary action, pressed state, selection, progress, focus | `--color-primary-element`, text on it `--color-primary-element-text` |
| Tonal action, selected row | `--color-primary-element-light`, text on it `--color-primary-element-light-text` |
| Error, warning, success as **text or icon** | `--color-error-text`, `--color-warning-text`, `--color-success-text` |
| Error, warning, success as **fill or bar** | `--color-element-error`, `--color-element-warning`, `--color-element-success` |
| Shadow | `--color-box-shadow` |

- The accent is Nextcloud's primary colour. It marks a state (pressed, selected, current) and the
  one primary action of a surface, never an amount and never decoration. The brand's honey
  appears only in the app icon and logo; the older mockups draw the primary colour in honey.
- `--color-success` and `--color-error` are pale tints since Nextcloud 35: they are backgrounds
  of a note, never a text colour, a bar or an icon colour. `--color-text-error` is the
  deprecated name of `--color-error-text` and is not used.
- No `prefers-color-scheme` and no `[data-theme]` rule in the app: the variables carry the theme.
- Meaning never rests on colour alone: a flag has an icon, a state has a word (§8).

### 3.2 honeycomb's own colours

| Token | Value | Use |
|---|---|---|
| `--honeycomb-pick-fill` | `#1f7a46` | Pressed *Pick*, the *Picked* mark and bar segment; white icon and word (5.3:1). |
| `--honeycomb-reject-fill` | `#b3302c` | Pressed *Reject*, the *Rejected* mark and bar segment; white icon and word (6.2:1). |
| `--honeycomb-unflag-fill` | `#54585e` | Pressed *Unflag*, the *Undecided* bar segment; white icon and word. |
| `--honeycomb-stage` | `#1a1a1a` | Background of the stage. |
| `--honeycomb-stage-raised` | `#262626` | Bars, cards and the filmstrip on the stage. |
| `--honeycomb-stage-hover` | `#2a2a2a` | Hover on the stage. |
| `--honeycomb-stage-border`, `-strong` | `#3d3d3d`, `#8c8c8c` | Borders on the stage, and those of a control in Edit. |
| `--honeycomb-stage-text`, `-muted` | `#f2f2f2`, `#b3b3b3` | Text on the stage. |
| `--honeycomb-stage-text-success`, `-error`, `-warning` | `#5fd88a`, `#ff8c8c`, `#f5c26b` | Success, error and warning as text or icon on the stage. |
| `--honeycomb-stage-tonal`, `-hover`, `-text` | `#1c3a4e`, `#26495f`, `#d5e8f4` | Tonal action in Edit. |
| `--honeycomb-photo-shade` | `rgb(0 0 0 / 70%)` | The one shade behind white text or marks that lie on a photo. |
| `--honeycomb-scrim` | `rgb(0 0 0 / 50%)` | Behind every drawer, sheet and dialog of ours. |
| Colour labels | nine values in `src/cull/colour-labels.ts` | digiKam's labels; the file is their only definition. |

- Unpressed flag buttons are neutral with a coloured icon; only the pressed one fills.
- **The stage is dark in every theme.** The loupe, the series viewer, the compare view and the
  filmstrip are one family: they set the stage tokens by redefining the `--color-*` variables on
  their root, so every component inside them works unchanged. The loupe and Edit take them from one
  rule in `src/app/stage-tokens.css`. A photo is judged against a neutral
  dark surround, never against a themed or white one.
- Text and marks on a photo are white on `--honeycomb-photo-shade` in both themes. A tile's
  bottom shade is a gradient from that shade to transparent.

### 3.3 Spacing

Multiples of `--default-grid-baseline` (4 px), written `calc(var(--default-grid-baseline) * n)`:

| Step | px | Use |
|---|---|---|
| 1 | 4 | Gap between tiles, icon and its label inside a chip |
| 2 | 8 | Gap between controls of one group, padding inside a control |
| 3 | 12 | Padding of a card on a phone, gap between groups |
| 4 | 16 | Page padding, padding of a card, gap between cards |
| 6 | 24 | Between sections of a page, padding of a dialog |
| 8 | 32 | Around an empty state |

2 px is allowed only inside a composite control (a segment's inner padding, a mark's inset).
Borders are 1 px; a pressed or selected ring is 2 px.

### 3.4 Control sizes

Sizes follow the **primary pointer**, not the window width and not a prop.
`src/shared/coarse-controls.css` sets `--default-clickable-area` to 44 px under
`(pointer: coarse)`; with a fine pointer it is Nextcloud's 34 px.

| | Coarse (touch) | Fine (mouse, trackpad) |
|---|---|---|
| Hit area of every control | at least 44 × 44 px | at least 34 × 34 px |
| Icon | 20 px | 20 px (16 px inside a chip or a mark) |
| *Pick* / *Reject* in the loupe bar | 64 px high | 40 px high |
| Loupe edge buttons | 84 px wide (68 px on a phone) | 84 px wide |
| Toolbar row | 44 px | 44 px |

- A component never writes 44 px, 34 px or 48 px; it uses `var(--default-clickable-area)`.
- A control may **look** smaller (a 28 px chip, a 16 px mark) when its hit area still has the
  full size, through padding or a pseudo-element. Two hit areas never overlap; neighbours are
  at least 4 px apart.
- The crop handles are the one exception (EDIT-005): `src/edit/crop-layout.ts` computes their targets
  as numbers, 44 px with every pointer, and neighbours touch without overlapping, so the whole
  border of a small frame can be grabbed.
- The mode label is status text, not a control: its short form is 34 px wide with a 44 px high
  target for its bubble (BROWSE-002).

### 3.5 Type

Nextcloud's font (`--font-face`), never an own one. Four sizes and two weights:

| Role | Size | Weight |
|---|---|---|
| Page title, a dialog's title | `--font-size-large` (20 px) | bold |
| Card heading, the one figure of a card | `--default-font-size` × 1.2, figures up to 40 px | bold |
| Body, controls | `--default-font-size` (15 px) | normal |
| Hint, count, caption, badge | `--font-size-small` (13 px) | normal |

- Nothing visible is smaller than 12 px (the accessibility gate fails it, ADR 0073); 12 px is
  reserved for marks on a tile.
- `bold` and `normal` only; no 500 or 600. Bold marks a heading, a figure or the current item,
  not emphasis inside a sentence.
- Numbers that change or stand in a column use `font-variant-numeric: tabular-nums`.
- File names are plain text in the UI font; monospace (`--font-face-monospace`) only for
  name templates, paths in a report and key caps.
- Text truncates with an ellipsis only where the full text is reachable (tooltip, tile info, the
  row's detail); a file name truncates in the middle or keeps its end, because the number at the
  end tells photos apart.

### 3.6 Radius

| Token | px | Use |
|---|---|---|
| `--border-radius-small` | 4 | Marks and badges on a tile, key caps |
| `--border-radius-element` | 8 | Buttons, inputs, segments, menu rows, a photo tile |
| `--border-radius-container` | 12 | Cards, popovers, the toast, the job strip |
| `--border-radius-container-large` | 16 | Dialogs; the top corners of a bottom sheet |
| `--border-radius-pill` | — | Chips, the count badge |
| `50%` | — | Round things only: a colour swatch, the selection check, a spinner |

No other radius. `--border-radius` and `--border-radius-large` are legacy names; new code uses
the four above.

### 3.7 Elevation and layers

Surfaces are flat and separated by a 1 px `--color-border`. A shadow means "floats above the
content", in two strengths:

| Level | Shadow | Use |
|---|---|---|
| Flat | none, 1 px border | Cards, rows, toolbars |
| Raised | `0 2px 8px var(--color-box-shadow)` | Toast, job strip, what's new card, popover, tooltip, a sticky band |
| Overlay | `0 4px 16px var(--color-box-shadow)` | Drawer, sheet, dialog |

Layers, lowest first; a new `z-index` takes one of these names, never a new number:

| Layer | z-index | Holds |
|---|---|---|
| content | 1–10 | Marks on tiles, sticky headers inside a list |
| sticky | 1000 | The done band, a pinned bar |
| job | 1500 | Job strip and its panel, the what's new card |
| drawer | 2000 | Drawers and non-modal sheets |
| stage | 10000 | Loupe, series viewer, compare |
| toast | 10001 | The toast |
| tooltip | 100001 | The tooltip, above Nextcloud's menus (100000) |

Nextcloud's dialogs bring their own layer and are not given one.

### 3.8 Motion

| Token | Value | Use |
|---|---|---|
| Quick | 150 ms | A state change in place: fade, press, colour |
| Open / close | 220 ms / 180 ms | Disclosure, sheet, drawer, the hiding toolbar |
| Enter easing | `cubic-bezier(.2, 0, 0, 1)` | Something arrives |
| Exit easing | `cubic-bezier(.3, 0, 1, 1)` | Something leaves |
| `linear` | — | A spinner or a determinate bar only |

- Motion explains where something came from or went; it never decorates and never delays an
  action. A decision (flag, rating) shows without transition.
- Under `prefers-reduced-motion: reduce` nothing moves or fades: every transition and animation
  is off, the indeterminate bar is a static striped bar, scrolling is not smooth. The one
  exception is the skeleton's background pulse.
- Durations are written in `ms`.

## 4. Components and patterns

A screen composes the shared components; a variant is a prop, not a copy (`plan.md` *Shared UI
components* names the files). Before adding one, look here; a new shared component is added to
this section and to the mockup in the same pull request. Raw `<button>`, `<input>` and
`<select>` appear only inside a shared component.

### 4.1 States every interactive component has

| State | Look | Rule |
|---|---|---|
| Default | As in §3 | — |
| Hover | Background `--color-background-hover`; on a filled control Nextcloud's hover colour | Fine pointer only; never the only sign that something can be pressed, never reveals an action. |
| Focus | `outline: 2px solid var(--color-primary-element); outline-offset: 2px` on `:focus-visible` | The same ring everywhere. `outline-offset: -2px` where a scroller would clip it. On a photo tile 3 px, on the stage the ring is `--honeycomb-stage-text`. Never `outline: none` on a control. A filled primary button the screen focuses itself (no `:focus-visible` after a click) takes the ring in `--color-main-text`, as the primary colour would vanish on it. |
| Active (while pressed) | One step darker than hover | No movement, no scale. |
| Pressed / selected | Filled with the accent (or the flag's fill), `aria-pressed` or `aria-selected` | Also carried by an icon or a check, not by colour alone. |
| Disabled | 50 % opacity, `aria-disabled` and never `disabled`, still in the focus order when it has a reason | Says why in its tooltip, "label: reason", written by `blockedTip(label, reason)`; a click, `Enter` or `Space` does nothing. Disable rather than hide when the control would come back. |
| Loading | `BusyButton`: spinner and a gerund label in the first frame, `aria-busy`, repeat press blocked, width kept | Stays focusable. |
| Error | The message beside the cause, in `--color-error-text` with an icon; the control keeps its value | Says what happened, what it means and the way out (§7). |

### 4.2 Actions

| Component | Use | States beyond §4.1 |
|---|---|---|
| `NcButton` | Every button. `primary`: the one main action of a surface. `secondary`: other actions. `tertiary`: toolbar and row actions. `error`: the confirm of a delete, and nothing else. | Every one has a tooltip; icon-only needs an `aria-label` too. |
| `BusyButton` | Any button whose action is not instant | Loading (F1) |
| `FlagButtons`, `PickToggle`, `LoupeBar`, loupe edges | *Pick*, *Unflag*, *Reject*: neutral with a coloured icon; pressed fills with the flag's fill. One renderer for the flag button, four layouts. | Pressed; disabled while a save is in flight is **not** used (decisions queue) |
| `StarRating` | 0–5, buttons or read-only stars | Pressed (the current rating), read-only |
| `ColourLabels` | Label button and the nine-colour palette | Pressed, open |
| `ActionBar`, `SelectionBar`, `SelectionRow` | The actions on the current photo or the selection, laid out by orientation and width | Disabled with a reason when the selection does not allow the action |
| `DownloadButton`, `PickRestButton`, `BackButton` | Named single actions | Loading where it takes time |
| Menus (`NcActions`) | Secondary actions behind *More* (`⋯`), grouped, one separator per group | A destructive entry is last and red |

Order of actions is fixed: *Pick*, *Unflag*, *Reject* (the reject-first loupe bar: *Undo*,
*Reject*, *Next*). The loupe's *Edit* stands between *Unflag* and *Reject*, neutral like *Unflag*
(EDIT-004). In a footer: further action · *Back* · *Cancel* · confirm, the confirm on the
right.

### 4.3 Choices and inputs

| Component | Use | States beyond §4.1 |
|---|---|---|
| Segment (`shared/segment.css`) | 2–4 exclusive views or modes, always visible | Selected (accent fill, `aria-pressed`); wraps to two rows on a phone, never scrolls |
| Chip (`FlagFilter`, filter bar chips, `TagFilter`) | Filters: multi-select, none selected means no filter | Selected (accent ring and tonal fill), with count, icon-only on a phone |
| `NcCheckboxRadioSwitch` | A setting that applies at once (switch) or a choice inside a form (checkbox, radio) | Checked, indeterminate, disabled |
| `SearchField`, `TagEntry` | Text entry with suggestions | Empty (placeholder says what to type), with value (clear button), no result, error |
| `RatingFilter` | Comparison, *Any* and 0–5 stars | Selected |
| `NcSelect` | A choice of more than four options | Open, disabled. No native `<select>` |

### 4.4 Surfaces

| Component | Use | States and rules |
|---|---|---|
| Card | A group of related content: 1 px border, container radius, 16 px padding | A card is not pressable as a whole unless it is one control |
| `ModalPanel` | Every dialog. Focus trap, focus returns to the opener, `Esc`, close button, backdrop closes unless locked | Bottom sheet on a `phone`, at most 60 % high, except size `full` |
| `ConfirmDialog` | The confirm step before files change (§5.6) | Focus on *Cancel* for a destructive confirm; progress replaces the footer (F2) |
| `FilterSheet` | Filters below `narrow`: non-modal bottom sheet, at most 60 % high, starts closed | Closes by *Done*, `Esc`, swipe down |
| `DisclosurePanel` | Optional detail in place | Open, closed (holds no focusable control); nothing above it moves |
| Drawer (`BrowsePane`) | The folder tree below `narrow` | Scrim, focus trap, `Esc` |
| `JobStrip`, `JobPanel` | A background job: floating card bottom right, full-width bar above the thumb zone on a phone | Running, done, partial, stopped, failed |
| `SettingsDialog` | Settings (`NcAppSettingsDialog`) | — |

One sheet behaviour: every bottom sheet has the large radius on its top corners, the scrim
token when modal, a 60 % maximum height and the same ways to close.

### 4.5 Photo surfaces

| Component | Use | States |
|---|---|---|
| `PhotoTile` | Thumbnail with marks: `FileKindChip` top left, series badge, flag mark, stars once rated, colour dot, on the bottom shade | Default, hover (info), focus (3 px ring), selected (check and ring), dimmed (rejected, in flight), loading (skeleton), failed preview (`PreviewFallback` with the file name) |
| `FileKindChip` | Which files a photo has: `RAW`, `JPG`, a missing one struck through | Complete, single, missing |
| `FlagMark`, `SharpestMark`, `TilePills` | Read-only marks on a photo | — |
| `PreviewFallback` | In place of a preview that cannot load: glyph, file type and *No preview*, with the name where nothing else says it | Full; compact (glyph and type only, filmstrip) |
| `VideoMark` | The play mark of a video's tile, placed by the view that shows it | With duration (grid), without (filmstrip) |
| `EditedMark` | The *Edited* mark: a round badge with a white sliders glyph on `--honeycomb-photo-shade`, not a button. Tile: 22 px, top corner at the inline end, 24 px further down for each of lock and ambiguous-name mark. Filmstrip: 16 px, top corner at the inline end, the flag mark keeps the bottom one | — |
| `EditedThumb` | The small picture of an edited photo, in place of the plain preview (EDIT-007) | Waiting (neutral block of the result's shape), rendered, old render until the new one is ready, no WebGL2 (unedited, the mark stays) |
| Stage (`PhotoLoupe`, `SeriesViewer`, `CompareTwo`) | One or two photos on the dark stage with title row, filmstrip and action bar | Loading (the thumbnail, then the preview), zoomed, chrome hidden, failed preview, end card |
| `EditScreen` | Edit of one photo on the dark stage: title row, photo, and the settings as side panel or bottom sheet (EDIT-004) | Loading, saving, failed save, photo not loaded, no WebGL2 |
| `LoupeFilmstrip` | Neighbours of the current photo | Current (2 px ring), flag marks, *Edited* mark, failed preview (compact `PreviewFallback`, a video's with `VideoMark`) |

### 4.6 Feedback

| Component | Use | Rule |
|---|---|---|
| `UndoToast` | The result of an action in words, with *Undo* where it can be undone | One at a time; 5.2 s, 8 s with *Undo*; held while focused or pressed; an error stays until closed |
| `ProgressBar`, `RunProgress` | A run with counts, *Stop* and its four ends | F2; never in a toast |
| `SaveState`, `LoupeStatusLine` | "Saving…", "All saved", "Not saved" with *Try again* | Nothing shifts: `SaveState` keeps a fixed height, `LoupeStatusLine` floats as a pill over the photo's top edge and reserves no height (LOUPE-002.26) |
| `StatusRegion` | The one polite live region for runs | §8 |
| `NcNoteCard` | A standing note inside a page: info, warning, error | Not for the result of an action (that is the toast) |
| `AppTooltip` | On every control, one with a visible label too: its name and key, "Pick `P`", or why it cannot run | Never the native `title`; shows on hover after 400 ms, on keyboard focus, on a 500 ms long press, then stays 1.5 s after the lift. A control whose own gesture is a hold or a drag and a decision control show it on hover and focus only (APP-002.10, APP-002.13). |
| Coach marks (`GestureGuide`, `SeriesHint`) | One-time help at the first use, closed with *Got it*, shown again from Settings | Follows the pointer type: keys with a fine pointer, gestures with touch |
| `WhatsNewCard` | Once after an update: what is new, bottom left on *Folders* (APP-007) | Never by itself a window; waits for a calm screen; takes no focus; *Got it*, `Esc` or opening a folder ends it |
| Skeleton (`GridSkeleton`, `StatisticsSkeleton`) | The shape of what loads | Same size as the content it stands for |

### 4.7 Empty, loading and error of a whole view

Every list, grid and page has all three, and they take the place of the content at its size.

| State | Pattern |
|---|---|
| Loading | The skeleton of the content; never a bare spinner in an empty page. After 2 s a line says what loads. |
| Empty | `NcEmptyContent`: an icon, one sentence that says what is not there, and the one action that fills it ("No folder chosen" · *Choose folders*). An empty result of a filter offers *Clear filters*; a finished cull is a success (`CullFinished`), not an empty state. |
| Error | `ListFailedState`: what could not be loaded, *Try again*; the page around it stays usable. |

### 4.8 Navigation

`AppNavigation` (Nextcloud's): the screens (*Folders*, *Browse*, *Cull*, *Folder*, *Similarity*,
*Duplicates*, *Statistics*, *Orphaned sidecars*, *Selection folders*), then *Recent*, with
*Settings* at the bottom, and below it the version line "honeycomb 0.15.0" (13 px, maxcontrast;
it opens *Settings › About*, APP-001.41). *Browse* and *Cull* are the view switch (BROWSE-002): the
shown view is the current entry, and a mode label (icon and word, or in a narrow row the icon with a
bubble; never colour alone) says it on the cull page and in the loupe. *Selection folders* is a
removable module (ADR 0104): its entry, after *Orphaned sidecars*, goes with it (SELFOLDERS-001).
`FolderBreadcrumb` shows the place inside the library, `LoupeContextLine` the shown photo's place
inside the loupe's title row (LOUPE-001.41); `BackButton` returns to the screen one came from and
says where ("Back to the grid"). The current entry is marked with the accent and `aria-current`.

## 5. Interaction

### 5.1 Touch

- Hit areas per §3.4. A tap is under 8 px of movement and under 500 ms.
- A press must not change the page between `touchstart` and `click`: re-render on `click`.
- Gestures (swipe, pinch, long press, tap zones) are shortcuts. Each has a visible control that
  does the same, and the stage's tap zones are off while zoomed.
- A long press of 480 ms on a tile enters selection; 500 ms on a control shows its tooltip,
  except where the hold, the drag or the decision belongs to the control (§4.2, `AppTooltip`).

### 5.2 Keyboard

- Every action is reachable by keyboard. One key map (`HOTKEY`) serves every screen; it follows
  Lightroom Classic's Library keys where honeycomb has the function. The help sheet (`?`), the
  tooltips and `docs/user/keyboard-shortcuts.md` come from it.
- A single-letter key acts only while no text field has focus, and a key without a function on a
  screen does nothing.
- `Esc` closes the topmost thing only: tooltip, then menu, then sheet or dialog, then the stage.
- `Enter` and `Space` press the focused control; arrow keys move inside a group (grid, tree,
  segment, palette), `Tab` moves between groups.

### 5.3 Focus

- Focus is always visible (§4.1) and follows the reading order: navigation → title row →
  toolbar → filters → content → actions.
- A dialog, sheet or drawer takes focus when it opens and gives it back to its opener when it
  closes. A destructive confirm starts on *Cancel*; a busy button keeps focus; when a button is
  replaced by progress, focus moves to *Stop*.
- A composite (grid, tree, segment, star row) is one `Tab` stop with a roving `tabindex`.
- Hidden chrome is inert; focus entering a hidden toolbar or the stage's overlays shows them.

### 5.4 No hover-only action

Hover may add a tooltip or a highlight. It never reveals a control, a value or a preview that
touch and keyboard cannot reach: what hover shows, focus and a tap show too.

### 5.5 No layout shift

- An action never moves the control that was pressed, or its neighbours.
- What appears later has its room reserved: status lines have a fixed height, counts use tabular
  figures, a busy button keeps its width, images have their aspect ratio before they load.
- A control that does not apply is disabled, not removed, unless it never applies on this
  screen.
- A decided photo stays in place (dimmed) until the view is rebuilt on purpose; the grid does
  not reflow under the pointer.

### 5.6 Undo or confirm

| The action | Pattern |
|---|---|
| Changes a decision or metadata (flag, rating, label, tag, series, *Mark done*) | Runs at once; the toast says what happened and offers *Undo*; `Ctrl+Z` undoes it (last 50 steps). **No dialog.** |
| Moves files inside the library | A dialog with a confirm step that names the count and the target; afterwards the toast offers *Undo*. |
| Copies files to any folder of the user's files | *Copy…*: a two-step dialog (*Destination*, *What to copy*) whose confirm names the count ("Copy 12 files"); the originals stay, so no confirm warning but *Replace*. A server job: under 20 files the confirm button is busy and a toast follows, from 20 files the job strip and panel with *Stop*, *Hide*; the toast and panel offer *Open folder* and *Undo* (MOVE-006). |
| Moves files to the trash bin | `ConfirmDialog` after a review; the confirm is red and names the count ("Move 12 files to trash"); afterwards *Restore*. |
| Cannot be taken back (delete or replace permanently) | A warning that names the files, focus on *Cancel*, a red confirm that says "permanently" (ADR 0036, 0048). Never in the background. |
| Leaves unsaved work or a running job | A dialog that names what is lost. |

A confirm never asks "Are you sure?": its title says what will happen, its button says the same
in the imperative, and *Cancel* is always there. *Cancel* stops something before it starts,
*Stop* during.

### 5.7 Actions that take time

[`ux/feedback-concept.md`](ux/feedback-concept.md) is binding; in short:

| Level | When | Feedback |
|---|---|---|
| F0 Instant | under ~100 ms | The result itself |
| F1 Busy | up to ~2 s | `BusyButton` in the first frame |
| F2 Progress | longer, or 20 or more items, or 2 or more requests | `RunProgress`: counts from the first frame, *Stop*, *Run in background* |
| F3 Job | can exceed ~30 s | `JobStrip` and the jobs indicator |

Every run ends as *done*, *partial*, *stopped* or *failed*, in words, with the counts. The level
follows from what the action is, not from a measured delay.

## 6. Screens

The mockup rebuilds three screens in this concept; they are the model for the others.

- **Folders** (the library): `PageTitleRow` with the totals, one summary card with the progress
  bar, the filter chips, then one card per folder with cover, name, counts, a three-part bar
  (*Picked*, *Undecided*, *Rejected*) and the row's actions *Mark done* · *Cull* · *More*.
  One primary action on the screen: *Cull this folder*.
- **Grid** (*Cull* and *Browse*): toolbar (back, scope, flag chips, *Select*, search, *More*),
  the grid, and in selection mode the `SelectionRow` and the `SelectionBar` at the bottom.
- **Loupe**: the stage with title row (close, name, `FileKindChip`, position, series), the photo,
  the filmstrip and the action bar; portrait keeps a bottom bar, landscape puts *Pick* and
  *Reject* at the edges.

## 7. Copy and tone

Words are binding in [`04-glossary.md`](04-glossary.md); `scripts/words.sh` checks them. The
rules that apply to every string:

- **English, sentence case.** Screen names keep their capital wherever they appear (*Folders*,
  *Browse*, *Cull*, *Statistics*): "Open Folders", "Back to Folders". No Title Case otherwise.
- **Plain and exact.** Say what happens to what, with the number: "Move 12 files to trash", not
  "Delete" or "OK". No "please", no "successfully", no exclamation mark, no "oops".
- **One word per thing.** The UI says *photo* (never picture, image or shot), *Try again* (never
  Retry), *Restore* (never Rescue), *Unflag* (never clear), *permanently* (never "for good"),
  *More* for the `⋯` menu.
- **Leaving a surface:** *Cancel* abandons before anything happened; *Close* leaves a surface
  that only shows something; *Done* leaves a mode or the filter sheet; *Got it* closes a one-time
  hint; *Dismiss* removes a notice or a finished job from a list; *Hide* puts a running job's
  panel away.
- **Buttons** are a verb, or a verb and its object. A button that opens a dialog before it acts
  ends in "…". The ellipsis is the single character "…" with no space before it; the apostrophe
  is "’".
- **Toasts** are past tense with the name or the count: "Rejected IMG_0001", "Rated 3 photos
  ★★★". **Progress** is a gerund with counts: "Moving 12 of 340 photos to trash…".
- **Errors** say what did not happen, what that means, and the next step: "Could not move the
  photos to trash. Nothing was moved. Try again." Raw error text never reaches the user.
- **Counts** use `n()` with the plural forms, numbers go through `formatNumber`, placeholders are
  named and never concatenated. Every string goes through `t()` or `n()` of
  `src/shared/l10n.ts` (ADR 0007).
- **Tone:** a calm colleague. No praise, no blame, no jokes; the end of a cull may say what was
  achieved, in numbers.

## 8. Accessibility

WCAG 2.2 AA is the bar; `tests/e2e/a11y.spec.ts` scans every screen in light and dark with
axe-core, and a *moderate* finding fails (ADR 0073).

- **Contrast:** text 4.5:1, large text and the parts of a control that carry meaning (border of
  an input, icon, focus ring, bar segment) 3:1, in both themes and on the stage. Text on a photo
  always lies on the photo shade.
- **Not colour alone:** *Picked*, *Rejected* and *Undecided* each have their own icon; a selected
  chip has a ring or a check; an error has an icon and a sentence.
- **Names:** every icon-only control has an `aria-label` in glossary words; a toggle has
  `aria-pressed`; a disclosure has `aria-expanded` and `aria-controls`; the current navigation
  entry has `aria-current`.
- **Roles:** the grid is a `grid`, the folder tree a `tree`, a dialog a `dialog` with a name, a
  bar a `progressbar` with `aria-valuetext`. Headings follow the page's structure: one `h1`.
- **Live regions:** runs speak through the one `StatusRegion` (start, every quarter, the end);
  errors through the toast's assertive region. A component of its own has a live region only for
  a status that belongs to it alone and is visible beside it (`SaveState`, the loupe's status
  line); nothing is announced twice.
- **Timing:** a toast with an action is held while focused or pressed, and its action is also
  reachable another way (`Ctrl+Z`, the trash bin). Nothing else times out.
- **Motion:** §3.8. **Zoom:** the page works at 200 % and with text spacing increased; sizes in
  the layout never depend on a fixed text height.
- **Manual check:** focus order and a screen-reader pass (name, role, state of each new control)
  stay a reviewer's job; the scan does not prove them.

## 9. Checking a UI change

For the author before the push and the reviewer after it; a few minutes with the diff and the
pull request's screenshots. A "no" is a finding unless an ADR covers it.

1. **Tokens (§3):** no hex, `rgb()`, named colour, raw `px` spacing, radius, shadow, font size,
   `z-index` or duration that has a token. Colours come from the host or from §3.2.
2. **Themes:** the screenshots show light and dark; nothing relies on a pale or dark background
   being there; the stage stays dark.
3. **Reuse (§4):** built from the shared components; no raw `<button>`, `<input>` or `<select>`
   outside one; no look-alike of something that exists. A new shared piece is in §4 and in the
   mockup.
4. **States (§4.1, §4.7):** hover, focus, pressed, disabled with a reason, loading, and for a
   view empty and error. Each one exists and is tested.
5. **Sizes (§3.4):** hit areas from `--default-clickable-area`; nothing under 44 px on touch.
6. **Breakpoints (§2.2):** only the four widths, or a container query; phone and desktop
   screenshots on the reference devices; no horizontal scroll, safe areas kept.
7. **Interaction (§5):** reachable by keyboard with a visible focus ring; a key in the key map
   and its tooltip; nothing hover-only; nothing shifts after the action; focus goes somewhere
   sensible after a dialog closes.
8. **Undo or confirm (§5.6):** the right one of the five patterns; the confirm names the count.
9. **Feedback (§5.7):** the level fits the action; busy in the first frame; all four ends.
10. **Copy (§7):** glossary words, sentence case, "…" and "’", `t()`/`n()`, errors with a way
    out.
11. **Accessibility (§8):** names, roles and states; not colour alone; reduced motion; the axe
    scan covers the new screen or state.
12. **Concept in sync:** a deliberate new pattern changes this document and the mockup in the
    same pull request.

## 10. Follow-ups

Found while writing this concept (the app rendered on 2026-12-12 at 390, 820 and 1440 px, light
and dark, and a read of `src/`). None is fixed here; each becomes a `TODO.md` item when taken.

### 10.1 In the UI

1. Breakpoints: 599/600, 999/1000, 1199/1200 and 720 px media queries next to the four of §2.2
   (`src/components/grid-toolbar.css`, `BrowsePane.vue`, `FlagButtons.vue`, `folder-row.css`,
   `folder-tree.css`, `GridMoreMenu.vue`, `SaveState.vue`).
2. The phone query is defined twice in JavaScript and 520/560 are repeated as constants
   (`LoupeTitleRow.vue`, `FolderLevelHeader.vue`, `CompareTwo.vue`, `src/logic/compare-grid.ts`).
3. The stage: the filmstrip uses `#111`/`#333` instead of the stage tokens; the series viewer and
   the compare view follow the theme instead of the stage (`LoupeFilmstrip.vue`,
   `SeriesViewer.vue`, `CompareTwo.vue`).
4. Shade on photos has five strengths, 55 % to 72 % (`ShakeHint.vue`, `TilePills.vue`,
   `SharpestMark.vue`, `SeriesCompareCard.vue`, `photo-tile.css`).
5. Scrim and shadows with raw values where a token exists (`job-panel.css`, `GridDoneBand.vue`,
   `LoupeEdges.vue`); hard-coded greys in `FileKindChip.vue`.
6. The label swatch repeats five label colours and leaves out orange (`ColourLabels.vue`).
7. `--color-text-error` is used beside `--color-error-text` (6 places).
8. Type: raw 13 px (32 places) and 12 px (24) beside `--font-size-small` with three different
   fallbacks; weights 500 and 600 (15 places across `src/components`).
9. Radius: 23 distinct raw values; pills as 14, 17 and 22 px (`FlagFilter.vue`,
   `filter-bar.css`, `LoupeTitleRow.vue`, `job-strip.css`).
10. Control sizes: 32 px and 28 px hit areas with a fine pointer (`grid-toolbar.css`,
    `FlagFilter.vue`, `SearchField.vue`); 48 px overrides (`GridDoneBand.vue`,
    `UndoToast.vue`); literal 44 px in 23 places.
11. Fixed: *Try again* in the loupe's status line takes taps over 44 px on touch (`LoupeStatusLine.vue`).
12. Motion: 150, 180, 200, 220 and 300 ms with six easings, `s` and `ms` mixed; transitions
    without a reduced-motion rule (`ActionBar.vue`, `SeriesViewer.vue`, `photo-loupe.css`) and a
    smooth scroll (`LibrarySetup.vue`).
13. Three spinners (`NcLoadingIcon`, `photo-tile.css`, `job-strip.css`).
14. Focus ring: offsets from −3 to 2 px, main-text colour in the statistics, an `!important`
    light ring in the toast (`StatisticsBarPlot.vue`, `StatisticsCalendar.vue`, `UndoToast.vue`).
15. Hover-only: the bar preview in the statistics (`StatisticsBarPlot.vue`).
16. Four implementations of the flag button (`FlagButtons.vue`, `PickToggle.vue`,
    `LoupeBar.vue`, `LoupeEdges.vue`).
17. Segments: five own versions beside `shared/segment.css` (`ConflictChoiceGroup.vue`,
    `ImmichTimeFilter.vue`, `FolderListFilters.vue`, `MoveFileNames.vue`, `ImmichWritePlan.vue`).
18. Sheets and drawers built by hand with their own radius, scrim and height (`JobPanel.vue`,
    `FilterSheet.vue` at 55 %, `BrowsePane.vue`).
19. Raw buttons and native selects outside a shared component (`MoveConfirm.vue`,
    `NewFolder.vue`, `LoupeStatusLine.vue`, `FolderListFilters.vue`, `LoupeGestureSettings.vue`).
20. `z-index`: the drawer (2000) lies above the job panel (1501) without a named scale.
21. About 25 local live regions beside the `StatusRegion` (e.g. `CullProgress.vue`,
    `SimilarityStrip.vue`, `FolderPicker.vue`): check each against §8.
22. Wording: "Retry" (`MoveDialogs.vue`, `OrphanedSidecarsView.vue`); "Deleted for good"
    (`CullFinished.vue`, `StatisticsCleanup.vue`); "Rescue" (`RejectReview.vue`); "Clear
    picks/rejects" (`GridMoreMenu.vue`); "Back to folders" (`GridToolbar.vue`); straight
    apostrophes (`ShortcutSheet.vue`, `series/compare-tools.ts`, `sidecars/sidecar-text.ts`).
23. Statistics show *Picked* and *Rejected* with ✓ and ✕ instead of the flag icons
    (Statistics, *Photos decided* card and chart legend).
24. The series hint names keys ("N", "Shift+P") on a phone with touch only (`SeriesHint.vue`,
    loupe at 390 px).
25. Selection bar on a phone: five icon-only actions in three visual weights in the last rows
    (`SelectionBar.vue`, grid at 390 px).
26. The loupe's title truncates the file name to "IMG…" at 390 px, hiding the number that tells
    photos apart (`LoupeTitleRow.vue`).
27. The navigation lists *Folders* and *Folder* as two entries that differ by one letter
    (`AppNavigation.vue`).
28. Folders shows up to three primary buttons at once (*Cull this folder*, *Continue*, a row's
    *Cull*) where §4.2 allows one (Folders at 1440 px).
29. The grid's end row shows key caps ("Alt+Shift+↓") on a tablet with touch only
    (`GridEndRow.vue`, grid at 820 px).
30. The grid toolbar at 820 px shows two check marks side by side, the save state and the
    *Select* button, without a label (`grid-toolbar.css`).

### 10.2 In the documents

1. `plan.md` *Compact header*: folds at 600 px and labels from 1000 px; §2.2 says 900 and 1024.
2. `plan.md` *Control sizes*: 15/14 px type, 22/18 px icons and 96 px rails beside *Loupe
   layout*'s 84 px edges; §3.4 and §3.5 decide.
3. `ux-review.md` *Design direction*: honey as accent and a hex palette; mockup only (§3.1).
4. `ux/feedback-concept.md` rule 8 and *Trash run*: *Open trash bin*, amended to *Restore* by
   ADR 0091 and 0093 but not rewritten; "Keep culling" uses a word the glossary avoids.
5. `ux/disclosure-and-time-jump.md` §2: the sheet is at most 55 % high; §4.4 says 60 %.
6. ADR 0007's example string says "picture"; the UI word is *photo*.
7. ADR 0091 says *Done* where the glossary and ADR 0093 say *Close*.
