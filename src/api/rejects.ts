// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { RejectFolder } from '../logic/library-rejects.ts'
import type { Schedule } from '../logic/long-press.ts'

import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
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

/** The rejected pictures of `folder` in `root`, and with `subfolders` of every library folder below it (DELETE-005.4). */
export async function listRejects(root: string, folder: string, subfolders: boolean, schedule: Schedule = browserSchedule): Promise<RejectsListing> {
	const params = { root, folder, subfolders: subfolders ? 1 : 0 }
	const { data } = await withTimeout((signal) => axios.get<unknown>(generateUrl(`${API}/library/rejects`), { params, signal }), LISTING_TIMEOUT_MS, schedule)
	if (!isRecord(data) || !Array.isArray(data.folders) || typeof data.truncated !== 'boolean') {
		throw new ApiResponseError('The rejects came without a folders array and truncated; check the server\'s version.')
	}
	return { folders: data.folders as RejectFolder[], truncated: data.truncated }
}

/** Brings the pictures back from the trash bin and returns the result of every file (ADR 0089). */
export async function restorePictures(pictures: readonly (readonly number[])[], schedule: Schedule = browserSchedule): Promise<RestoreResponseFile[][]> {
	const data = await withTimeout((signal) => axios.post<unknown>(generateUrl(`${API}/trash/restore`), { pictures }, { signal }), CHUNK_TIMEOUT_MS, schedule).then((response) => response.data, (error: unknown) => {
		throw errorCodeOf(error) === TRASH_BIN_DISABLED ? new TrashBinOffError('The trash bin is off; nothing was restored.') : error
	})
	if (!isRecord(data) || !Array.isArray(data.pictures)) {
		throw new ApiResponseError('The restore response came without a pictures array; check the server\'s version.')
	}
	return data.pictures as RestoreResponseFile[][]
}
