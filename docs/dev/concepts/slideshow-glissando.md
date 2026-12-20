<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Slideshow through glissando (concept)

Status: concept approved by the owner on 2026-12-20 (option b, decisions E1, E2, E4); the
interactive mockup of step H1 and the proposal for E3 await the owner's sign-off (ADR 0003).
Mockup: [`docs/dev/mockup/slideshow/index.html`](../mockup/slideshow/index.html), open it in a
browser; screenshots of the key states, phone and desktop, in
[`docs/dev/mockup/slideshow/screenshots/`](../mockup/slideshow/screenshots/).

## Summary

*Slideshow* plays the photos the grid shows, in the grid's order, full screen over the page.
honeycomb embeds glissando's player as a versioned library, `glissando-embed`:

- **honeycomb** knows the view exactly, because filters and sort run only in the client, and
  serves the photos from its own origin with the existing Nextcloud session.
- **glissando** brings composition (Ken Burns, durations, transitions, portrait pairs, title
  card) and playback.
- No new server, no CORS, no second login. No byte leaves Nextcloud.

The features that need a server (photo frame, household, share link) follow later through a
**photo feed** (option e): a revocable, narrow list that glissando's server reads as a third
source next to Immich.

## Why the view must play inside honeycomb

- The current view is a list the client computes (`Filters`, `useCullView`); no server endpoint
  can evaluate "picked, at least 5 stars", and the rating and colour label live only in the XMP
  sidecar. Download and *Copy…* already hand over explicit file id lists (ADR 0109, 0112).
- glissando's player already has the seam an embedding needs: `openPicture(src) → Promise<Blob>`
  lets `src` be any key, and `src/export-player/` bundles start card, controls, keys and end
  card.
- glissando cannot read Nextcloud by itself: Nextcloud has no CORS for WebDAV or the preview API,
  and an app password has the full rights of the account.

## Options considered

| | Photos stay with the owner | Exact filters | 2nd login | New public surface | honeycomb | glissando |
|---|---|---|---|---|---|---|
| (a) Nextcloud as a WebDAV source in glissando | yes, but an account password in a 2nd service | only with a list | yes | no | S–M | L |
| **(b) embedded library** | **yes, only Nextcloud** | **yes** | **no** | **no** | **M** | **M** |
| (c) hand-over link or token | as underneath | yes | yes | token | S | S |
| (d) Nextcloud app or iframe | yes | via `postMessage` | no/yes | no | S–M | L |
| **(e) photo feed** | **yes** | **yes (snapshot)** | glissando's | yes, narrow | M | L |
| (f) `.glissando` file in Nextcloud | yes | yes | no | no | S | S–M |

(b) first, (e) later, (f) optional in between; (c) becomes "Open in glissando" on top of a feed;
(a) and (d) are dropped.

## Who owns what

| Concern | honeycomb | glissando |
|---|---|---|
| Which photos, in which order | the view (filters, sort, selection), a snapshot as the loupe takes it | – |
| Photo bytes and rights | `api/v1/image`, `OCP\Files`, preview sizes | – |
| Faces and focus | hands over MWG faces from XMP (ADR 0096) where present | turns them into Ken Burns; a centred pan without |
| Composition (durations, transitions, portrait pairs, title, pace) | – | ✔ |
| Playback, controls, keys, full screen, music sync | – | ✔ |
| Entry, return, words in the honeycomb UI | ✔ | – |
| Server slideshows, photo frame, sharing | serves the feed (e) | ✔ |

## Contract 1: `glissando-embed`

The only public surface is `src/embed/index.ts` in glissando; everything else stays internal.

```ts
/** Major version of the embed contract; bumps only on a breaking change of the types below. */
export const EMBED_CONTRACT_VERSION = 1;

export interface EmbedPicture {
  /** Opaque to glissando; handed back to openPicture. honeycomb: "<fileId>:<mtime>". */
  readonly key: string;
  /** Upright size in pixels (orientation already applied). */
  readonly width: number;
  readonly height: number;
  /** Local wall time "YYYY-MM-DDTHH:mm:ss" (no zone), as glissando's import uses it. */
  readonly capturedAt?: string;
  /** Face boxes as shares of the upright picture: centre x/y, width/height in 0..1. */
  readonly faces?: readonly { x: number; y: number; w: number; h: number }[];
}

export interface EmbedSong { readonly key: string; readonly title?: string }

export interface EmbedInput {
  readonly contract: 1;
  readonly pictures: readonly EmbedPicture[]; // in play order
  readonly title?: string;                    // title card; none when absent
  readonly startAt?: number;                  // index of the first picture shown
  readonly pace?: "calm" | "lively";          // glissando's moods; default calm
  readonly music?: readonly EmbedSong[];      // phase 2
  readonly locale: string;                    // "en", "de", … for the built-in words
}

export interface EmbedHost {
  openPicture(key: string, signal: AbortSignal): Promise<Blob>;
  openSong?(key: string, signal: AbortSignal): Promise<Blob>; // phase 2
  /** URL of the shipped decode worker, served same-origin by the host (no blob: worker). */
  readonly workerUrl: string;
  /** Overrides of the control labels, so the host keeps its glossary. */
  readonly labels?: Partial<Record<EmbedLabel, string>>;
}

export interface EmbeddedSlideshow {
  readonly pictureCount: number;
  /** Index of the picture on screen; fires on each change. */
  onPicture(listener: (index: number) => void): () => void;
  /** Fires once: closed by the user (Esc, close button), by close(), or after an error. */
  onClose(listener: (reason: "user" | "host" | "error", lastIndex: number) => void): () => void;
  close(): void;
}

/** Composes input and plays it full screen in container; throws EmbedInputError on bad input. */
export function mountSlideshow(
  container: HTMLElement, input: EmbedInput, host: EmbedHost): EmbeddedSlideshow;
```

(The contract's own names say *picture*; honeycomb's UI says *photo*, through `labels`.)

Rules of the contract:

- **Validated at the border:** `mountSlideshow` throws `EmbedInputError` with path and value:
  1 to 5,000 pictures (the limit is measured in G1), sizes above 0, unique keys, faces inside
  0..1. A picture that does not load is skipped as in a server slideshow, and `onPicture`
  reports the next index; the end card counts the skipped ones.
- **No global side effects:** no service worker, no IndexedDB, network only through `host`, no
  global CSS (styles hang on one root class), keys only while the slideshow is open.
- **Versioning:** SemVer, the major is `EMBED_CONTRACT_VERSION`. honeycomb pins exactly
  (integrity in `package-lock.json`) and checks `contract === 1` at mount. A change of
  glissando's internal `Slideshow` JSON (version 9 today) does not break the contract.
- **Contract tests in glissando:** fixtures `docs/dev/embed/fixtures/*.json` (input → slide
  order, sum of durations, face → Ken Burns target) in Vitest, and a browser test that mounts
  with a fake `openPicture` and checks order, skipping and closing.
- **Distribution:** a tarball attached to the GitHub release, entered by URL with its integrity
  in the lock file (decision E2).

### What honeycomb hands over

- A **snapshot of the shown photos in the shown order**, exactly what the loupe takes when it
  opens (LOUPE-001.22); with a selection, only the selection; from the loupe, from the shown
  photo to the end of the view, no wrap.
- Per photo the pair's shown file: the JPEG, else the RAW's preview. Size after orientation,
  `captureTime` as local wall time, key `fileId:mtime`.
- The image size is the smallest step of `api/v1/image` (256, 1024, 4096) that reaches the
  screen's long edge × device pixel ratio, at most 4096; `v=<mtime>` makes the answer immutable.
- `openPicture` fetches through `PictureSource.imageUrl` (ADR 0058) with the `AbortSignal`;
  a failure is logged (fail loud) and reaches the server log through ADR 0087.

## Contract 2 (later): `glissando-picture-feed/1`

```json
{
  "format": "glissando-picture-feed",
  "version": 1,
  "title": "Tuscany 2026 – picks",
  "revision": "c41f…",
  "pictures": [
    { "key": "k7Q2…", "width": 6000, "height": 4000, "capturedAt": "2026-06-03T18:21:07",
      "faces": [{ "x": 0.41, "y": 0.33, "w": 0.08, "h": 0.12 }] }
  ]
}
```

- Photos through `GET <feed>/pictures/<key>?size=1024|4096`, with ETag and 304, without EXIF
  (to be verified for the preview system).
- Keys are stable per feed and reveal no file id (HMAC of file id and the feed's secret).
- The token is a bearer right to exactly these photos, read only, preview size only; revocable,
  behind `#[AnonRateLimit]`, held only by glissando's server, never by a browser. The feed holds
  no paths and no file names.
- glissando owns the schema as its consumer; honeycomb keeps a frozen copy as a fixture and tests
  its answer against it.

## CSP needs

- **Worker:** the package ships the decode worker as a file, not as a `blob:` worker; honeycomb
  serves it from `js/`, where `worker-src 'self'` (`PageController::withHashWorkers`) already
  applies. H4 **measures** on a running Nextcloud 35 that it starts there.
- **Images:** `blob:` URLs, covered by Nextcloud's default `img-src 'self' data: blob:`.
- **Requests:** only `connect-src 'self'` to `/apps/honeycomb/api/v1/image`.
- **Music (phase 2):** `media-src blob:` if Nextcloud does not allow it already, or Web Audio
  through `fetch` under `connect-src 'self'`; measured, not assumed.
- **No WebAssembly:** the focus detection stays outside the player (ADR 0096 avoided WASM for
  the CSP).
- The feed (e) needs nothing in honeycomb's CSP; glissando stays same-origin.

## UI (step H1, see the mockup)

- **Entries (E3 proposal):** grid *More* (`⋯`) › *Slideshow* plays the view; the `ActionBar`
  with a selection shows *Slideshow* and plays only the selection; the loupe's title row has a
  *Slideshow from this photo* button left of *Fullscreen*. Key `Ctrl+Enter` (`⌘+Enter` on a
  Mac), Lightroom Classic's *Impromptu slideshow* key and free in KEYS-001; scope as `C` and
  `D`: the loupe's photo, else the selection, else the view.
- **Empty view:** the entry stays in place, disabled, with the reason *No photos in this view*
  (design concept §4.2); the key does nothing (§5.2).
- **Start card** (glissando's title card): folder name, *24 photos · about 2 min* (or *12
  selected photos*, *From IMG_2047 · 18 photos*), pace *Calm* / *Lively*, *Play*, *Close*.
- **Waiting for the first photo:** F1 on the stage, *Loading the first photo…*, never a toast
  (`ux/feedback-concept.md`).
- **Playing:** glissando's chrome on the dark stage (E4): title, *Photo 5 of 24*, *Previous*,
  *Pause*/*Play*, *Next*, *Close*, a thin progress line; the chrome hides after 3 s without
  input. `Space` pauses, `←`/`→` step, `Esc` closes. Ken Burns towards the face, a centred
  pan without; reduced motion leaves a crossfade only.
- **A photo that does not load** is skipped without a stop and without a toast; the end card
  says *Played 23 of 24 photos · 1 photo could not be loaded*. When none loads: *Could not load
  the photos. Nothing was changed. Try again.*
- **Return:** `Esc` or *Close* leaves the slideshow to the grid, view, filters and scroll as they
  were, the focus on the tile of the last shown photo, also when it started from the loupe.
- **Writes nothing:** no decision, no sidecar, no file.
- **Glossary (on sign-off):** *slideshow* – honeycomb's full-screen play of the shown photos
  through glissando's player; it changes nothing. Distinct from *slideshow folder*.

## Phases

Each step is one pull request under its repository's rules: test first as its own commit,
deterministic tests (Playwright `page.clock` or an injected scheduler), spec in the same pull
request, review by a fresh agent.

### glissando

| Step | Content | Acceptance |
|---|---|---|
| G1 | Measure the bundled size of export player and compose (gzip) and the dependency graph; ADR *embed library* with contract 1, distribution, versioning | ADR accepted, size documented |
| G2 | Facade `src/embed/`: validate `EmbedInput` → `buildStoredSlideshow` → `composeSlideshow` (faces → `focus{kind:subject}`), `mountSlideshow` over `createPagePlayer`, `onPicture`/`onClose`, label overrides | Vitest per error kind with path, fixtures for order, durations and Ken Burns target; browser test with a fake host; coverage gate; no import from `src/app` |
| G3 | Library build to `dist-embed/`: ESM, `.d.ts`, `decode-worker.js` as a file, `embed.css` under one root class, licence notes | build test: exactly the facade exported, no `blob:` worker, no `serviceWorker`/`indexedDB` in the bundle |
| G4 | Release: release-please component `embed`, tarball on the release, `docs/dev/EMBED.md` with contract, example host and CSP needs | smoke test installs the tarball into a fixture project and mounts; 1.0.0 available |
| G5 | Music in the facade: `openSong`, playlist, beat and loudness analysis in the worker; WASM or limited formats | 1.1.0 |
| G6 | Video export `glissando-embed/video`: `renderVideo(input, host, preset, onProgress, signal) → Blob` | 1.2.0 |
| G7 | `.glissando` writer: `writeGlissandoFile(input, host) → Blob` | fixture opens with `openGlissandoFile`; 1.3.0 |
| G8 | ADR *feed as a third origin*: union `immich \| feed` in the server document, format version and migration, focus by origin | old documents open unchanged |
| G9 | Feed proxy: feed URL and token only on the server, Caddy route `/feed/<id>/pictures/<key>` through `forward_auth`, allowlist, token redacted in logs | route test against a fake feed: the token never reaches the browser |
| G10 | Feed in the app: server slideshow and photo frame from a feed | e2e with a fake feed; specs updated |

### honeycomb

| Step | Content | Acceptance |
|---|---|---|
| H1 | Mockup (ADR 0003): entries in *More*, `ActionBar` and loupe; start card; playing; return to the photo; disabled entry with its reason; feedback per `ux/feedback-concept.md`; this concept | **owner signs off the mockup** and E3 |
| H2 | ADR *glissando-embed as a dependency* (rule 6) and spec `docs/dev/specs/slideshow/SLIDESHOW-001` with the criteria below; glossary *slideshow*; key in KEYS-001 | `scripts/specs.sh` green, merged |
| H3 | Input builder `src/logic/slideshow-input.ts` (pure TS): shown photos + sort + selection + start photo → `EmbedInput`; pair file, size after orientation, local wall time, key `fileId:mtime`, size step by screen | Vitest 95/90: empty, one photo, RAW only, orientation 6/8, no capture time, selection inside the view, start in the middle, `2.10` vs `2.2` name sort, size step at 1024/4096 |
| H4 | Host adapter and UI `src/slideshow/`: dynamic import, `openPicture` through `PictureSource.imageUrl` with `AbortSignal`, logged failures, focus on return, worker file built along, CSP measured | component test with a faked embed; PHPUnit if the CSP changes; e2e (Chromium + WebKit): filter → slideshow → `image?fileId=` requests in the expected order (`page.clock`) → `Esc` → focus on the last photo; axe scan while open; screenshots in the PR |
| H5 | Faces: MWG faces (ADR 0096 reader) as `faces`, the first N up front, the rest in the background; none without a hit | a failed lookup plays on without faces and logs |
| H6 | Immich source: the same slideshow for an Immich view, `openPicture` through the Immich image proxy (`preview`) | Vitest for the adapter; e2e with the Immich stub (ADR 0069) |
| H7 | Music: an audio file picked from a Nextcloud folder; `GET api/v1/audio?fileId=` through `OCP\Files` (`audio/*` only, rights, rate limit); `openSong` | PHPUnit with the failure paths (foreign file, wrong MIME type, missing file); e2e |
| H8 | Save as a video or as `.glissando`: target picker (ADR 0065), upload through `OCP\Files` (conflict, quota, abort), progress with *Stop* | PHPUnit: quota, conflict, an abort leaves no partial file; e2e |
| H9 | ADR *feed for glissando* with migration and schema fixture (rule 11) for `honeycomb_feeds` and `honeycomb_feed_pictures` | `SchemaUpgradeTest`, release fixture |
| H10 | Feed routes: `#[PublicPage]` `GET feed/{token}` and `…/pictures/{key}`, `#[AnonRateLimit]`, constant-time token compare, image through the preview system without EXIF, a revoked feed answers 404 | PHPUnit for wrong, revoked and foreign token, key outside the feed, deleted or moved file, lost rights; contract test against the frozen fixture; security review by a fresh agent |
| H11 | UI *Send to glissando…* with its list and *Turn off*; glissando's address as a user or admin setting; *Open in glissando* (c) | Vitest and e2e: create, revoke, list |

## Acceptance criteria for SLIDESHOW-001 (H2, H4)

1. *Slideshow* plays exactly the photos the grid shows, in its order. With a selection it plays
   only the selection.
2. From the loupe the slideshow starts at the shown photo and plays the rest of the view to its
   end, without starting over (as the loupe).
3. In an empty view the entry is disabled and names the reason.
4. A photo that does not load is skipped. The end card says how many could not be loaded; the
   reason reaches the server log through the browser error report (ADR 0087).
5. `Esc` or *Close* returns to the grid with the focus on the last shown photo; view, filters
   and scroll position stay as they were.
6. The slideshow changes no decision, no sidecar and no file.
7. Every image request goes to `/apps/honeycomb/api/v1/image` on the same origin; none goes to
   another host, which the e2e checks on the recorded requests.
8. The slideshow's bundle loads only at the first start; the page's initial bundle does not grow
   (build report in the PR).

## Risks and open points

- **Bundle size and coupling:** G1 measures. If `compose` pulls in app modules, they are
  decoupled first, in a step before G2.
- **CSP in Nextcloud 35:** H4 measures `worker-src` and `media-src` on a running instance.
- **WebGL in CI:** the player falls back to DOM; the e2e checks order and requests, not pixels;
  the screenshots in the PR are the visual proof.
- **RAW-only photos:** quality depends on Nextcloud's preview provider; step 4096 is only as good
  as it is.
- **Taking it elsewhere** (a relative's TV): until (e) exists, through (f), a `.glissando` file
  in Nextcloud, or a saved MP4.

## Decisions

| # | Question | Decision |
|---|---|---|
| E1 | Which way | (b) the embedded library now, the feed (e) later (owner 2026-12-20) |
| E2 | Distribution of `glissando-embed` | release tarball, pinned with its integrity in `package-lock.json` (owner 2026-12-20) |
| E3 | Entries, words and key in honeycomb | **proposal, awaiting sign-off with the mockup:** *Slideshow* in *More*, in the `ActionBar` with a selection, *Slideshow from this photo* in the loupe's title row; key `Ctrl+Enter`; disabled reason *No photos in this view*; glossary term *slideshow* |
| E4 | Look of the controls | glissando's player chrome on the dark stage, its words overridden to honeycomb's through `labels` (owner 2026-12-20) |
