// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { RestoreRequest } from '../logic/delete-queue.ts'
import type { RawFolder } from '../logic/library-raws.ts'
import type { RejectFile, RejectFolder } from '../logic/library-rejects.ts'
import type { Schedule } from '../logic/long-press.ts'

import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { FLAGS } from '../logic/decision.ts'
import { CHUNK_TIMEOUT_MS, LISTING_TIMEOUT_MS, withTimeout } from '../logic/timed-request.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'
import { API, ApiResponseError, errorCodeOf, isRecord } from './core.ts'
import { TRASH_BIN_DISABLED, TrashBinOffError } from './files.ts'

/** The rejects of a scope, and whether the cap left some out (ADR 0090). */
export interface RejectsListing {
	readonly folders: RejectFolder[]
	readonly truncated: boolean
}

/** One file of the restore response. */
export interface RestoreResponseFile {
	readonly fileId: number
	readonly result: string
}

/** The requests the rejects endpoints send, by path below the app's API; a test passes a fake. */
export interface RejectsHttp {
	get(path: string, params: Readonly<Record<string, string | number>>, signal: AbortSignal): Promise<unknown>
	post(path: string, body: unknown, signal: AbortSignal): Promise<unknown>
}

/** The requests through the Nextcloud axios. */
const AXIOS_HTTP: RejectsHttp = {
	get: async (path, params, signal) => (await axios.get<unknown>(generateUrl(`${API}${path}`), { params, signal })).data,
	post: async (path, body, signal) => (await axios.post<unknown>(generateUrl(`${API}${path}`), body, { signal })).data,
}

/** The rejected pictures of `folder` in `root`, and with `subfolders` of every library folder below it (DELETE-005.4). */
export async function listRejects(root: string, folder: string, subfolders: boolean, http: RejectsHttp = AXIOS_HTTP, schedule: Schedule = browserSchedule): Promise<RejectsListing> {
	const params = { root, folder, subfolders: subfolders ? 1 : 0 }
	const data = await withTimeout((signal) => http.get('/library/rejects', params, signal), LISTING_TIMEOUT_MS, schedule)
	if (!isRecord(data) || !Array.isArray(data.folders) || !data.folders.every(isRejectFolder) || typeof data.truncated !== 'boolean') {
		throw new ApiResponseError('The rejects came without a folders array and truncated; check the server\'s version.')
	}
	return { folders: data.folders, truncated: data.truncated }
}

/** The pairs of the done folders of `folder` in `root`, and with `subfolders` of every library folder below it, whose RAWs are still to decide (DELETE-006.4). */
export async function listRaws(root: string, folder: string, subfolders: boolean, http: RejectsHttp = AXIOS_HTTP, schedule: Schedule = browserSchedule): Promise<{ readonly folders: RawFolder[], readonly truncated: boolean }> {
	const params = { root, folder, subfolders: subfolders ? 1 : 0 }
	const data = await withTimeout((signal) => http.get('/library/raws', params, signal), LISTING_TIMEOUT_MS, schedule)
	if (!isRecord(data) || !Array.isArray(data.folders) || !data.folders.every(isRawFolder) || typeof data.truncated !== 'boolean') {
		throw new ApiResponseError('The RAWs came without a folders array and truncated; check the server\'s version.')
	}
	return { folders: data.folders, truncated: data.truncated }
}

/** Brings the pictures back from the trash bin and returns the result of every file (ADR 0091). */
export async function restorePictures(pictures: readonly RestoreRequest[], http: RejectsHttp = AXIOS_HTTP, schedule: Schedule = browserSchedule): Promise<RestoreResponseFile[][]> {
	const data = await withTimeout((signal) => http.post('/trash/restore', { pictures }, signal), CHUNK_TIMEOUT_MS, schedule).catch((error: unknown) => {
		throw errorCodeOf(error) === TRASH_BIN_DISABLED ? new TrashBinOffError('The trash bin is off; nothing was restored.') : error
	})
	if (!isRecord(data) || !Array.isArray(data.pictures) || !data.pictures.every((picture) => Array.isArray(picture) && picture.every(isRestoreFile))) {
		throw new ApiResponseError('The restore response came without a pictures array; check the server\'s version.')
	}
	return data.pictures
}

/** Whether a value is one file of a rejected picture. */
function isRejectFile(value: unknown): value is RejectFile {
	return isRecord(value) && typeof value.fileId === 'number' && typeof value.name === 'string' && typeof value.size === 'number' && typeof value.etag === 'string'
}

/** Whether a value is one folder of the rejects listing. */
function isRejectFolder(value: unknown): value is RejectFolder {
	return isRecord(value) && typeof value.fileId === 'number' && typeof value.path === 'string'
		&& typeof value.done === 'boolean' && typeof value.shared === 'boolean' && typeof value.writable === 'boolean'
		&& Array.isArray(value.pictures) && value.pictures.every((picture) => isRecord(picture)
			&& Array.isArray(picture.members) && picture.members.every(isRejectFile)
			&& Array.isArray(picture.sidecars) && picture.sidecars.every(isRejectFile) && typeof picture.keepRaw === 'boolean')
}

/** Whether a value is one folder of the RAWs listing. */
function isRawFolder(value: unknown): value is RawFolder {
	return isRecord(value) && typeof value.fileId === 'number' && typeof value.path === 'string'
		&& typeof value.shared === 'boolean' && typeof value.writable === 'boolean'
		&& Array.isArray(value.pictures) && value.pictures.every((picture) => isRecord(picture)
			&& isRejectFile(picture.raw) && isRejectFile(picture.rendered) && Array.isArray(picture.sidecars) && picture.sidecars.every(isRejectFile)
			&& typeof picture.keepRaw === 'boolean' && FLAGS.some((flag) => flag === picture.flag))
}

/** Whether a value is one file of the restore response. */
function isRestoreFile(value: unknown): value is RestoreResponseFile {
	return isRecord(value) && typeof value.fileId === 'number' && typeof value.result === 'string'
}
