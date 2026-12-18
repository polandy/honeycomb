// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderContentsCount } from './folder-trash-wire.ts'

import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { API, ApiResponseError, isRecord } from './core.ts'

/** A status and its body, refusals included, so the caller words each one (ADR 0118). */
export interface FolderAnswer {
	readonly status: number
	readonly body: unknown
}

/** The HTTP calls of the folder routes; a refusal answers its status and body, a request without an answer throws. */
export interface FolderHttp {
	get(path: string, params?: Readonly<Record<string, string>>): Promise<unknown>
	post(path: string): Promise<FolderAnswer>
}

/** The actions of `POST …/folders/{id}/<action>`. */
export const FOLDER_ACTION = { TRASH: 'trash', RESTORE: 'restore' } as const

const AXIOS_HTTP: FolderHttp = {
	get: async (path, params) => (await axios.get<unknown>(generateUrl(`${API}${path}`), params === undefined ? undefined : { params })).data,
	post: async (path) => {
		try {
			const { status, data } = await axios.post<unknown>(generateUrl(`${API}${path}`))
			return { status, body: data }
		} catch (error: unknown) {
			if (isRecord(error) && isRecord(error.response) && typeof error.response.status === 'number') {
				return { status: error.response.status, body: error.response.data }
			}
			throw error
		}
	},
}

/** The fields of a folder count, in the order of the API. */
const COUNT_FIELDS: readonly (keyof FolderContentsCount)[] = ['photos', 'pairs', 'sidecars', 'others', 'subfolders', 'bytes', 'picked', 'shares']

/** Whether every field of a folder count is a number. */
const isCount = (data: Record<string, unknown>): data is Record<string, unknown> & FolderContentsCount => COUNT_FIELDS.every((key) => typeof data[key] === 'number')

/** What the folder holds, for the confirm of *Delete folder…* (DELETE-007.2). */
export async function folderContentsCount(folderId: number, http: FolderHttp = AXIOS_HTTP): Promise<FolderContentsCount> {
	const data = await http.get(`/folders/${folderId}/contents-count`)
	if (!isRecord(data)) {
		throw new ApiResponseError('The folder count came without a body; check the server\'s version.')
	}
	if (!isCount(data)) {
		throw new ApiResponseError(`The folder count came without "${COUNT_FIELDS.find((key) => typeof data[key] !== 'number') ?? ''}"; check the server's version.`)
	}
	const { photos, pairs, sidecars, others, subfolders, bytes, picked, shares } = data
	return { photos, pairs, sidecars, others, subfolders, bytes, picked, shares }
}

/** Moves the folder to the trash bin (DELETE-007.4). */
export const trashFolder = (folderId: number, http: FolderHttp = AXIOS_HTTP) => http.post(`/folders/${folderId}/${FOLDER_ACTION.TRASH}`)

/** Brings the trashed folder back (DELETE-007.5). */
export const restoreFolder = (folderId: number, http: FolderHttp = AXIOS_HTTP) => http.post(`/folders/${folderId}/${FOLDER_ACTION.RESTORE}`)

/** The file id of the folder at `path`, found among the children of its parent; null when it is not there. */
export async function folderIdAt(path: string, http: FolderHttp = AXIOS_HTTP): Promise<number | null> {
	const parent = path.slice(0, path.lastIndexOf('/')) || '/'
	const data = await http.get('/folders', { path: parent })
	const folders = isRecord(data) && Array.isArray(data.folders) ? data.folders : []
	const found = folders.find((folder) => isRecord(folder) && folder.path === path)
	return isRecord(found) && typeof found.fileId === 'number' ? found.fileId : null
}
