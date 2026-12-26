// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RenderLimit } from '../logic/edit/export-size.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { EditSource } from './edit-source.ts'
import type { PhotoSources } from './photo-source.ts'

import axios from '@nextcloud/axios'
import { checkDownload, NothingToDownloadError } from '../api/download.ts'
import { videoUrl } from '../api/listing.ts'
import { isUnanswered } from '../logic/flag-settle.ts'
import { imageMember, isEmbeddedPreview } from '../logic/image-tiers.ts'
import { JPEG_TYPE } from './canvas-scale.ts'
import { releaseSource } from './photo-source.ts'
import { EditingUnavailableError } from './webgl-support.ts'

/** Why the photo to export is not there: no answer, a refusal, a file the browser does not open, or an original that may not be taken out. */
export const EXPORT_LOAD = { OFFLINE: 'offline', NOT_LOADED: 'not-loaded', NOT_DECODED: 'not-decoded', NO_DOWNLOAD: 'no-download' } as const
type ExportLoadReason = typeof EXPORT_LOAD[keyof typeof EXPORT_LOAD]

/** Thrown when the photo to export could not be loaded. */
export class ExportLoadError extends Error {
	constructor(readonly reason: ExportLoadReason, options?: ErrorOptions) {
		super(`The photo to export is ${reason}.`, options)
	}
}

/** Hears how many bytes have come, and of how many where the server says so. */
type OnProgress = (loaded: number, total: number | null) => void

/** The load's part of a request. */
interface LoadOptions {
	/** Stops the load. */
	readonly signal?: AbortSignal
	readonly onProgress?: OnProgress
}

/** What a load needs; a test replaces the browser's part. */
interface ExportSourceDeps extends LoadOptions {
	readonly photos: Pick<PhotoSources, 'orientationOf' | 'fullUrlOf' | 'load'>
	/** The largest canvas the device renders. */
	readonly limit?: RenderLimit
	/** Rejects when the original may not be downloaded, which WebDAV does not check. */
	readonly check?: (pictures: readonly (readonly number[])[]) => Promise<unknown>
	readonly fetchBytes?: (path: string, options: LoadOptions) => Promise<Uint8Array<ArrayBuffer>>
	readonly createUrl?: (blob: Blob) => string
	readonly revokeUrl?: (url: string) => void
}

/** The picture a copy is rendered from and the file its metadata comes from. */
interface ExportSource {
	readonly source: EditSource
	readonly original: Uint8Array
}

/** The bytes of a file of the user. */
async function fetchFile(path: string, { signal, onProgress }: LoadOptions): Promise<Uint8Array<ArrayBuffer>> {
	const { data } = await axios.get<ArrayBuffer>(videoUrl(path), {
		responseType: 'arraybuffer',
		...(signal === undefined ? {} : { signal }),
		onDownloadProgress: ({ loaded, total }) => onProgress?.(loaded, total ?? null),
	})
	return new Uint8Array(data)
}

/** Why the original did not come. */
function loadFailure(error: unknown): ExportLoadReason {
	if (error instanceof NothingToDownloadError) {
		return EXPORT_LOAD.NO_DOWNLOAD
	}
	return isUnanswered(error) ? EXPORT_LOAD.OFFLINE : EXPORT_LOAD.NOT_LOADED
}

/** Loads the largest picture there is: the original where the browser opens it, else Nextcloud's largest preview, with the original's own bytes; nothing of a photo whose original may not be downloaded (EDIT-008). */
export async function loadExportSource(picture: Picture<ListingEntry>, { photos, limit, signal, onProgress, check = checkDownload, fetchBytes = fetchFile, createUrl = (blob) => URL.createObjectURL(blob), revokeUrl = (url) => URL.revokeObjectURL(url) }: ExportSourceDeps): Promise<ExportSource> {
	const { fileId, path, mime } = imageMember(picture)
	const orientation = photos.orientationOf(picture)

	/** The pixels at the URL; fails for the reason. */
	async function decoded(url: string, reason: ExportLoadReason): Promise<EditSource> {
		try {
			return await photos.load(picture, url, orientation, limit)
		} catch (error) {
			throw error instanceof EditingUnavailableError ? error : new ExportLoadError(reason, { cause: error })
		}
	}

	/** The pixels of the original's own bytes. */
	async function ownPixels(bytes: Uint8Array<ArrayBuffer>): Promise<EditSource> {
		const url = createUrl(new Blob([bytes], { type: mime }))
		try {
			return await decoded(url, EXPORT_LOAD.NOT_DECODED)
		} finally {
			revokeUrl(url)
		}
	}

	const preview = () => decoded(photos.fullUrlOf(picture), EXPORT_LOAD.NOT_LOADED)

	/** A file of another format than JPEG may be one only the server opens. */
	async function largest(bytes: Uint8Array<ArrayBuffer>): Promise<EditSource> {
		if (isEmbeddedPreview(picture)) {
			return preview()
		}
		try {
			return await ownPixels(bytes)
		} catch (error) {
			if (mime !== JPEG_TYPE && error instanceof ExportLoadError) {
				signal?.throwIfAborted()
				return preview()
			}
			throw error
		}
	}

	let original: Uint8Array<ArrayBuffer>
	try {
		await check([[fileId]])
		signal?.throwIfAborted()
		original = await fetchBytes(path, { ...(signal === undefined ? {} : { signal }), ...(onProgress === undefined ? {} : { onProgress }) })
	} catch (error) {
		throw new ExportLoadError(loadFailure(error), { cause: error })
	}
	signal?.throwIfAborted()
	const source = await largest(original)
	if (signal?.aborted) {
		releaseSource(source)
		signal.throwIfAborted()
	}
	return { source, original }
}
