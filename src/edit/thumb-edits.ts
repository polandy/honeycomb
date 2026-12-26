// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { InjectionKey } from 'vue'
import type { DuplicateCopy } from '../logic/duplicates.ts'
import type { ListingEntry, SourceEntry } from '../logic/listing.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { Picture } from '../logic/pairing.ts'
import type { XmpCacheRow } from '../logic/xmp-cache.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'
import type { EditContext } from './edit-context.ts'

import { inject, shallowRef, watch } from 'vue'
import { etagVersion, leadFile } from '../logic/duplicates.ts'
import { editOfCache } from '../logic/edit/cached-edit.ts'
import { isNeutral } from '../logic/edit/schema.ts'
import { inOrientation } from '../logic/xmp/edit-merge.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'
import { lookupXmpCache } from '../sidecars/xmp-cache-api.ts'
import { useEditContext } from './edit-context.ts'

/** The edit a small picture shows; its `edit` is null while it is known to exist but not read yet. */
interface ThumbEdit {
	readonly picture: Picture<SourceEntry>
	readonly edit: EditWrite | null
}

/** A photo a server answer names, which is not in the open folder. */
export interface ThumbPhoto {
	readonly fileId: number
	/** The sidecars whose cache rows may hold its edit; none means unedited. */
	readonly sidecarIds: readonly number[]
	/** Its folder below the user's root, listed only for the orientation of a cropped edit. */
	readonly folder: string
	/** The photo file's ETag, or `mtime`, which versions its preview. */
	readonly etag?: string | undefined
	readonly mtime?: number | undefined
	/** A new value reads the edit again, for a view that stays mounted. */
	readonly version?: number | undefined
}

/** The file role and cache row kind of a sidecar, and the state of a row that was read. */
const SIDECAR = 'sidecar'
const READ = 'read'

/** A photo with the sidecars it is read by, which are read anew when they change. */
const askedAs = ({ fileId, sidecarIds, version }: ThumbPhoto) => `${fileId}:${sidecarIds.join('+')}@${version ?? 0}`

/** The photo a duplicate copy shows, with the sidecars among its files. */
export function copyPhoto(copy: DuplicateCopy): ThumbPhoto | null {
	const lead = leadFile(copy)
	return lead === null ? null : { fileId: lead.fileId, etag: lead.etag, folder: copy.folder, sidecarIds: copy.files.filter(({ role }) => role === SIDECAR).map(({ fileId }) => fileId) }
}

/** Where the cache rows come from; a test replaces it. */
export const XMP_LOOKUP: InjectionKey<typeof lookupXmpCache> = Symbol('honeycomb xmp lookup')

const RENDERED = { kind: 'rendered' } as const
/** The orientation in which a photo shows as it is stored. */
const AS_STORED = 1
/** Any photo size, to tell what an edit sets before the photo's own is read. */
const ANY_SIZE: Size = { width: 10_000, height: 10_000 }
/** How many previews are read for their size at a time, beside the page's image loads. */
const SIZE_READS = 4

/** The ids asked for in one tick, answered by one request (the lookup chunks them). */
interface Batch {
	readonly ids: number[]
	readonly rows: Promise<readonly XmpCacheRow[]>
}

const batches = new WeakMap<EditContext, Batch>()

/** The rows of the ids, asked together with everyone who asks in this tick. */
function rowsOf(context: EditContext, lookup: typeof lookupXmpCache, ids: readonly number[]): Promise<readonly XmpCacheRow[]> {
	let batch = batches.get(context)
	if (batch === undefined) {
		const wanted: number[] = []
		batch = {
			ids: wanted,
			rows: Promise.resolve().then(() => {
				batches.delete(context)
				return lookup([...new Set(wanted)])
			}),
		}
		batches.set(context, batch)
	}
	batch.ids.push(...ids)
	return batch.rows
}

/** Runs at most `limit` of the tasks given to it at a time. */
function limiter(limit: number) {
	let running = 0
	const waiting: (() => void)[] = []
	return async <T>(task: () => Promise<T>): Promise<T> => {
		if (running < limit) {
			running++
		} else {
			await new Promise<void>((start) => waiting.push(start))
		}
		try {
			return await task()
		} finally {
			const next = waiting.shift()
			if (next === undefined) {
				running--
			} else {
				next()
			}
		}
	}
}

const sizeReads = new WeakMap<EditContext, ReturnType<typeof limiter>>()

/** The size of a picture, read in turn with all the others of the page. */
function sizeInTurn(context: EditContext, picture: Picture<SourceEntry>): Promise<Size> {
	const inTurn = sizeReads.get(context) ?? limiter(SIZE_READS)
	sizeReads.set(context, inTurn)
	return inTurn(() => context.photos.sizeOf(picture))
}

/** The picture a photo of an answer is shown as: its size is read from its preview. */
function pictureOf({ fileId, etag, mtime, folder }: ThumbPhoto): Picture<SourceEntry> {
	const listed: SourceEntry & { readonly etag: string } = {
		fileId,
		path: folder,
		etag: etag ?? String(mtime ?? 0),
		mtime: mtime ?? etagVersion(etag ?? ''),
		mime: '',
		width: null,
		height: null,
		orientation: null,
		captureTime: null,
		camera: null,
		flag: null,
		keepRaw: null,
		flagUpdated: null,
	}
	return { folder, baseName: String(fileId), ambiguous: false, raw: null, rendered: listed, sidecars: [] }
}

/** Tells how a small picture of a listed photo shows: with its edit, or null for the plain preview; always null on a page without editing. */
export function useThumbEdits(): (picture: Picture<SourceEntry>) => ThumbEdit | null {
	const context = useEditContext()
	return (picture) => {
		if (context === null) {
			return null
		}
		const edit = context.edits.editOf(picture)
		return edit !== null || context.edits.isExpected(picture) ? { picture, edit } : null
	}
}

/** The same for photos of a server answer, read from the XMP cache by their sidecar ids in one request. */
export function useCachedThumbs(photos: () => readonly ThumbPhoto[]): (fileId: number) => ThumbEdit | null {
	const context = useEditContext()
	const lookup = inject(XMP_LOOKUP, lookupXmpCache)
	const found = shallowRef<ReadonlyMap<number, ThumbEdit>>(new Map())
	/** What each photo's edit was last asked by; an answer for anything older is dropped. */
	const asked = new Map<number, string>()
	const listings = new Map<string, Promise<readonly ListingEntry[]>>()

	/** Shows the thumbnail of the photo, or lets it be plain again. */
	function show(fileId: number, thumb: ThumbEdit | null) {
		const next = new Map(found.value)
		if (thumb === null) {
			next.delete(fileId)
		} else {
			next.set(fileId, thumb)
		}
		found.value = next
	}

	/** Whether the photo is still shown by these sidecars. */
	const isCurrent = (photo: ThumbPhoto) => asked.get(photo.fileId) === askedAs(photo)

	/** Lets the photo be plain and forgets what it was asked by. */
	function forget({ fileId }: ThumbPhoto) {
		asked.delete(fileId)
		show(fileId, null)
	}

	/** The listed photo, which states the orientation and size a crop is read on. */
	async function listed(app: EditContext['app'], { fileId, folder, version }: ThumbPhoto) {
		const path = `/${folder.replace(/^\//, '')}`
		const key = `${version ?? 0}:${path}`
		const listing = listings.get(key) ?? app.listEntries(path, false).then(({ entries }) => entries)
		listings.set(key, listing)
		const entry = (await listing).find((each) => each.fileId === fileId)
		if (entry === undefined) {
			throw new Error(`The listing of "${path}" has no file ${fileId}`)
		}
		return entry
	}

	/** Reads the edit of one photo from its row. */
	async function read(editing: EditContext, photo: ThumbPhoto, text: string) {
		const stated = editOfCache(text, ANY_SIZE, RENDERED)
		if (stated === null || isNeutral(stated.settings, RENDERED)) {
			return
		}
		let picture = pictureOf(photo)
		if (!isCurrent(photo)) {
			return
		}
		show(photo.fileId, { picture, edit: null })
		let size = await sizeInTurn(editing, picture)
		let parsed = editOfCache(text, size, RENDERED)
		if (parsed !== null && parsed.settings.crop !== null) {
			const entry = await listed(editing.app, photo)
			picture = { ...picture, rendered: entry, sidecars: [] }
			size = await sizeInTurn(editing, picture)
			parsed = editOfCache(text, size, RENDERED)
		}
		const edit = parsed === null ? null : inOrientation({ settings: parsed.settings, size, source: RENDERED, orientation: AS_STORED }, editing.photos.orientationOf(picture))
		if (isCurrent(photo)) {
			show(photo.fileId, edit === null ? null : { picture, edit })
		}
	}

	/** Reads the edits of the photos, each of which stays plain where its read fails. */
	async function load(editing: EditContext, wanted: readonly ThumbPhoto[]) {
		let rows: readonly XmpCacheRow[]
		try {
			rows = await rowsOf(editing, lookup, wanted.flatMap(({ sidecarIds }) => sidecarIds))
		} catch (error) {
			wanted.filter(isCurrent).forEach(forget)
			logger.warn('Could not read the edits of thumbnails; they show the photos without them', { error })
			return
		}
		const byId = new Map(rows.map((row) => [row.fileId, row]))
		await Promise.all(wanted.filter(isCurrent).map(async (photo) => {
			show(photo.fileId, null)
			const text = photo.sidecarIds.map((id) => byId.get(id)).find((row) => row?.kind === SIDECAR && row.state === READ && row.edit !== null)?.edit
			if (text === null || text === undefined) {
				return
			}
			try {
				await read(editing, photo, text)
			} catch (error) {
				logger.warn('Could not read the edit of a thumbnail; it shows the photo without it', { error })
				if (isCurrent(photo)) {
					show(photo.fileId, null)
				}
			}
		}))
	}

	watch(() => photos().map(askedAs).join(), () => {
		if (context === null) {
			return
		}
		photos().filter((photo) => photo.sidecarIds.length === 0 && asked.has(photo.fileId)).forEach(forget)
		const wanted = photos().filter((photo) => photo.sidecarIds.length > 0 && !isCurrent(photo))
		if (wanted.length === 0) {
			return
		}
		wanted.forEach((photo) => asked.set(photo.fileId, askedAs(photo)))
		fireAndLog(load(context, wanted), 'read the edits of thumbnails')
	}, { immediate: true })

	return (fileId) => found.value.get(fileId) ?? null
}
