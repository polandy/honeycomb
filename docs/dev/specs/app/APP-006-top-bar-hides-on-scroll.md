# APP-006 – The top bar hides while the user scrolls down

- Status: implemented
- Area: app
- Origin: owner request (issue 311)
- Depends on: APP-001, GRID-001

## Purpose

On a phone and in a narrow window the grid's top bar takes a row of the screen all the time. It
slides away while the user scrolls down through the photos and comes back as soon as they scroll up.

## Behaviour

*Top bar* means the grid toolbar of the cull page (the rows with the mode label, the folder, the
filters and the search field). Nextcloud's own header is not touched, and neither is the *Folders*
screen, whose title row scrolls away with its list, or the Immich grid's own toolbar. The decision
is a pure function of the scroll position (`src/logic/bar-visibility.ts`); the grid only feeds it
positions and the bar toggles a class with a short slide. The bar's row folds away with it, so the
grid gains the room.

Decided per the design concept (the user always reaches an action they need):

- The bar stays while an action in it is in use: selection mode (its row holds *Select all*,
  *None* and the count) and an open search field. It returns at once when either starts.
- A dialog, a menu and the loupe cover the page and stop its scroll, so the bar cannot hide behind
  them; the loupe has its own bar.
- A hidden bar takes no focus, so a keyboard user never lands on a control they cannot see.
- At 1024 px and wider, where the navigation sits beside the grid and the room is not dear, the bar
  stays.

## Acceptance criteria

### APP-006.1 – Scrolling down hides the bar

- **Given** the bar is shown and the window is narrower than 1024 px
- **When** the user scrolls down 24 px or more in one direction, in one move or in several
- **Then** the bar slides away and the grid takes its row

### APP-006.2 – Scrolling up shows the bar

- **Given** the bar is hidden
- **When** the user scrolls up 24 px or more
- **Then** the bar slides back

### APP-006.3 – A nudge is not a scroll

- **Given** the user scrolls less than 24 px in one direction and then the other way
- **When** the travel in either direction stays below 24 px
- **Then** the bar keeps its state

### APP-006.4 – The top always shows the bar

- **Given** the bar is hidden
- **When** the scroll position is within the bar's height of the top, or above it (overscroll)
- **Then** the bar is shown

### APP-006.5 – The bottom keeps the state

- **Given** the scroll position is within the bar's height of the bottom
- **When** the user scrolls there, or hiding the bar moves the position
- **Then** the bar keeps its state, so hiding it does not shorten the scroll and bring it back

### APP-006.6 – An action in use keeps the bar

- **Given** selection mode is on or the search field is open
- **When** the user scrolls
- **Then** the bar stays shown, and it follows the scroll again when the mode ends, counting from
  where the user is

### APP-006.7 – Wide windows keep the bar

- **Given** the window is 1024 px wide or wider
- **When** the user scrolls
- **Then** the bar stays shown

### APP-006.8 – Reduced motion

- **Given** the browser asks for reduced motion
- **When** the bar hides or shows
- **Then** it does so without a slide

### APP-006.9 – A hidden bar leaves the mode label

- **Given** the bar has slid away
- **When** the grid shows
- **Then** the mode label (BROWSE-002.18) floats top left of the grid, beside the navigation
  toggle, and goes when the bar returns

## History

- Added with issue 311.
- 2026-12-22: the mode label floats while the bar is hidden (APP-006.9, honeycomb-603).
