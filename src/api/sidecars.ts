// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EmbeddedXmpAnswer } from '../logic/embedded-xmp.ts'
import type { Schedule } from '../logic/long-press.ts'
import type { TimeoutStreak } from '../logic/lookup-pieces.ts'
import type { SidecarLookupAnswer, SidecarSaveAnswer, SidecarSaveItem } from '../logic/sidecar-sync.ts'
import type { OnPageHide } from '../shared/page-hide.ts'

import { generateUrl } from '@nextcloud/router'
import { askInPieces } from '../logic/lookup-pieces.ts'
import { KEEPALIVE_QUOTA, packRequests, SAVE_PACK_LIMITS } from '../logic/request-chunks.ts'
import { MAX_RETRY_AFTER_SECONDS, retryAfterSeconds } from '../logic/retry-after.ts'
import { UNREACHABLE } from '../logic/sidecar-sync.ts'
import { RequestTimeoutError, SIDECAR_TIMEOUT_MS, withTimeout } from '../logic/timed-request.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'
import { onBrowserPageHide } from '../shared/page-hide.ts'
import { API, ApiResponseError, ApiStatusError, inParallel, isRecord, requestJson } from './core.ts'

/** The most bytes handed to `String.fromCharCode` at once, well under the engines' argument limits. */
const CHARACTER_CHUNK = 0x8000

const HTTP_BAD_REQUEST = 400
const HTTP_TOO_MANY_REQUESTS = 429
const MILLISECONDS_PER_SECOND = 1000
/** The `reason` of a save refused because a sidecar's content is no XMP packet. */
const NOT_XMP = 'not-xmp'
/** The answer for a sidecar the server defers although it was asked for alone. */
const FAILED = { result: 'failed' } as const
/** The answer for a file whose request failed. */
const UNANSWERED = { result: UNREACHABLE } as const
/** The save packs in flight at once, so a large save stays within the server's write limit (XMP-003.56). */
export const SIDECAR_PARALLEL = 2
/** How often a limited pack is sent again before its sidecars fail. */
export const RETRY_LIMIT = 3
/** The pause after a limited save whose answer names no seconds. */
export const SIDECAR_RETRY_AFTER_SECONDS = 5

/** What a sidecar save waits with: the scheduler of its timeout and pauses, and the page hiding that ends a pause. */
export interface SidecarSaveOptions {
	readonly schedule?: Schedule
	readonly onHide?: OnPageHide
}

const encoder = new TextEncoder()

/** The bytes, ETag, size and mtime of each sidecar, or why it could not be read, in the order asked, packed by the listed `sizes`; ids the server deferred are asked again in the next round (ADR 0017, ADR 0032, XMP-002.20). Rejects when no request answered. */
export async function lookupSidecars(fileIds: readonly number[], sizes: ReadonlyMap<number, number> = new Map(), schedule: Schedule = browserSchedule): Promise<SidecarLookupAnswer[]> {
	const results = new Map<number, SidecarLookupAnswer>()
	const deferredBefore = new Set<number>()
	const streak: TimeoutStreak = { count: 0, error: null }
	let pending = [...fileIds]
	while (pending.length > 0) {
		const packs = packRequests(pending, (fileId) => sizes.get(fileId) ?? 0)
		const alone = new Set(packs.filter((pack) => pack.length === 1).flat())
		const answers = await answersOfPacks('sidecars/lookup', 'sidecars', packs, schedule, streak, results.size > 0)
		const deferred: number[] = []
		pending.forEach((fileId, index) => {
			const answer = answers[index]!
			if (answer.result !== 'deferred') {
				results.set(fileId, lookupAnswerOf(answer))
			} else if (alone.has(fileId) && deferredBefore.has(fileId)) {
				results.set(fileId, FAILED)
			} else {
				deferredBefore.add(fileId)
				deferred.push(fileId)
			}
		})
		pending = deferred
	}
	return fileIds.map((fileId) => results.get(fileId) as SidecarLookupAnswer)
}

/** The wire answer of each id of the packs, `unreachable` and logged for those whose request failed; rejects with the first error when none answered and nothing was `answeredBefore` (XMP-003.66). */
async function answersOfPacks(path: string, key: 'sidecars' | 'packets', packs: readonly (readonly number[])[], schedule: Schedule, streak: TimeoutStreak, answeredBefore = false): Promise<Record<string, unknown>[]> {
	const { answers, errors } = await askInPieces(packs, async (pack) => answersOf(await post(path, pack, schedule), key, pack.length), streak)
	if (errors.length > 0 && !answeredBefore && answers.every((answer) => answer === undefined)) {
		throw errors[0]!.error
	}
	if (errors.length > 0) {
		// Loaded only on a failure: the logger reads `window` on import, and the API modules load without one.
		const { logger } = await import('../shared/logger.ts')
		errors.forEach(({ files, error }) => logger.warn('Could not look up some files; they answer unreachable', { files, error }))
	}
	return answers.map((answer) => answer ?? UNANSWERED)
}

/** One lookup request of the ids, aborted after `SIDECAR_TIMEOUT_MS`. */
async function post(path: string, fileIds: readonly number[], schedule: Schedule): Promise<{ data: unknown }> {
	return { data: await withTimeout((signal) => requestJson('POST', generateUrl(`${API}/${path}`), { fileIds }, { signal }), SIDECAR_TIMEOUT_MS, schedule) }
}

/** The lookup answer of the wire form of one sidecar. */
function lookupAnswerOf(answer: Record<string, unknown>): SidecarLookupAnswer {
	return (answer.result === 'read' ? { result: 'read', bytes: fromBase64(answer.content as string), etag: answer.etag, size: answer.size, mtime: answer.mtime } : { result: answer.result }) as SidecarLookupAnswer
}

/** The XMP packet each JPEG embeds, or why there is none, in the order asked (ADR 0023). */
export async function lookupEmbeddedXmp(fileIds: readonly number[], schedule: Schedule = browserSchedule): Promise<EmbeddedXmpAnswer[]> {
	const answers = await answersOfPacks('embedded-xmp/lookup', 'packets', packRequests(fileIds, () => 0), schedule, { count: 0, error: null })
	return answers.map((answer) => (answer.result === 'read' ? { result: 'read', bytes: fromBase64(answer.content as string) } : { result: answer.result }) as EmbeddedXmpAnswer)
}

/** Saves each sidecar, existing ones only unchanged since read, and answers each one's result in order; at most `SIDECAR_PARALLEL` packs are in flight, those within the `keepalive` quota sent as `keepalive` so a hiding page still sends them; a pack timed out or still limited after `RETRY_LIMIT` pauses answers `failed` (ADR 0017, XMP-003.53, .56). */
export async function saveSidecars(items: readonly SidecarSaveItem[], limits = SAVE_PACK_LIMITS, { schedule = browserSchedule, onHide = onBrowserPageHide }: SidecarSaveOptions = {}): Promise<SidecarSaveAnswer[]> {
	const packs = packRequests(items, ({ bytes }) => bytes.length, limits)
	const page = pageHiding(onHide, schedule)
	let quota = KEEPALIVE_QUOTA
	try {
		return await inParallel(packs, SIDECAR_PARALLEL, (batch) => {
			const body = { sidecars: batch.map(({ bytes, ...item }) => ({ ...item, content: toBase64(bytes) })) }
			const size = encoder.encode(JSON.stringify(body)).length
			const keepalive = size <= quota
			if (keepalive) {
				quota -= size
			}
			return savePack(body, batch.length, { keepalive, fits: size <= KEEPALIVE_QUOTA }, schedule, page)
		}) as SidecarSaveAnswer[]
	} finally {
		page.stop()
	}
}

/** Whether the page hid since a save began, and a pause the hiding ends at once. */
function pageHiding(onHide: OnPageHide, schedule: Schedule) {
	let hidden = false
	const woken = new Set<() => void>()
	const stop = onHide(() => {
		hidden = true
		woken.forEach((wake) => wake())
	})
	const pause = (seconds: number) => new Promise<void>((resume) => {
		if (hidden) {
			resume()
			return
		}
		let cancel = () => {}
		const wake = () => {
			cancel()
			woken.delete(wake)
			resume()
		}
		cancel = schedule(wake, seconds * MILLISECONDS_PER_SECOND)
		woken.add(wake)
	})
	return { pause, hidden: () => hidden, stop }
}

/** One pack as a PUT, paused and sent again while limited; once the page hid it is sent once more as `keepalive` if it `fits`, without a pause. */
async function savePack(body: unknown, sent: number, { keepalive, fits }: { keepalive: boolean, fits: boolean }, schedule: Schedule, page: ReturnType<typeof pageHiding>): Promise<Record<string, unknown>[]> {
	const failed = () => Array.from({ length: sent }, () => ({ result: 'failed' }))
	let kept = keepalive
	let last = false
	for (let retries = 0; ; retries++) {
		try {
			return answersOf({ data: await withTimeout((signal) => requestJson('PUT', generateUrl(`${API}/sidecars`), body, { keepalive: kept, signal }), SIDECAR_TIMEOUT_MS, schedule) }, 'sidecars', sent)
		} catch (error) {
			if (error instanceof RequestTimeoutError || isNotXmp(error)) {
				return failed()
			}
			if (!(error instanceof ApiResponseError)) {
				throw new ApiResponseError('The sidecars could not be sent.', { cause: error })
			}
			if (!(error instanceof ApiStatusError) || error.status !== HTTP_TOO_MANY_REQUESTS) {
				throw error
			}
			if (last || retries === RETRY_LIMIT) {
				return failed()
			}
			await page.pause(Math.min(retryAfterSeconds(error.retryAfter, SIDECAR_RETRY_AFTER_SECONDS), MAX_RETRY_AFTER_SECONDS))
			if (page.hidden()) {
				last = true
				kept = fits
			}
		}
	}
}

/** Whether a refusal is a `400` of content that is no XMP packet; the server wrote nothing. */
function isNotXmp(error: unknown): boolean {
	return error instanceof ApiStatusError && error.status === HTTP_BAD_REQUEST && isRecord(error.body) && error.body.error === 'request' && error.body.reason === NOT_XMP
}

/** The answers under `key` of a response, one per item sent. */
function answersOf({ data }: { data: unknown }, key: 'sidecars' | 'packets', sent: number): Record<string, unknown>[] {
	const answers = isRecord(data) ? data[key] : undefined
	if (!Array.isArray(answers) || answers.length !== sent) {
		throw new ApiResponseError(`The ${key} response came without an answer for each file; check the server's version.`)
	}
	return answers as Record<string, unknown>[]
}

/** The bytes in base64, as the sidecar endpoints carry them. */
function toBase64(bytes: Uint8Array): string {
	let binary = ''
	for (let start = 0; start < bytes.length; start += CHARACTER_CHUNK) {
		binary += String.fromCharCode(...bytes.subarray(start, start + CHARACTER_CHUNK))
	}
	return btoa(binary)
}

/** The bytes of base64 text. */
function fromBase64(text: string): Uint8Array {
	return Uint8Array.from(atob(text), (character) => character.charCodeAt(0))
}
