// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { TileBadges } from '../components/tile-badges.ts'
import type { Decision } from '../logic/decision.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { ImageUrlFor } from '../logic/image-tiers.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { LoadQueue } from '../logic/load-queue.ts'
import type { Schedule } from '../logic/long-press.ts'
import type { Picture } from '../logic/pairing.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { Selection } from '../logic/selection.ts'
import type { Series } from '../logic/series.ts'
import type { GridSection } from '../logic/subtree-sections.ts'
import type { Tag } from '../logic/tag.ts'
import type { TrashMark } from '../logic/trash-mark.ts'
import type { Frame } from '../shared/auto-scroll-run.ts'
import type { ObserveSize } from '../shared/observe-size.ts'

/** Where a grid stands, by file id: the photo that holds its place, that photo's offset from the top and the focused photo. */
export type GridPlace = { readonly anchor: number, readonly offset: number, readonly focused: number } | null

/** What the photo grid is given. */
export interface PhotoGridProps {
	/** The pictures in the grid's order. */
	pictures: readonly Picture<SourceEntry>[]
	/** The folder set the group headers name their folders within; without one a header shows its folder as it is. */
	folderSet?: FolderSet | undefined
	groupByFolder: boolean
	/** The target tile size in CSS pixels. */
	tileSize: number
	observeSize?: ObserveSize
	imageUrl?: ImageUrlFor
	/** Resolves once the image at the URL is decoded, rejects if it cannot be. */
	loadImage?: (url: string) => Promise<void>
	/** The page's image requests, shared with the background work; without them the grid queues its own loads (GRID-001.31). */
	loads?: LoadQueue | undefined
	selecting?: boolean
	/** The selected pictures by grid key, the file id of the member the tile shows. */
	selection?: Selection
	decisionOf?: (picture: Picture<SourceEntry>) => Decision
	/** The picture's tags, counted on its tile. */
	tagsOf?: (picture: Picture<SourceEntry>) => readonly Tag[]
	/** A source's pills and label in place of the pair badge, null for a folder picture (IMMICH-002.37). */
	badgesOf?: (picture: Picture<SourceEntry>) => TileBadges | null
	/** Whether the user may not change the picture, so its tile carries the lock (GRID-001.20). */
	readOnly?: (picture: Picture<SourceEntry>) => boolean
	/** The picture's place in a running trash run, null outside one (GRID-001.32). */
	trashMarkOf?: (picture: Picture<SourceEntry>) => TrashMark | null
	/** Times the long-press and the tile info's delay. */
	schedule?: Schedule
	/** Times the auto-scroll of a drag selection. */
	frame?: Frame
	/** Every picture's series, offered or settled (SERIES-002.12). */
	seriesOf?: ReadonlyMap<Picture<SourceEntry>, Series<Picture<SourceEntry>>>
	/** The keys of the series the compare offers; the others are settled. */
	offeredSeries?: ReadonlySet<PictureId>
	/** The pictures of a series that may still change (SERIES-003.25). */
	openSeries?: ReadonlySet<Picture<SourceEntry>>
	/** Whether the series may still change because the stored ones are being read (SERIES-005.30). */
	busy?: boolean
	/** The picture whose sidecar writes still wait (XMP-003.28). */
	unsaved?: Picture<SourceEntry> | null
	/** The pictures a running move holds, which the tiles dim (MOVE-004.41). */
	inFlight?: ReadonlySet<Picture<SourceEntry>>
	/** Shows a name bar above each tile (GRID-004.4). */
	fileNames?: boolean
	/** Whether the pointer is coarse, so the name bar offers the ⓘ button (GRID-004.12). */
	touch?: boolean
	/** The sections of a large subtree in the grid's folder order, the listed ones' pictures in `pictures` (BROWSE-005). */
	sections?: readonly GridSection[] | null
	/** Whether photos that join between the shown ones leave the grid at its place (SEARCH-003.20). */
	keepsPlace?: boolean
}

/** What the photo grid emits. */
export type PhotoGridEmits = {
	'update:tileSize': [size: number]
	'update:selecting': [selecting: boolean]
	'update:selection': [selection: Selection]
	open: [index: number]
	compareSeries: [series: Series<Picture<SourceEntry>>, picture: Picture<SourceEntry>]
	/** The user scrolled the grid to `top`, of at most `max`; a scroll it made itself does not count. */
	scroll: [top: number, max: number]
	/** The index of the last tile rendered, one screen below the viewport, for paging (IMMICH-002.6). */
	shown: [last: number]
	/** The picture the grid's focus is on, whenever it changes. */
	focus: [picture: Picture<SourceEntry>]
	/** The folders of the sections not listed near the viewport, nearest first (BROWSE-005.2). */
	near: [folders: string[]]
	/** Try again on a section whose listing failed (BROWSE-005.8). */
	retrySection: [folder: string]
}
