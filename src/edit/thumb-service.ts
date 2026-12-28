// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Slot } from '../logic/edit/thumb-queue.ts'
import type { GridTier, ImageUrlFor } from '../logic/image-tiers.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { LoadQueue, QueuedLoad } from '../logic/load-queue.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { Picture } from '../logic/pairing.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'
import type { PhotoSources } from './photo-source.ts'
import type { RenderThumb } from './tile-renderer.ts'

import { orientedSize } from '../logic/edit/geometry.ts'
import { PIPELINE_VERSION } from '../logic/edit/pipeline-version.ts'
import { frameOf } from '../logic/edit/reference.ts'
import { createThumbCache } from '../logic/edit/thumb-cache.ts'
import { sourceTier, thumbKey, thumbSize } from '../logic/edit/thumb-key.ts'
import { createThumbQueue } from '../logic/edit/thumb-queue.ts'
import { GRID_TIERS, imageMember, loadPriority, tierSource } from '../logic/image-tiers.ts'
import { isListingPicture } from '../logic/listing.ts'
import { inOrientation } from '../logic/xmp/edit-merge.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'
import { croppedPixels } from './edit-painter.ts'
import { releaseSource } from './photo-source.ts'

/** The edited thumbnail of a picture at a tier: its key and what draws it. */
export interface ThumbJob {
	readonly key: string
	readonly picture: Picture<SourceEntry>
	/** The edit, its crop on the photo as shown now. */
	readonly edit: EditWrite & { readonly settings: NonNullable<EditWrite['settings']> }
	/** The tier a tile of this size shows of an unedited photo. */
	readonly tier: GridTier
	/** The preview it is drawn from. */
	readonly sourceUrl: string
	/** The unedited preview, for a browser that cannot draw. */
	readonly plainUrl: string
	/** The width and height of the part the crop keeps. */
	readonly shape: Size
}

/** Why there is no thumbnail: its preview did not load, or this browser could not draw it. */
export const THUMB_FAILURE = { LOAD: 'load', DRAW: 'draw' } as const

/** How a render ended: the picture, held for who asked, or why there is none. */
export type ThumbOutcome = { readonly url: string } | { readonly failed: typeof THUMB_FAILURE[keyof typeof THUMB_FAILURE] }

/** A render on its way. */
export interface ThumbRequest {
	/** Moves it before or behind the others. */
	prioritise(visible: boolean): void
	/** Leaves the queue; nothing is reported any more. */
	cancel(): void
}

/** The page's edited thumbnails: one cache, one queue, one renderer (EDIT-007). */
export interface ThumbService {
	/** The thumbnail of the edit; null for an edit without settings and a photo no folder lists. */
	jobOf(picture: Picture<SourceEntry>, edit: EditWrite, tier: GridTier): ThumbJob | null
	/** The URL of a finished thumbnail, which stays valid until it is released; null when it has to be drawn. */
	hold(key: string): string | null
	release(key: string): void
	/** Draws a thumbnail that `hold` does not know. */
	request(job: ThumbJob, visible: boolean, settled: (outcome: ThumbOutcome) => void): ThumbRequest
}

/** What the service draws with; a test replaces the browser's part. */
interface ThumbSeams {
	readonly photos: Pick<PhotoSources, 'orientationOf' | 'load'>
	readonly imageUrl: ImageUrlFor
	/** The page's image loads, which a thumbnail's source shares with the plain tiles. */
	readonly loads: LoadQueue
	readonly renderThumb: RenderThumb
	readonly slot?: Slot
	readonly maxBytes?: number
	readonly createUrl?: (blob: Blob) => string
	readonly revokeUrl?: (url: string) => void
}

/** A finished thumbnail. */
interface Thumb {
	readonly key: string
	readonly url: string
	readonly bytes: number
}

/** Who waits for one thumbnail. */
interface Asker {
	visible: boolean
	readonly settled: (outcome: ThumbOutcome) => void
}

/** A thumbnail on its way, with its source's load while that runs. */
interface Pending {
	readonly job: ThumbJob
	readonly askers: Set<Asker>
	load: QueuedLoad | null
}

/** Until a RAW is developed every photo is drawn from its rendered file. */
const SOURCE_PART = 'rendered'
const MAX_BYTES = 64 * 1024 * 1024
const nextFrame: Slot = (run) => void requestAnimationFrame(() => run())
const isVisible = ({ askers }: Pending) => [...askers].some(({ visible }) => visible)

/** The service over the page's loads and its one renderer. */
export function createThumbService({ photos, imageUrl, loads, renderThumb, slot = nextFrame, maxBytes = MAX_BYTES, createUrl = (blob) => URL.createObjectURL(blob), revokeUrl = (url) => URL.revokeObjectURL(url) }: ThumbSeams): ThumbService {
	const cache = createThumbCache<Thumb>(maxBytes)
	const held = new Map<string, { readonly thumb: Thumb, readonly holders: number }>()
	const pending = new Map<string, Pending>()
	const queue = createThumbQueue(draw, slot)

	/** Loads the source, which the page's loads have fetched, and draws it. */
	async function draw({ key, picture, edit, sourceUrl, tier }: ThumbJob): Promise<Thumb> {
		const source = await photos.load(picture, sourceUrl, edit.orientation)
		try {
			const blob = await renderThumb(source, edit.settings, thumbSize(croppedPixels(source, edit.settings), source, tier))
			return { key, url: createUrl(blob), bytes: blob.size }
		} finally {
			releaseSource(source)
		}
	}

	const known = (key: string) => cache.get(key) ?? held.get(key)?.thumb ?? null

	/** Counts more holders of a thumbnail. */
	function addHolders(thumb: Thumb, more: number) {
		if (more > 0) {
			held.set(thumb.key, { thumb, holders: (held.get(thumb.key)?.holders ?? 0) + more })
		}
	}

	/** Frees a thumbnail that left the cache, unless one still shows it. */
	function drop(thumb: Thumb) {
		if (held.get(thumb.key)?.thumb !== thumb) {
			revokeUrl(thumb.url)
		}
	}

	/** Reports the outcome to everyone who still waits. */
	function finish(each: Pending, outcome: ThumbOutcome) {
		if (pending.get(each.job.key) === each) {
			pending.delete(each.job.key)
		}
		each.askers.forEach(({ settled }) => settled(outcome))
	}

	/** Keeps a thumbnail and gives it to everyone who waits. */
	function deliver(each: Pending, thumb: Thumb) {
		addHolders(thumb, each.askers.size)
		if (cache.get(thumb.key) !== thumb) {
			cache.put(thumb.key, thumb).forEach(drop)
		}
		finish(each, { url: thumb.url })
	}

	/** Queues the render once the source is there. */
	async function render(each: Pending) {
		const { job } = each
		try {
			const thumb = known(job.key) ?? await queue.request(job.key, job, isVisible(each))
			if (thumb !== null) {
				deliver(each, thumb)
			}
		} catch (error) {
			logger.warn('Could not draw an edited thumbnail; the unedited preview shows', { error })
			finish(each, { failed: THUMB_FAILURE.DRAW })
		}
	}

	/** Starts a thumbnail nobody waits for yet. */
	function start(job: ThumbJob, asker: Asker): Pending {
		const each: Pending = { job, askers: new Set([asker]), load: null }
		pending.set(job.key, each)
		each.load = loads.enqueue(job.sourceUrl, loadPriority(asker.visible, false), (loaded) => {
			each.load = null
			if (loaded) {
				fireAndLog(render(each), 'draw an edited thumbnail')
			} else {
				finish(each, { failed: THUMB_FAILURE.LOAD })
			}
		})
		return each
	}

	/** Tells the load or the render whether anyone sees the thumbnail. */
	function prioritise(each: Pending) {
		if (each.load !== null) {
			each.load.prioritise(loadPriority(isVisible(each), false))
		} else {
			fireAndLog(queue.request(each.job.key, each.job, isVisible(each)), 'move an edited thumbnail in the queue')
		}
	}

	return {
		jobOf: (picture, edit, tier) => {
			if (edit.settings === null || !isListingPicture(picture)) {
				return null
			}
			const member = imageMember(picture)
			const shown = inOrientation(edit, photos.orientationOf(picture))
			const settings = shown.settings ?? edit.settings
			const size = orientedSize(shown.size, shown.orientation)
			const { w, h } = frameOf(settings.crop, size)
			return {
				key: thumbKey({ fileId: member.fileId, etag: member.etag, edit: shown, orientation: shown.orientation, tier, pipelineVersion: PIPELINE_VERSION, sourcePart: SOURCE_PART }),
				picture,
				edit: { ...shown, settings },
				tier,
				sourceUrl: tierSource(member, sourceTier(size, settings.crop, tier, GRID_TIERS), imageUrl),
				plainUrl: tierSource(member, tier, imageUrl),
				shape: { width: w, height: h },
			}
		},
		hold: (key) => {
			const thumb = known(key)
			if (thumb === null) {
				return null
			}
			addHolders(thumb, 1)
			return thumb.url
		},
		release: (key) => {
			const entry = held.get(key)
			if (entry === undefined) {
				return
			}
			held.delete(key)
			addHolders(entry.thumb, entry.holders - 1)
			if (entry.holders === 1 && cache.get(key) !== entry.thumb) {
				revokeUrl(entry.thumb.url)
			}
		},
		request: (job, visible, settled) => {
			const asker: Asker = { visible, settled }
			const running = pending.get(job.key)
			const each = running ?? start(job, asker)
			if (running !== undefined) {
				running.askers.add(asker)
				prioritise(running)
			}
			return {
				prioritise: (next) => {
					asker.visible = next
					if (each.askers.has(asker) && pending.get(job.key) === each) {
						prioritise(each)
					}
				},
				cancel: () => {
					each.askers.delete(asker)
					if (each.askers.size === 0 && pending.get(job.key) === each) {
						pending.delete(job.key)
						each.load?.cancel()
						queue.cancel(job.key)
					}
				},
			}
		},
	}
}
