# 0127 – The Browse and Cull view switch is in the navigation

- Status: accepted
- Date: 2026-12-22
- Amends: [0092](0092-browse-as-a-preset-and-a-stateless-search.md)

## Context

ADR 0092 put a two-segment control *Browse* | *Cull* at the left of the toolbar's second row, and on
a phone into the ⋯ menu. The navigation already had *Browse*, so one word stood in two places with
two meanings, a phone hid the switch in a menu, and no screen said plainly which view it showed.
The owner approved the mockup `mockup/view-switch-nav/index.html`, variant A.

## Decision

- **The navigation entries *Browse* and *Cull* are the view switch.** In an open folder set they
  switch in place; elsewhere they open the Browse position and the newest resume position. The
  toolbar control and the phone's ⋯ entries go.
- **A mode label says the shown view** in the toolbar and in the loupe: an icon and a word, never a
  tint or a coloured edge. In a row under 1060 px it is the icon alone, whose bubble says the word;
  the two icons differ in shape. It never floats over the photos.
- **`V` toggles the view**, and the loupe, which covers the navigation, also offers it in its ⋯ menu.

The behaviour is BROWSE-002.

## Consequences

- One place per word; the toolbar's second row gains room.
- On a phone switching takes the navigation toggle and one press, or `V` with a keyboard.
- The mode label costs width in the toolbar's first row on a phone, where its icon has to be learned.

## Alternatives

- **A tint per view** or **a coloured edge**: meaning by colour alone, and chrome beside the photo.
