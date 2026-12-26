// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { XmpCacheRow } from '../logic/xmp-cache.ts'

import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { API, ApiResponseError, inPacks, inParallel, isRecord } from '../api/index.ts'
import { inChunks, ROWS_PER_REQUEST } from '../logic/request-chunks.ts'

/** How many cache lookups are in flight at once, so a tile's image still finds a connection (XMP-006.13). */
const LOOKUPS_IN_FLIGHT = 3

/** The cache rows of the files that have one, looked up a few packs at a time (ADR 0032, XMP-006.13). */
export async function lookupXmpCache(fileIds: readonly number[]): Promise<XmpCacheRow[]> {
	if (fileIds.length === 0) {
		return []
	}
	return inParallel(inChunks(fileIds, ROWS_PER_REQUEST), LOOKUPS_IN_FLIGHT, async (batch) => {
		const { data } = await axios.post<unknown>(generateUrl(`${API}/xmp-cache/lookup`), { fileIds: batch })
		if (!isRecord(data) || !Array.isArray(data.entries)) {
			throw new ApiResponseError('The XMP cache lookup came without an entries array; check the server\'s version.')
		}
		return data.entries as XmpCacheRow[]
	})
}

/** Stores the rows, each replacing the file's row; the first failing request rejects, the rows before it stay (ADR 0032). */
export async function saveXmpCache(rows: readonly XmpCacheRow[]): Promise<void> {
	await inPacks(inChunks(rows, ROWS_PER_REQUEST), async (entries) => {
		await axios.put(generateUrl(`${API}/xmp-cache`), { entries })
		return []
	})
}

/** Clears the user's XMP cache and visual hashes; sidecars and decisions stay (ADR 0032). */
export async function clearCache(): Promise<void> {
	await axios.delete(generateUrl(`${API}/xmp-cache`))
}
