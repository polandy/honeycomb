// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { isUnanswered } from '../logic/flag-settle.ts'
import { API, ApiResponseError, errorCodeOf, isRecord } from './core.ts'

const FILE_FIELD = 'file'
const FILE_TYPE = 'image/jpeg'
const CONTENT_TOO_LARGE = 413

/** Why no copy was stored; `UNCONFIRMED` when the answer was lost after everything was sent, so nobody knows. */
export const EXPORT_FAILURE = {
	FOLDER_NOT_FOUND: 'folder-not-found',
	FOLDER_NOT_WRITABLE: 'folder-not-writable',
	REQUEST: 'request',
	NAME: 'name',
	NOT_A_JPEG: 'not-a-jpeg',
	TOO_LARGE: 'too-large',
	QUOTA: 'quota',
	STORAGE: 'storage',
	ABORTED: 'aborted',
	OFFLINE: 'offline',
	UNCONFIRMED: 'unconfirmed',
} as const
export type ExportFailure = typeof EXPORT_FAILURE[keyof typeof EXPORT_FAILURE]

/** The server's code for a folder that may not be read, so no copy goes into it either. */
export const FOLDER_NOT_READABLE = 'folder-not-readable'

/** The reasons by the server's error code (APP-004). */
const BY_CODE: ReadonlyMap<string | null, ExportFailure> = new Map<string | null, ExportFailure>([
	...[EXPORT_FAILURE.FOLDER_NOT_FOUND, EXPORT_FAILURE.FOLDER_NOT_WRITABLE, EXPORT_FAILURE.REQUEST, EXPORT_FAILURE.NAME, EXPORT_FAILURE.NOT_A_JPEG, EXPORT_FAILURE.TOO_LARGE, EXPORT_FAILURE.QUOTA, EXPORT_FAILURE.STORAGE].map((code) => [code, code] as const),
	[FOLDER_NOT_READABLE, EXPORT_FAILURE.FOLDER_NOT_WRITABLE],
])

/** Thrown when an export was not stored, or may not have been. */
export class ExportError extends Error {
	constructor(readonly reason: ExportFailure, options?: ErrorOptions) {
		super(`The export was not stored: ${reason}.`, options)
	}
}

/** A finished copy and where it goes: the folder's path and the file name with its ending. */
export interface ExportInput {
	readonly folder: string
	readonly name: string
	readonly bytes: Uint8Array
}

/** The copy as the server stored it, under the name it chose. */
export interface ExportedFile {
	readonly fileId: number
	readonly etag: string
	readonly path: string
	readonly name: string
}

/** How an upload is followed: `onProgress` hears the share sent, from 0 to 1. */
export interface ExportRequest {
	readonly signal?: AbortSignal
	readonly onProgress?: (share: number) => void
}

/** Whether a value is a stored copy. */
function isExportedFile(value: unknown): value is ExportedFile {
	return isRecord(value) && typeof value.fileId === 'number' && typeof value.etag === 'string' && typeof value.path === 'string' && typeof value.name === 'string'
}

/** Whether a web server refused the size before Nextcloud saw the request, so without a code. */
function isTooLarge(error: unknown): boolean {
	return isRecord(error) && isRecord(error.response) && error.response.status === CONTENT_TOO_LARGE
}

/** Why the request failed. */
function failureOf(error: unknown, isStopped: boolean, isSent: boolean): ExportFailure {
	if (isStopped) {
		return EXPORT_FAILURE.ABORTED
	}
	if (isUnanswered(error)) {
		return isSent ? EXPORT_FAILURE.UNCONFIRMED : EXPORT_FAILURE.OFFLINE
	}
	return BY_CODE.get(errorCodeOf(error)) ?? (isTooLarge(error) ? EXPORT_FAILURE.TOO_LARGE : EXPORT_FAILURE.STORAGE)
}

/** Stores the copy as a new file in the folder, never over another one; the server's name counts (ADR 0124). */
export async function storeExport({ folder, name, bytes }: ExportInput, { signal, onProgress }: ExportRequest = {}): Promise<ExportedFile> {
	const form = new FormData()
	const fields = { folder, name }
	Object.entries(fields).forEach(([field, value]) => form.append(field, value))
	form.append(FILE_FIELD, new Blob([new Uint8Array(bytes)], { type: FILE_TYPE }), name)
	let isSent = false
	const { data } = await axios.post<unknown>(generateUrl(`${API}/exports`), form, {
		...(signal === undefined ? {} : { signal }),
		onUploadProgress: ({ loaded, total }) => {
			if (total !== undefined && total > 0) {
				isSent = loaded >= total
				onProgress?.(loaded / total)
			}
		},
	}).catch((error: unknown) => {
		throw new ExportError(failureOf(error, signal?.aborted === true, isSent), { cause: error })
	})
	if (!isExportedFile(data)) {
		throw new ApiResponseError('The export response came without the stored file; check the server\'s version.')
	}
	return data
}
