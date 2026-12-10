# 0095 – Focus peaking and the sharper hint in a worker, on the visible part

- Status: accepted
- Date: 2026-12-10
- Extends: [0046](0046-quality-values-per-file-version.md)

## Context

Phase 2 of the owner-approved two-photo compare (`docs/dev/mockup/compare/index.html`,
SERIES-010) adds focus peaking and a hint which of the two photos is sharper. The mockup asks for
an edge filter on the full-size image, run in a worker on the visible part, and skipped for
RAW-only previews under 2 MP, whose few pixels would mark the preview's softness, not the
photo's. The full image of a 24 MP photo is about 96 MB decoded; filtering it whole on the main
thread would freeze pan and zoom.

The server's quality value (ADR 0046) measures the whole photo once per file version. It cannot
say which photo is sharper where the user zoomed in, and it draws no mask.

## Decision

- **One module worker per open compare** (`src/series/peaking-worker.ts`), built like the hash
  worker. It fetches the side's full image (the image endpoint's full tier, same origin, read
  only), decodes it with `createImageBitmap` and keeps the bitmaps of the two shown photos only.
- **Only the visible part, at most at the pane's size.** A request names the visible part as
  shares of the photo and the pane's size in device pixels; the worker draws that part scaled down
  to at most that size. The work is bounded by the screen, not the photo: at Fit it is the whole
  photo at screen size, at 400 % a small crop at full resolution.
- **Peaking** is a 3×3 Sobel magnitude on the grey values (BT.601, as ADR 0046); a pixel whose
  `|gx| + |gy|` exceeds a fixed threshold is an edge. The worker answers a one-byte mask,
  transferred, and the share of edge pixels; the page tints the mask in one colour over the
  visible part.
- **The sharper hint** reuses the measure of ADR 0046 (the mean of the best tiles' Laplacian
  variance) on the same drawn part, and the 5 % rule of SERIES-006.5: the sharper side gets
  "Sharper +N %", where N is how much higher its value is; closer than 5 % shows no badge.
- **Skip:** a RAW-only picture whose embedded preview has fewer than 2,000,000 pixels gets no
  mask and no value; the compare says so instead. The worker decides after decoding, as only it
  knows the preview's pixel count.
- **Latest wins, no timer.** One request per side is in flight; a view that changed meanwhile is
  measured again when the answer arrives. No debounce, so tests need no clock.
- No new dependency, table or endpoint; the photo files are only read.

## Consequences

- The first peaking or hint on a photo loads its full image, also at Fit; later views reuse the
  decoded bitmap.
- The hint compares what is visible, so after a pan it may change: it speaks of the part shown.
- Values differ from the server's quality value (other part, other scale) and are not stored.
- A future step can use the server's value for the hint at Fit, at no cost (mockup note).
