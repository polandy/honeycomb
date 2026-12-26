// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditContext, EditSaved } from '../../../src/edit/edit-context.ts'
import type { EditPainter } from '../../../src/edit/edit-painter.ts'
import type { EditSource } from '../../../src/edit/edit-source.ts'
import type { PhotoSources } from '../../../src/edit/photo-source.ts'
import type { RenderThumb } from '../../../src/edit/tile-renderer.ts'
import type { RenderLimit } from '../../../src/logic/edit/export-size.ts'
import type { Crop, EditSettings } from '../../../src/logic/edit/schema.ts'
import type { ImageStats } from '../../../src/logic/edit/stats.ts'
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Size } from '../../../src/logic/loupe-zoom.ts'
import type { PairingSettings, Picture } from '../../../src/logic/pairing.ts'
import type { SidecarFailure, SidecarFailureReason } from '../../../src/logic/sidecar-sync.ts'
import type { EditStep } from '../../../src/logic/undo.ts'
import type { EditWrite } from '../../../src/logic/xmp/edit-merge.ts'
import type { ViewStateApi } from '../../../src/settings/view-state-flow.ts'
import type { ToastAction } from '../../../src/shared/toast.ts'

import { shallowRef } from 'vue'
import { useEditClipboard } from '../../../src/edit/edit-clipboard.ts'
import { useLastExportFolder } from '../../../src/edit/export-folder.ts'
import { useExportJob } from '../../../src/edit/export-job.ts'
import { usePasteJob } from '../../../src/edit/paste-job.ts'
import { usePictureEdits } from '../../../src/edit/picture-edits.ts'
import { createThumbService } from '../../../src/edit/thumb-service.ts'
import { buildAux } from '../../../src/logic/edit/aux.ts'
import { imageStats } from '../../../src/logic/edit/stats.ts'
import { imageMember } from '../../../src/logic/image-tiers.ts'
import { createLoadQueue } from '../../../src/logic/load-queue.ts'
import { DEFAULT_PAIRING_SETTINGS } from '../../../src/logic/pairing.ts'
import { useInfoOverlay } from '../../../src/loupe/use-info-overlay.ts'
import { listingEntry, pictureOf } from '../logic/listing-entries.ts'

export const SIZE: Size = { width: 600, height: 400 }

/** The limit of a device whose largest canvas is a square of the edge. */
export const squareLimit = (edge: number): RenderLimit => ({ edge, area: edge ** 2 })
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
	/** The previews fetched for thumbnails, the settings rendered, and the blob URLs made and revoked. */
	readonly fetched: string[]
	readonly thumbs: (number | undefined)[]
	readonly urls: string[]
	readonly revoked: string[]
	/** How often the loupe said that edits cannot be shown. */
	readonly notShown: string[]
	/** The steps put into effect, and whether each was taken back. */
	readonly effects: (readonly [EditStep, boolean])[]
	/** What the paste and the export job announced and said. */
	readonly announced: string[]
	readonly jobSaid: string[]
	/** The errors that stay until they are closed, each with its action. */
	readonly errors: { readonly text: string, readonly action: ToastAction | null }[]
}

export type FakeThumbs = {
	readonly fetch?: (url: string) => Promise<void>
	readonly render?: RenderThumb
	readonly slot?: (run: () => void) => void
	readonly maxBytes?: number
	/** The orientation the photos show in, read on each use. */
	readonly orientationOf?: () => number
}

/** A thumbnail service over fakes: every blob holds 100 bytes unless `render` says otherwise. */
export function fakeThumbs(calls: Pick<EditCalls, 'fetched' | 'thumbs' | 'urls' | 'revoked'>, photos: Pick<PhotoSources, 'orientationOf' | 'load'>, { fetch = async () => undefined, render = async () => new Blob(['x'.repeat(100)]), slot = (run) => run(), maxBytes }: FakeThumbs = {}) {
	return createThumbService({
		photos,
		imageUrl: (fileId, size) => `/${fileId}/${size}`,
		loads: createLoadQueue(async (url) => {
			calls.fetched.push(url)
			await fetch(url)
		}, 6),
		renderThumb: async (source, settings, size) => {
			calls.thumbs.push(settings.values.exposure)
			return render(source, settings, size)
		},
		slot,
		...(maxBytes === undefined ? {} : { maxBytes }),
		createUrl: () => {
			calls.urls.push(`blob:${calls.urls.length + 1}`)
			return calls.urls.at(-1)!
		},
		revokeUrl: (url) => void calls.revoked.push(url),
	})
}

/** An edit context over fakes: `stored` holds each picture's saved settings, `write` and `load` may be replaced. */
export function fakeEditContext({ stored = new Map(), write, traces = () => new Map(), load, read, orientation = 1, painter: ownPainter, thumbs = {}, stated = new Map(), viewState = {}, saveViewState = async () => undefined, pairing = DEFAULT_PAIRING_SETTINGS, subfolders = {}, exportSeams = {} }: {
	stored?: Map<number, EditSettings>
	write?: (changes: readonly { readonly picture: Picture<ListingEntry>, readonly edit: EditWrite, readonly orientation?: number }[]) => Promise<readonly SidecarFailure[]>
	/** What the write with that number, from 1, did to the sidecars. */
	traces?: (write: number) => EditSaved['traces']
	load?: (picture: string, tier: string) => Promise<EditSource>
	read?: (picture: Picture<ListingEntry>) => Promise<{ readonly edit: EditWrite, readonly foreign?: readonly string[] } | { readonly failed: SidecarFailureReason }>
	orientation?: number
	/** Draws in place of the fake, which takes every photo. */
	painter?: EditPainter
	thumbs?: FakeThumbs
	/** The edits the cache states, by file id. */
	stated?: Map<number, EditWrite>
	/** The view state the server holds, and what a save of it does. */
	viewState?: unknown
	saveViewState?: ViewStateApi['saveViewState']
	/** The user's pairing settings. */
	pairing?: PairingSettings
	/** The names of the folders in a folder. */
	subfolders?: Readonly<Record<string, readonly string[]>>
	/** The photo's part, the server and the page of the export job. */
	exportSeams?: Omit<Parameters<typeof useExportJob>[0], 'context' | 'announce' | 'say'>
} = {}) {
	const calls: EditCalls = { writes: [], reads: [], loads: [], closed: [], painted: [], measured: [], fetched: [], thumbs: [], urls: [], revoked: [], notShown: [], effects: [], announced: [], jobSaid: [], errors: [] }
	const idOf = (picture: Picture<{ fileId: string | number }>) => Number(imageMember(picture).fileId)
	const readStored: EditContext['read'] = async (picture) => {
		calls.reads.push(picture.baseName)
		const answer = read === undefined ? { edit: writeOf(stored.get(idOf(picture)) ?? null, orientation) } : await read(picture)
		return 'failed' in answer ? answer : { foreign: [], ...answer }
	}
	const photos: PhotoSources = {
		orientationOf: () => thumbs.orientationOf?.() ?? orientation,
		sizeOf: async () => SIZE,
		urlOf: (picture, tier) => `${picture.baseName}/${tier}`,
		fullUrlOf: (picture) => `${picture.baseName}/full`,
		load: async (picture, url) => {
			calls.loads.push(url)
			return load === undefined ? sourceNamed(url, calls.closed) : load(picture.baseName, url)
		},
	}
	const painter: EditPainter = ownPainter ?? {
		accepts: () => true,
		prepare: async () => undefined,
		pixels: () => ({ width: 600, height: 400, data: new Uint8ClampedArray(600 * 400 * 4) }),
		paint: (target, _source, settings) => {
			calls.painted.push(JSON.stringify(settings))
			return Object.assign(target, { width: 600, height: 400 })
		},
		measure: (_source, settings) => {
			calls.measured.push(settings.crop)
			return DARK_STATS
		},
	}
	const viewStateApi: ViewStateApi = { loadViewState: async () => viewState, saveViewState }
	const context: Omit<EditContext, 'pasteJob' | 'exportJob' | 'strips'> = {
		app: { flushWrites: async () => undefined, viewState: viewStateApi, pairing: () => pairing, listFolders: async (path) => (subfolders[path] ?? []).map((name) => ({ name, path: `${path === '/' ? '' : path}/${name}` })) as never, listEntries: async () => ({ entries: [] }) as never, reloadFolder: () => undefined, createFolder: async (_parent, name) => ({ name, path: name }) },
		edits: usePictureEdits({ read: async (picture) => {
			const answer = await readStored(picture)
			return 'edit' in answer ? { ...answer.edit, foreign: answer.foreign ?? [] } : null
		}, statedOf: (picture) => {
			const edit = stated.get(idOf(picture)) ?? null
			return edit !== null || stored.has(idOf(picture)) ? { text: JSON.stringify(edit?.settings ?? 'stored'), edit } : null
		} }),
		photos,
		painter,
		canvasLimit: () => squareLimit(8192),
		thumbs: fakeThumbs(calls, photos, thumbs),
		clipboard: useEditClipboard(viewStateApi),
		exportFolder: useLastExportFolder(viewStateApi),
		infoOverlay: useInfoOverlay({ viewState: viewStateApi }),
		sayNotShown: () => void calls.notShown.push('said'),
		sayError: (text, action = null) => void calls.errors.push({ text, action }),
		read: readStored,
		write: async (changes) => {
			calls.writes.push(changes.map(({ picture, edit, orientation: turnedTo }) => ({ name: picture.baseName, settings: edit.settings, ...(turnedTo === undefined ? {} : { orientation: turnedTo }) })))
			const saved = traces(calls.writes.length)
			return { failed: write === undefined ? [] : await write(changes), traces: saved }
		},
		pending: shallowRef(0),
		flush: async () => undefined,
		effect: (step, back) => void calls.effects.push([step, back]),
		open: shallowRef(null),
		finishOpen: () => null,
	}
	const pasteJob = usePasteJob({ context, announce: (text) => void calls.announced.push(text), say: (text) => void calls.jobSaid.push(text) })
	const exportJob = useExportJob({ context, announce: (text) => void calls.announced.push(text), say: (text) => void calls.jobSaid.push(text), guardLeaving: () => undefined, ...exportSeams })
	return { context: { ...context, pasteJob, exportJob, strips: [pasteJob, exportJob] } satisfies EditContext as EditContext, calls }
}

/** Sidecars that hold what is written, per path; a path in `failing` refuses its write. A read answers the one written last. */
export function sidecarStore(initial: ReadonlyMap<string, EditWrite> = new Map()) {
	const held = new Map(initial)
	const failing = new Set<string>()
	return {
		held,
		failing,
		read: async (picture: Picture<ListingEntry>) => ({ edit: [...held].filter(([path]) => picture.sidecars.some((sidecar) => sidecar.path === path)).at(-1)?.[1] ?? writeOf(null) }),
		write: async (changes: readonly { readonly picture: Picture<ListingEntry>, readonly edit: EditWrite }[]) => changes.flatMap(({ picture, edit }) => picture.sidecars.flatMap(({ path }) => {
			if (failing.has(path)) {
				return [{ picture, path, reason: 'locked' as const }]
			}
			held.delete(path)
			held.set(path, edit)
			return []
		})),
		/** The exposure each sidecar of the picture holds, null without an edit. */
		exposures: (picture: Picture<ListingEntry>) => picture.sidecars.map(({ path }) => held.get(path)?.settings?.values.exposure ?? null),
	}
}
