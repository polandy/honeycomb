// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditContext } from '../../../src/edit/edit-context.ts'
import type { EditPainter } from '../../../src/edit/edit-painter.ts'
import type { EditSource } from '../../../src/edit/edit-source.ts'
import type { PhotoSources } from '../../../src/edit/photo-source.ts'
import type { Crop, EditSettings } from '../../../src/logic/edit/schema.ts'
import type { ImageStats } from '../../../src/logic/edit/stats.ts'
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Size } from '../../../src/logic/loupe-zoom.ts'
import type { Picture } from '../../../src/logic/pairing.ts'
import type { SidecarFailure, SidecarFailureReason } from '../../../src/logic/sidecar-sync.ts'
import type { EditWrite } from '../../../src/logic/xmp/edit-merge.ts'

import { shallowRef } from 'vue'
import { usePictureEdits } from '../../../src/edit/picture-edits.ts'
import { buildAux } from '../../../src/logic/edit/aux.ts'
import { imageStats } from '../../../src/logic/edit/stats.ts'
import { imageMember } from '../../../src/logic/image-tiers.ts'
import { listingEntry, pictureOf } from '../logic/listing-entries.ts'

export const SIZE: Size = { width: 600, height: 400 }
export const NO_CHANGE: EditSettings = { values: {}, grayscale: false, crop: null }

/** Settings with the exposure. */
export const exposed = (exposure: number): EditSettings => ({ values: { exposure }, grayscale: false, crop: null })
/** The write of the settings on an upright photo; null resets. */
export const writeOf = (settings: EditSettings | null, orientation = 1): EditWrite => ({ settings, size: SIZE, source: { kind: 'rendered' }, orientation })

/** A lone JPEG with a sidecar. */
export const photo = (id: number, fields: Partial<ListingEntry> = SIZE) => pictureOf(listingEntry(id, `/P/IMG_${id}.JPG`, fields), listingEntry(id + 100, `/P/IMG_${id}.JPG.xmp`))
/** A pair with a sidecar beside each member. */
export const pairOf = (id: number) => pictureOf(listingEntry(id, `/P/IMG_${id}.JPG`, SIZE), listingEntry(id + 1, `/P/IMG_${id}.CR3`, { mime: 'image/x-dcraw' }), listingEntry(id + 100, `/P/IMG_${id}.JPG.xmp`), listingEntry(id + 101, `/P/IMG_${id}.CR3.xmp`))
export const failureOf = (picture: Picture<ListingEntry>, reason: SidecarFailureReason, at = 0): SidecarFailure => ({ picture, reason, path: picture.sidecars[at]!.path })

/** A promise a test settles. */
export function deferred<T>() {
	let resolve: (value: T) => void = () => undefined
	let reject: (error: unknown) => void = () => undefined
	const promise = new Promise<T>((yes, no) => {
		resolve = yes
		reject = no
	})
	return { promise, resolve, reject }
}

/** A source whose pixels are a bitmap that records its close under the name. */
export function sourceNamed(name: string, closed: string[] = [], size: Size = SIZE): EditSource {
	const pixels: ImageBitmap = { width: 6, height: 4, close: () => void closed.push(name) }
	return { kind: 'rendered', ...size, pixels, aux: buildAux({ source: { kind: 'rendered' }, width: 1, height: 1, data: Float32Array.from([0.5, 0.5, 0.5]) }) }
}

/** The statistics of a dark picture with some tonal range, for which Auto moves sliders. */
export const DARK_STATS: ImageStats = imageStats({ source: { kind: 'rendered' }, width: 4, height: 1, data: Float32Array.from([0.05, 0.05, 0.05, 0.1, 0.12, 0.1, 0.2, 0.2, 0.22, 0.3, 0.3, 0.3]) })

/** What the fake context recorded. */
export interface EditCalls {
	readonly writes: (readonly { readonly name: string, readonly settings: EditSettings | null, readonly orientation?: number }[])[]
	readonly reads: string[]
	readonly loads: string[]
	readonly closed: string[]
	readonly painted: string[]
	readonly measured: (Crop | null)[]
}

/** An edit context over fakes: `stored` holds each picture's saved settings, `write` and `load` may be replaced. */
export function fakeEditContext({ stored = new Map(), write, load, read, orientation = 1, painter: ownPainter }: {
	stored?: Map<number, EditSettings>
	write?: (changes: readonly { readonly picture: Picture<ListingEntry>, readonly edit: EditWrite, readonly orientation?: number }[]) => Promise<readonly SidecarFailure[]>
	load?: (picture: string, tier: string) => Promise<EditSource>
	read?: (picture: Picture<ListingEntry>) => Promise<{ readonly edit: EditWrite } | { readonly failed: SidecarFailureReason }>
	orientation?: number
	/** Draws in place of the fake, which takes every photo. */
	painter?: EditPainter
} = {}) {
	const calls: EditCalls = { writes: [], reads: [], loads: [], closed: [], painted: [], measured: [] }
	const idOf = (picture: Picture<{ fileId: string | number }>) => Number(imageMember(picture).fileId)
	const readStored: EditContext['read'] = async (picture) => {
		calls.reads.push(picture.baseName)
		return read === undefined ? { edit: writeOf(stored.get(idOf(picture)) ?? null, orientation) } : read(picture)
	}
	const photos: PhotoSources = {
		orientationOf: () => orientation,
		sizeOf: async () => SIZE,
		urlOf: (picture, tier) => `${picture.baseName}/${tier}`,
		load: async (picture, url) => {
			calls.loads.push(url)
			return load === undefined ? sourceNamed(url, calls.closed) : load(picture.baseName, url)
		},
	}
	const painter: EditPainter = ownPainter ?? {
		accepts: () => true,
		paint: (target, _source, settings) => {
			calls.painted.push(JSON.stringify(settings))
			return Object.assign(target, { width: 600, height: 400 })
		},
		measure: (_source, settings) => {
			calls.measured.push(settings.crop)
			return DARK_STATS
		},
	}
	const context: EditContext = {
		app: { flushWrites: async () => undefined, viewState: { loadViewState: async () => ({}), saveViewState: async () => undefined }, listFolders: async () => [], listEntries: async () => ({ entries: [] }) as never, reloadFolder: () => undefined, createFolder: async (_parent, name) => ({ name, path: name }) },
		edits: usePictureEdits({ read: async (picture) => {
			const answer = await readStored(picture)
			return 'edit' in answer ? answer.edit : null
		}, isStated: (picture) => stored.has(idOf(picture)) }),
		photos,
		painter,
		read: readStored,
		write: async (changes) => {
			calls.writes.push(changes.map(({ picture, edit, orientation: turnedTo }) => ({ name: picture.baseName, settings: edit.settings, ...(turnedTo === undefined ? {} : { orientation: turnedTo }) })))
			return write === undefined ? [] : write(changes)
		},
		pending: shallowRef(0),
		flush: async () => undefined,
		effect: () => undefined,
		open: shallowRef(null),
		finishOpen: () => null,
	}
	return { context, calls }
}
