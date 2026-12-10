// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AlbumDone, AlbumPage, AlbumsDoneTally, AlbumsFailure, AlbumSummary, ImmichAlbum, LibrarySummary } from '../logic/immich-albums.ts'
import type { DecisionRow, ImmichImageSize } from '../logic/immich-asset.ts'
import type { ConnectionState, ConnectionStatus, FailedState, ImmichAvailability, ImmichConnection } from '../logic/immich-connections.ts'
import type { CountsRequest, ImmichCounts } from '../logic/immich-counts.ts'
import type { AssetsRequest, Page } from '../logic/immich-paging.ts'
import type { ImmichPositionSave } from '../logic/immich-position.ts'
import type { CheckedAsset, WriteCandidate, WriteResult } from '../logic/immich-write-plan.ts'
import type { WriteCheck, WriteRequest } from '../logic/immich-write-run.ts'

import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { CONNECTION_STATES } from '../logic/immich-connections.ts'
import { API, ApiResponseError, isRecord } from './core.ts'

/** The error code of a failed Immich request, null for any other failure. */
function immichError(error: unknown): unknown {
	return isRecord(error) && isRecord(error.response) && isRecord(error.response.data) ? error.response.data.error : null
}

/** The connection state a failed Immich request names, null for any other failure (IMMICH-002.19). */
export function immichFailureState(error: unknown): FailedState | null {
	const code = immichError(error)
	return code !== 'ok' && CONNECTION_STATES.includes(code as ConnectionState) ? code as FailedState : null
}

/** Why the album list failed: a connection state, `scope` for a key without `album.read`, null for any other failure (IMMICH-005.32, .38). */
export function immichAlbumsFailure(error: unknown): AlbumsFailure {
	return immichError(error) === 'scope' ? 'scope' : immichFailureState(error)
}

/** Whether the request failed as Immich no longer holds the album (IMMICH-005.42). */
export function isUnknownAlbum(error: unknown): boolean {
	return immichError(error) === 'unknown-album'
}

/** The user's connections, or why there are none to offer (IMMICH-001.1 to IMMICH-001.4). */
export async function listImmichConnections(): Promise<ImmichAvailability> {
	let data: unknown
	try {
		({ data } = await axios.get<unknown>(generateUrl(`${API}/immich/connections`)))
	} catch (error) {
		if (immichError(error) === 'connections-file') {
			return { kind: 'broken' }
		}
		throw error
	}
	if (!isRecord(data) || !Array.isArray(data.connections)) {
		throw new ApiResponseError('The Immich connections came without a connections array; check the server\'s version.')
	}
	return { kind: 'connections', connections: data.connections as ImmichConnection[] }
}

/** The connection's state, account, version and number of uploads (ADR 0044). */
export async function immichStatus(connectionId: string): Promise<ConnectionStatus> {
	const { data } = await axios.get<unknown>(generateUrl(`${API}/immich/{connectionId}/status`, { connectionId }))
	if (!isRecord(data) || !CONNECTION_STATES.includes(data.state as ConnectionState)) {
		throw new ApiResponseError('The Immich status came without a known state; check the server\'s version.')
	}
	return data as unknown as ConnectionStatus
}

/** One page of the listing at the cursor (IMMICH-002.1). */
export async function immichAssets(connectionId: string, request: AssetsRequest): Promise<Page> {
	const { data } = await axios.post<unknown>(generateUrl(`${API}/immich/{connectionId}/assets`, { connectionId }), request)
	if (!isRecord(data) || !Array.isArray(data.entries)) {
		throw new ApiResponseError('The Immich page came without an entries array; check the server\'s version.')
	}
	return data as unknown as Page
}

/** The counts of the filters and the time options (IMMICH-002.13). */
export async function immichCounts(connectionId: string, request: CountsRequest): Promise<ImmichCounts> {
	const { data } = await axios.post<unknown>(generateUrl(`${API}/immich/{connectionId}/counts`, { connectionId }), request)
	if (!isRecord(data) || typeof data.total !== 'number') {
		throw new ApiResponseError('The Immich counts came without a total; check the server\'s version.')
	}
	return data as unknown as ImmichCounts
}

/** Saves the whole decisions of the rows and answers the saved asset ids (ADR 0043). */
export async function saveImmichDecisions(connectionId: string, rows: readonly DecisionRow[]): Promise<string[]> {
	const { data } = await axios.put<unknown>(generateUrl(`${API}/immich/{connectionId}/decisions`, { connectionId }), { decisions: rows })
	if (!isRecord(data) || !Array.isArray(data.saved)) {
		throw new ApiResponseError('The Immich save came without the saved ids; check the server\'s version.')
	}
	return data.saved as string[]
}

/** Every decision on the connection with what was last written for it, page by page (IMMICH-004.22). */
export async function immichWriteCandidates(connectionId: string): Promise<WriteCandidate[]> {
	const candidates: WriteCandidate[] = []
	let cursor: string | null = ''
	while (cursor !== null) {
		const { data }: { data: unknown } = await axios.get<unknown>(generateUrl(`${API}/immich/{connectionId}/write/candidates`, { connectionId }), { params: { cursor } })
		if (!isRecord(data) || !Array.isArray(data.candidates) || !(data.nextCursor === null || typeof data.nextCursor === 'string')) {
			throw new ApiResponseError('The Immich write candidates came without a candidates array and nextCursor; check the server\'s version.')
		}
		candidates.push(...data.candidates as WriteCandidate[])
		cursor = data.nextCursor
	}
	return candidates
}

/** One page of the connection's albums after the cursor, the first for none (IMMICH-005.1). */
export async function immichAlbums(connectionId: string, cursor: string | null): Promise<AlbumPage> {
	const { data } = await axios.get<unknown>(generateUrl(`${API}/immich/{connectionId}/albums`, { connectionId }), { params: { cursor } })
	if (!isRecord(data) || !Array.isArray(data.albums) || !data.albums.every(isAlbum) || !(data.nextCursor === null || typeof data.nextCursor === 'string')) {
		throw new ApiResponseError('The Immich albums came without an albums array and nextCursor; check the server\'s version.')
	}
	return { albums: data.albums, nextCursor: data.nextCursor }
}

/** An album as the album list answers it. */
function isAlbum(value: unknown): value is ImmichAlbum {
	return isRecord(value) && typeof value.albumId === 'string' && typeof value.name === 'string' && typeof value.shared === 'boolean' && typeof value.owned === 'boolean' && typeof value.updatedAt === 'string' && (value.coverAssetId === null || typeof value.coverAssetId === 'string')
}

/** The user's Done status of an album as the server answers it. */
function isAlbumDone(value: unknown): value is AlbumDone {
	return isRecord(value) && typeof value.at === 'number' && typeof value.assets === 'number'
}

/** An album's numbers, counted per request (IMMICH-005.8). */
export async function immichAlbumSummary(connectionId: string, albumId: string): Promise<AlbumSummary> {
	const { data } = await axios.get<unknown>(generateUrl(`${API}/immich/{connectionId}/albums/{albumId}/summary`, { connectionId, albumId }))
	if (!isRecord(data) || typeof data.assetCount !== 'number' || typeof data.undecided !== 'number') {
		throw new ApiResponseError('The Immich album summary came without assetCount and undecided; check the server\'s version.')
	}
	const count = (value: unknown) => (typeof value === 'number' ? value : 0)
	return { assetCount: data.assetCount, picked: count(data.picked), rejected: count(data.rejected), undecided: data.undecided, newestAt: typeof data.newestAt === 'number' ? data.newestAt : null, done: isAlbumDone(data.done) ? data.done : null }
}

/** The numbers of the connection's whole library, from the counts without filters (IMMICH-005.6, IMMICH-002.13). */
export async function immichLibrarySummary(connectionId: string): Promise<LibrarySummary> {
	const counts = await immichCounts(connectionId, { filters: { takenAfter: null, takenBefore: null, devices: [], kinds: [], flags: [], rating: null, colourLabels: [] }, periods: [] })
	return { assetCount: counts.total, picked: counts.flags.picked, rejected: counts.flags.rejected, undecided: counts.undecided }
}

/** Marks the album done for the user with the `assets` they saw; Immich is not written (IMMICH-005.12, .41). */
export async function immichAlbumDone(connectionId: string, albumId: string, assets: number): Promise<AlbumDone> {
	const { data } = await axios.put<unknown>(generateUrl(`${API}/immich/{connectionId}/albums/{albumId}/done`, { connectionId, albumId }), { assets })
	if (!isAlbumDone(data)) {
		throw new ApiResponseError('The Immich album done answer came without at and assets; check the server\'s version.')
	}
	return { at: data.at, assets: data.assets }
}

/** Reopens the album: removes the user's Done status (IMMICH-005.14). */
export async function immichReopenAlbum(connectionId: string, albumId: string): Promise<void> {
	await axios.delete(generateUrl(`${API}/immich/{connectionId}/albums/{albumId}/done`, { connectionId, albumId }))
}

/** How many albums the connection holds and how many the user marked done (IMMICH-005.19). */
export async function immichAlbumsDoneTally(connectionId: string): Promise<AlbumsDoneTally> {
	const { data } = await axios.get<unknown>(generateUrl(`${API}/immich/{connectionId}/albums/done`, { connectionId }))
	if (!isRecord(data) || typeof data.done !== 'number' || typeof data.albums !== 'number') {
		throw new ApiResponseError('The Immich albums tally came without done and albums; check the server\'s version.')
	}
	return { done: data.done, albums: data.albums }
}

/** Immich's state of one block of at most 100 assets, for the write plan's conflicts, and whether the key may trash (IMMICH-004.18, .30). */
export async function immichWriteCheck(connectionId: string, assetIds: readonly string[]): Promise<WriteCheck> {
	const { data } = await axios.post<unknown>(generateUrl(`${API}/immich/{connectionId}/write/check`, { connectionId }), { assetIds })
	if (!isRecord(data) || !Array.isArray(data.assets) || typeof data.canDelete !== 'boolean') {
		throw new ApiResponseError('The Immich write check came without an assets array and canDelete; check the server\'s version.')
	}
	return { assets: data.assets as CheckedAsset[], canDelete: data.canDelete }
}

/** Sends one block of at most 100 changes and answers each asset's result (IMMICH-004.19). */
export async function immichWrite(connectionId: string, assets: readonly WriteRequest[]): Promise<WriteResult[]> {
	const { data } = await axios.post<unknown>(generateUrl(`${API}/immich/{connectionId}/write`, { connectionId }), { assets })
	if (!isRecord(data) || !Array.isArray(data.results)) {
		throw new ApiResponseError('The Immich write came without a results array; check the server\'s version.')
	}
	return data.results as WriteResult[]
}

/** Stores where the user stopped in a connection (IMMICH-003.14, ADR 0044). */
export async function saveImmichPosition({ connectionId, ...position }: ImmichPositionSave): Promise<void> {
	await axios.put(generateUrl(`${API}/positions`), { immich: connectionId, ...position })
}

/** The version characters and length the server accepts (IMMICH-002.42). */
const VERSION_UNSAFE = /[^A-Za-z0-9_-]/g
const VERSION_MAX = 128

/** The URL of an asset's image through honeycomb; `v` is Immich's `updatedAt` in safe characters, left out when the asset has none (IMMICH-002.16, IMMICH-002.42). */
export function immichImageUrl(connectionId: string, assetId: string, size: ImmichImageSize, version: string): string {
	const base = `${generateUrl(`${API}/immich/{connectionId}/assets/{assetId}/image`, { connectionId, assetId })}?size=${size}`
	const safe = version.replace(VERSION_UNSAFE, '-').slice(0, VERSION_MAX)
	return safe === '' ? base : `${base}&v=${safe}`
}
