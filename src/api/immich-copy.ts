// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyAssetFacts } from '../logic/immich-copy-pictures.ts'
import type { CheckAnswer } from '../logic/immich-copy-plan.ts'
import type { CopyAnswer } from '../logic/immich-copy-queue.ts'

import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { API, ApiResponseError, isRecord } from './core.ts'

/** The most assets one facts request names, Immich's search block (IMMICH-008.2). */
export const FACTS_BLOCK = 100
/** The most pictures one check names (IMMICH-008.11). */
export const CHECK_BLOCK = 500

const COPY_STATUSES: readonly CopyAnswer['status'][] = ['verified', 'identical', 'skipped', 'failed']

/** One picture of a check or a copy: its subfolder below the target, its name, its members and its sidecar's extension. */
export interface CopyPictureRequest {
	readonly folder: string
	readonly name: string
	readonly files: readonly ({ readonly extension: string } & ({ readonly assetId: string } | { readonly size: number, readonly checksum: string }))[]
	readonly sidecar: string | null
}

/** One copy request: the target, the picture, the sidecar's bytes in base64 and the choice for a conflict (IMMICH-008.12). */
export interface CopyRequest {
	readonly target: string
	readonly picture: CopyPictureRequest
	readonly sidecar: string | null
	readonly conflict: 'suffix' | 'skip'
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
	if (!isRecord(data) || status === undefined || typeof data.folder !== 'string' || !Array.isArray(data.files) || !data.files.every((file) => typeof file === 'string')) {
		throw new ApiResponseError('The copy came without a status; check the server\'s version.')
	}
	return { status, folder: data.folder, files: data.files, ...(typeof data.reason === 'string' ? { reason: data.reason } : {}) }
}
