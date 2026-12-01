// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { API, ApiResponseError, errorCodeOf, isRecord } from './core.ts'

/** Why the server refused to create a folder. */
export type FolderCreateReason = 'exists' | 'gone' | 'not-writable' | 'invalid'

/** Thrown when the server refuses to create the folder, with the reason. */
export class FolderCreateError extends Error {
	constructor(readonly reason: FolderCreateReason) {
		super(`The folder was not created: ${reason}`)
	}
}

/** The reason of each error code the create-folder route answers with (ADR 0065). */
const REASONS: Record<string, FolderCreateReason> = {
	'folder-exists': 'exists',
	'folder-not-found': 'gone',
	'folder-not-writable': 'not-writable',
	'folder-not-readable': 'not-writable',
	request: 'invalid',
}

/** Creates the folder `name` below the folder at `parent` and returns its name and path (ADR 0065). */
export async function createFolder(parent: string, name: string): Promise<{ name: string, path: string }> {
	const { data } = await axios.post<unknown>(generateUrl(`${API}/folders`), { parent, name }).catch((error: unknown) => {
		const reason = REASONS[errorCodeOf(error) ?? '']
		throw reason === undefined ? error : new FolderCreateError(reason)
	})
	const created = isRecord(data) ? data.folder : null
	if (!isRecord(created) || typeof created.name !== 'string' || typeof created.path !== 'string') {
		throw new ApiResponseError('The create-folder response came without a folder; check the server\'s version.')
	}
	return { name: created.name, path: created.path }
}
