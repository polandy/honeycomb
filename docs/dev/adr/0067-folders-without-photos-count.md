# 0067 – The folder list answers how many folders hold no photos

- Status: accepted
- Date: 2026-12-03
- Extends: [0001](0001-record-architecture-decisions.md)

## Context

`GET /library/folders` lists only folders with at least one photo (FOLDERS-005.7), so the *Folders*
screen counted "6 folders" yet showed four cards, and nothing said where the other two went
(review 2026-12-02 U2).

## Decision

- The answer gains `withoutPhotos`: the number of library folders below `root` with a summary
  that holds no photo, the same on every page. It is an additive field; the rows stay as they are.
- A folder without a summary yet is not counted until a scan has seen it.
- The screen adds the count to its folder total and says it in a note below the list.

## Consequences

- Clients that ignore the field keep working.
- The count needs no new storage: it comes from the summaries the list already reads.
