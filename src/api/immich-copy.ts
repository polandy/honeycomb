// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyAssetFacts } from '../logic/immich-copy-pictures.ts'
import type { CheckAnswer } from '../logic/immich-copy-plan.ts'
import type { CopyAnswer } from '../logic/immich-copy-queue.ts'
import type { RemovalResult, RestoreResult } from '../logic/immich-remove-queue.ts'

import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { REMOVED, RESTORED } from '../logic/immich-remove-queue.ts'
import { API, ApiResponseError, isRecord } from './core.ts'

/** The most assets one facts request names, Immich's search block (IMMICH-008.2). */
const FACTS_BLOCK = 100
/** The most pictures one check names (IMMICH-008.11). */
const CHECK_BLOCK = 500

const COPY_STATUSES: readonly CopyAnswer['status'][] = ['verified', 'identical', 'skipped', 'failed']

/** One picture of a check or a copy: its subfolder below the target, its name, its members and its sidecar's extension. */
export interface CopyPictureRequest {
	readonly folder: string
	readonly name: string
	readonly files: readonly ({ readonly extension: string } & { readonly assetId: string, readonly size?: number, readonly checksum?: string })[]
	readonly sidecar: string | null
}

/** One copy request: the target, the picture, the sidecar's bytes in base64, null for one that follows the copy (IMMICH-008.28), and the choice for a conflict (IMMICH-008.12). */
export interface CopyRequest {
	readonly target: string
	readonly picture: CopyPictureRequest
	readonly sidecar: string | null
	readonly conflict: 'suffix' | 'skip'
	/** Set for a picture whose earlier copy counts while it still holds (IMMICH-008.32). */
	readonly before?: true
	/** Set once the sidecar that follows is there: true when the browser wrote it, so the server carries the flag along, false when another program did (IMMICH-008.28, .30). */
	readonly sidecarWritten?: boolean
}

/** What a copy needs of the assets, the motion parts of live photos with them, in blocks of 100. */
export async function immichCopyFacts(connectionId: string, assetIds: readonly string[]): Promise<CopyAssetFacts[]> {
	const facts: CopyAssetFacts[] = []
	for (let start = 0; start < assetIds.length; start += FACTS_BLOCK) {
		const { data } = await axios.post<unknown>(generateUrl(`${API}/immich/{connectionId}/copy/facts`, { connectionId }), { assetIds: assetIds.slice(start, start + FACTS_BLOCK) })
		if (!isRecord(data) || !Array.isArray(data.assets)) {
			throw new ApiResponseError('The copy facts came without an assets array; check the server\'s version.')
		}
		facts.push(...data.assets as CopyAssetFacts[]) // cast: the server's shape, CopyAssetFacts::toArray
	}
	return facts
}

/** What the target holds at each picture's name, in blocks of 500, and whether it takes new files. */
export async function immichCopyCheck(connectionId: string, target: string, pictures: readonly CopyPictureRequest[]): Promise<{ writable: boolean, answers: CheckAnswer[] }> {
	let writable = true
	const answers: CheckAnswer[] = []
	for (let start = 0; start === 0 || start < pictures.length; start += CHECK_BLOCK) {
		const { data } = await axios.post<unknown>(generateUrl(`${API}/immich/{connectionId}/copy/check`, { connectionId }), { target, pictures: pictures.slice(start, start + CHECK_BLOCK) })
		if (!isRecord(data) || typeof data.writable !== 'boolean' || !Array.isArray(data.pictures)) {
			throw new ApiResponseError('The copy check came without its pictures; check the server\'s version.')
		}
		writable = writable && data.writable
		answers.push(...data.pictures as CheckAnswer[]) // cast: the server's shape, ImmichCopyCheck::check
	}
	return { writable, answers }
}

/** Copies one picture into the target, verified before it gets its name (IMMICH-008.12). */
export async function immichCopy(connectionId: string, request: CopyRequest): Promise<CopyAnswer> {
	const { data } = await axios.post<unknown>(generateUrl(`${API}/immich/{connectionId}/copy`, { connectionId }), request)
	const status = isRecord(data) ? COPY_STATUSES.find((each) => each === data.status) : undefined
	if (!isRecord(data) || status === undefined || typeof data.folder !== 'string' || !Array.isArray(data.files) || !data.files.every((file) => typeof file === 'string') || !(data.awaitsSidecar === undefined || Number.isInteger(data.awaitsSidecar)) || !(data.replacesSidecar === undefined || isReplaced(data.replacesSidecar))) {
		throw new ApiResponseError('The copy came without a status; check the server\'s version.')
	}
	return { status, folder: data.folder, files: data.files, ...(typeof data.reason === 'string' ? { reason: data.reason } : {}), ...(typeof data.awaitsSidecar === 'number' ? { awaitsSidecar: data.awaitsSidecar } : {}), ...(isReplaced(data.replacesSidecar) ? { replacesSidecar: data.replacesSidecar } : {}) }
}

/** Whether the value names the sidecar a save replaces, as the checked save needs it. */
function isReplaced(value: unknown): value is NonNullable<CopyAnswer['replacesSidecar']> {
	return isRecord(value) && Number.isInteger(value.fileId) && typeof value.etag === 'string' && Number.isInteger(value.size)
}

/** Moves one block of at most 100 assets whose copy is verified to Immich's trash and answers each asset (IMMICH-009). */
export async function immichRemove(connectionId: string, assetIds: readonly string[]): Promise<RemovalResult[]> {
	const { data } = await axios.post<unknown>(generateUrl(`${API}/immich/{connectionId}/remove`, { connectionId }), { assetIds })
	if (!isRecord(data) || !Array.isArray(data.results) || !data.results.every((result) => isRecord(result) && typeof result.assetId === 'string' && (result.state === REMOVED || result.state === 'kept'))) {
		throw new ApiResponseError('The removal from Immich came without its results; check the server\'s version.')
	}
	return data.results as RemovalResult[] // cast: every() checked each result's shape
}

/** Takes one block of at most 100 assets back out of Immich's trash and answers each asset (IMMICH-009.22). */
export async function immichRestore(connectionId: string, assetIds: readonly string[]): Promise<RestoreResult[]> {
	const { data } = await axios.post<unknown>(generateUrl(`${API}/immich/{connectionId}/restore`, { connectionId }), { assetIds })
	if (!isRecord(data) || !Array.isArray(data.results) || !data.results.every((result) => isRecord(result) && typeof result.assetId === 'string' && (result.state === RESTORED || result.state === REMOVED))) {
		throw new ApiResponseError('The restore in Immich came without its results; check the server\'s version.')
	}
	return data.results as RestoreResult[] // cast: every() checked each result's shape
}
