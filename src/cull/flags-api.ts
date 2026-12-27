// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Flag } from '../logic/decision.ts'
import type { HeldFlag } from '../logic/flag-settle.ts'
import type { Schedule } from '../logic/long-press.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { DecideOptions } from '../logic/picture-source.ts'
import type { SidecarEtagItem } from '../logic/sidecar-etags.ts'
import type { StatsCounts } from '../logic/stats-counts.ts'

import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { API, ApiResponseError, inPacks, isRecord, requestJson } from '../api/index.ts'
import { FLAGS } from '../logic/decision.ts'
import { flagsBody } from '../logic/flags-body.ts'
import { PartialFlagsError } from '../logic/partial-flags-error.ts'
import { inChunks, ROWS_PER_REQUEST } from '../logic/request-chunks.ts'
import { asRateLimited, sendLimited, waitSeconds } from '../logic/retry-after.ts'
import { FLAG_SAVE_TIMEOUT_MS, withTimeout } from '../logic/timed-request.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'

/** The state of one file in `honeycomb_decisions` (DECISIONS-001). */
export interface FlagItem {
	readonly fileId: PictureId
	readonly flag: Flag
	readonly keepRaw: boolean
	/** What the change counts (STATS-001); a save only. */
	readonly counts?: StatsCounts
	/** The ETag of the member's sidecar the flag was taken from; a take-over only (DECISIONS-001.41). */
	readonly sidecarEtag?: string | null
}

export type { SidecarEtagItem }
export { PartialFlagsError }

/** What a save or take-over stored, and the ids it skipped with the reason. */
export interface FlagAnswer {
	readonly saved: readonly number[]
	readonly skipped: readonly { readonly fileId: PictureId, readonly reason: string }[]
}

/** How a flag save is sent: `keepalive` for a hiding page (XMP-008.20). */
export type FlagSaveOptions = DecideOptions

/** The flag endpoints the cull calls (DECISIONS-001.23, .27, .45). */
export interface FlagApi {
	readonly save: (items: readonly FlagItem[], options?: FlagSaveOptions) => Promise<FlagAnswer>
	readonly lookup: (fileIds: readonly PictureId[]) => Promise<HeldFlag[]>
	readonly takeOver: (items: readonly FlagItem[]) => Promise<FlagAnswer>
	readonly saveSidecarEtags: (etags: readonly SidecarEtagItem[]) => Promise<FlagAnswer>
}

/** The items sent in requests of `ROWS_PER_REQUEST` one after another, the answers joined; a failure after a saved request is a `PartialFlagsError` (DECISIONS-001.43). */
async function sentInChunks<T>(items: readonly T[], send: (chunk: readonly T[]) => Promise<FlagAnswer>): Promise<FlagAnswer> {
	const saved: number[] = []
	const skipped: FlagAnswer['skipped'][number][] = []
	let sent = 0
	try {
		await inPacks(inChunks(items, ROWS_PER_REQUEST), async (chunk) => {
			const answer = await send(chunk)
			saved.push(...answer.saved)
			skipped.push(...answer.skipped)
			sent += chunk.length
			return []
		})
	} catch (error) {
		throw sent === 0 ? error : new PartialFlagsError({ saved, skipped }, items.slice(sent), error)
	}
	return { saved, skipped }
}

/** Saves whole states of the files, waiting out a limited request and sending only it again; the server skips those the user may not set (DECISIONS-001.23, .24); `keepalive` sends through `fetch` so a hiding page still sends it, without a retry (XMP-008.20); `order` lets the server keep the page's newest save (DECISIONS-001.51). */
export async function saveFlags(items: readonly FlagItem[], schedule: Schedule = browserSchedule, { keepalive = false, order }: FlagSaveOptions = {}): Promise<FlagAnswer> {
	const body = (flags: readonly FlagItem[]) => flagsBody(flags, order)
	if (keepalive) {
		return sentInChunks(items, async (flags) => answerOf(await withTimeout((signal) => requestJson('PUT', generateUrl(`${API}/flags`), body(flags), { keepalive, signal }), FLAG_SAVE_TIMEOUT_MS, schedule)))
	}
	const wait = waitSeconds(schedule)
	return sentInChunks(items, (flags) => sendLimited(async () => answerOf((await withTimeout((signal) => axios.put<unknown>(generateUrl(`${API}/flags`), body(flags), { signal }).catch((error: unknown) => {
		throw asRateLimited(error)
	}), FLAG_SAVE_TIMEOUT_MS, schedule)).data), wait) as Promise<FlagAnswer>)
}

/** Stores the states of the files that have no row yet (DECISIONS-001.27). */
export async function takeOverFlags(items: readonly FlagItem[], schedule: Schedule = browserSchedule): Promise<FlagAnswer> {
	return sentInChunks(items, async (flags) => answerOf((await withTimeout((signal) => axios.post<unknown>(generateUrl(`${API}/flags/take-over`), { flags }, { signal }), FLAG_SAVE_TIMEOUT_MS, schedule)).data))
}

/** The flags the server holds of the files it has rows of, asked in requests of `ROWS_PER_REQUEST` (DECISIONS-001.44, .45). */
export async function lookupFlags(fileIds: readonly PictureId[], schedule: Schedule = browserSchedule): Promise<HeldFlag[]> {
	return inPacks(inChunks(fileIds, ROWS_PER_REQUEST), async (chunk) => heldOf((await withTimeout((signal) => axios.post<unknown>(generateUrl(`${API}/flags/lookup`), { fileIds: chunk }, { signal }), FLAG_SAVE_TIMEOUT_MS, schedule)).data))
}

/** Records the ETags of the members' sidecars on their rows (DECISIONS-001.40). */
export async function saveSidecarEtags(etags: readonly SidecarEtagItem[], schedule: Schedule = browserSchedule): Promise<FlagAnswer> {
	return sentInChunks(etags, async (chunk) => answerOf((await withTimeout((signal) => axios.put<unknown>(generateUrl(`${API}/flags/sidecar-etags`), { etags: chunk }, { signal }), FLAG_SAVE_TIMEOUT_MS, schedule)).data))
}

/** The answer of a save or take-over, or an error when it has another shape. */
function answerOf(data: unknown): FlagAnswer {
	if (!isRecord(data) || !Array.isArray(data.saved) || !Array.isArray(data.skipped)) {
		throw new ApiResponseError('The flag save came without saved and skipped arrays; check the server\'s version.')
	}
	return { saved: data.saved as number[], skipped: data.skipped as FlagAnswer['skipped'] }
}

/** The flags of a lookup answer, or an error when it has another shape. */
function heldOf(data: unknown): HeldFlag[] {
	const flags = isRecord(data) && Array.isArray(data.flags) ? data.flags as unknown[] : null
	if (flags === null || !flags.every(isHeldFlag)) {
		throw new ApiResponseError('The flag lookup came without a valid flags array; check the server\'s version.')
	}
	return flags
}

/** Whether a lookup item has the fields of a held flag. */
function isHeldFlag(item: unknown): item is HeldFlag {
	return isRecord(item) && typeof item.fileId === 'number' && (FLAGS as readonly unknown[]).includes(item.flag) && typeof item.keepRaw === 'boolean' && typeof item.updatedAt === 'number'
}
