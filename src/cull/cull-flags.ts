// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { StoredDecision } from '../logic/decision.ts'
import type { FlagState, SentFlag } from '../logic/flag-settle.ts'
import type { Schedule } from '../logic/long-press.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { SidecarEtagItem } from '../logic/sidecar-etags.ts'
import type { StatsCounts } from '../logic/stats-counts.ts'
import type { FlagAnswer, FlagApi, FlagItem } from './flags-api.ts'

import { computed, shallowRef } from 'vue'
import { isUnanswered, settledFlags } from '../logic/flag-settle.ts'
import { flagsBody } from '../logic/flags-body.ts'
import { PartialFlagsError } from '../logic/partial-flags-error.ts'
import { waitSeconds } from '../logic/retry-after.ts'
import { byFileId, encodedBytes, PartialSaveError, saveQueue } from '../logic/save-queue.ts'
import { summedCounts } from '../logic/stats-counts.ts'
import { FLAG_FLUSH_TIMEOUT_MS, FlagsStillSavingError } from '../logic/timed-request.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'
import { pageSession } from '../shared/page-session.ts'

/** The flag fields of a row, as the endpoints take them. */
const itemOf = ({ fileId, flag, keepRaw }: SentFlag): FlagItem => ({ fileId, flag, keepRaw })

/** The cull's flag saves, numbered in the page's save order, and sidecar ETag records, and the take-over of pictures seen for the first time (XMP-003.34, .38, .45, DECISIONS-001.51). */
export function useCullFlags(api: FlagApi, schedule: Schedule = browserSchedule, session: string = pageSession()) {
	const etags = new Map<PictureId, string | null>()
	// What the saves not yet sent count, summed per file so a coalesced save loses none.
	const counted = new Map<PictureId, StatsCounts>()
	const sentItems = new WeakMap<readonly FlagItem[], FlagItem[]>()
	// The number of each save, kept when a limited save is sent again.
	const numbers = new WeakMap<readonly FlagItem[], number>()
	let lastNumber = 0
	const skippedIds = new Set<PictureId>()
	// The state the server holds of each row a save without an answer did not store (DECISIONS-001.44).
	const heldStates = new Map<PictureId, FlagState>()
	// The rows whose take-over from a changed sidecar is not saved: their ETag must keep telling the change (XMP-003.62).
	const notTakenOver = new Set<PictureId>()
	const outstanding = new Set<Promise<unknown>>()
	let etagTail: Promise<unknown> = Promise.resolve()
	const queued = shallowRef(0)
	const recording = shallowRef(0)

	/** The row with the counts it carries. */
	function withCounts(row: FlagItem): FlagItem {
		const own = counted.get(row.fileId)
		return own === undefined ? row : { ...row, counts: own }
	}

	/** The rows with the counts they carry, taken from what waits; the same items again when a limited save is sent again. */
	function itemsOf(rows: readonly FlagItem[]): FlagItem[] {
		const known = sentItems.get(rows)
		if (known !== undefined) {
			return known
		}
		const items = rows.map(withCounts)
		rows.forEach(({ fileId }) => counted.delete(fileId))
		sentItems.set(rows, items)
		return items
	}

	/** The error for the queue naming the rows of the failed and unsent requests and those the saved ones skipped, after noting the skips. */
	function partialSave(rows: readonly FlagItem[], { answer, unsent, cause }: PartialFlagsError<FlagItem>): PartialSaveError<FlagItem> {
		const left = new Set([...unsent, ...answer.skipped].map(({ fileId }) => fileId))
		rows.forEach(({ fileId }) => skippedIds.delete(fileId))
		answer.skipped.forEach(({ fileId }) => skippedIds.add(fileId))
		return new PartialSaveError(rows.filter(({ fileId }) => left.has(fileId)), cause)
	}

	/** The answer of a save without one, settled by the flags the server holds of its unanswered rows; without them the save's own failure (DECISIONS-001.44). */
	async function settled(rows: readonly FlagItem[], error: unknown): Promise<FlagAnswer> {
		const partial = error instanceof PartialFlagsError ? error as PartialFlagsError<FlagItem> : null
		const failed = () => partial === null ? error : partialSave(rows, partial)
		const cause = partial === null ? error : partial.cause
		if (!isUnanswered(cause)) {
			throw failed()
		}
		const asked = partial === null ? rows : partial.unsent
		const held = await api.lookup(asked.map(({ fileId }) => fileId)).catch((lookupError: unknown) => {
			logger.warn('Could not look up the flags of a save without an answer', { error: lookupError })
			throw failed()
		})
		const settlement = settledFlags(asked, held)
		settlement.held.forEach((state, fileId) => heldStates.set(fileId, state))
		const answer = partial === null ? { saved: [], skipped: [] } : partial.answer
		if (settlement.unsaved.length > 0) {
			throw partialSave(rows, new PartialFlagsError(answer, settlement.unsaved, cause))
		}
		return { saved: [...answer.saved, ...settlement.saved.map(({ fileId }) => fileId)], skipped: answer.skipped }
	}

	/** The save order of the rows: their number from the first send on. */
	function orderOf(rows: readonly FlagItem[]) {
		const seq = numbers.get(rows) ?? ++lastNumber
		numbers.set(rows, seq)
		return { session, seq }
	}

	const queue = saveQueue<FlagItem, PictureId>(async (rows, keepalive) => {
		const items = itemsOf(rows)
		rows.forEach(({ fileId }) => heldStates.delete(fileId))
		const { skipped } = await api.save(items, { keepalive, order: orderOf(rows) }).catch((error: unknown) => settled(items, error))
		rows.forEach(({ fileId }) => skippedIds.delete(fileId))
		skipped.forEach(({ fileId }) => skippedIds.add(fileId))
		if (skipped.length > 0) {
			logger.warn('The server did not save some flags; they are taken back', { skipped })
		}
	}, { key: byFileId, rowBytes: (row) => encodedBytes(withCounts(row)) + 1, requestBytes: encodedBytes(flagsBody([], { session, seq: Number.MAX_SAFE_INTEGER })), wait: waitSeconds(schedule), onPending: (rows) => (queued.value = rows), onResendFailed: (error) => logger.warn('Could not send a save again as the page hides; the first save still answers', { error }) })

	/** Saves the rows' flags, each with its counts by file id, one save at a time with the saves queued meanwhile coalesced; answers the file ids not saved, those no later save stored when the save fails, each with the state the server holds when known (XMP-008.17, DECISIONS-001.44, STATS-001). */
	function save(rows: readonly SentFlag[], counts: ReadonlyMap<PictureId, StatsCounts> = new Map()): Promise<ReadonlyMap<PictureId, FlagState | null>> {
		const items = rows.map(itemOf)
		items.forEach(({ fileId }) => {
			const own = counts.get(fileId)
			if (own !== undefined) {
				counted.set(fileId, summedCounts(counted.get(fileId) ?? {}, own))
			}
		})
		const saved = queue(items).then((result) => {
			if (result.ok) {
				return new Map(items.filter(({ fileId }) => skippedIds.has(fileId)).map(({ fileId }) => [fileId, null]))
			}
			logger.error('Could not save the flags; they are taken back', { error: result.error })
			return new Map(result.unsaved.map(({ fileId }) => [fileId, heldStates.get(fileId) ?? null]))
		})
		outstanding.add(saved)
		fireAndLog(saved.then((unsaved) => items.filter(({ fileId }) => !unsaved.has(fileId)).forEach(({ fileId }) => notTakenOver.delete(fileId))), 'Could not note the saved flags')
		fireAndLog(saved.finally(() => outstanding.delete(saved)), 'Could not save the flags')
		return saved
	}

	/** Saves the flags taken over from changed sidecars and answers the file ids not saved; no ETag is recorded for a file until a save of its flag succeeds (XMP-003.62). */
	async function saveTakenOver(rows: readonly StoredDecision[]): Promise<ReadonlySet<PictureId>> {
		rows.forEach(({ fileId }) => notTakenOver.add(fileId))
		const unsaved = new Set((await save(rows)).keys())
		unsaved.forEach((fileId) => notTakenOver.add(fileId))
		return unsaved
	}

	/** Stores the rows where their files have no row yet, each with its sidecar's ETag when known; a failure is logged and changes nothing shown (XMP-003.36, DECISIONS-001.41). */
	function takeOver(rows: readonly StoredDecision[], sidecarEtags: ReadonlyMap<PictureId, string> = new Map()) {
		if (rows.length > 0) {
			sidecarEtags.forEach((etag, fileId) => etags.set(fileId, etag))
			api.takeOver(rows.map((row) => {
				const sidecarEtag = sidecarEtags.get(row.fileId)
				return sidecarEtag === undefined ? itemOf(row) : { ...itemOf(row), sidecarEtag }
			})).catch((error: unknown) => logger.warn('Could not take the flags over; the photos show what their sidecars state', { error }))
		}
	}

	/** Keeps the sidecar ETags for the session and records those their save did not, after the flag saves and older records before, which can add a row or an older ETag; those of a take-over not saved are left out, and a failure is only logged (XMP-003.45, .46, .62). */
	function record(items: readonly SidecarEtagItem[]) {
		items.forEach(({ fileId, sidecarEtag }) => etags.set(fileId, sidecarEtag))
		const unrecorded = items.filter(({ recorded }) => recorded !== true || outstanding.size > 0 || recording.value > 0).map(({ fileId, sidecarEtag }) => ({ fileId, sidecarEtag }))
		if (unrecorded.length === 0) {
			return
		}
		recording.value += unrecorded.length
		etagTail = Promise.all([etagTail, ...outstanding]).then(async () => {
			const held = unrecorded.filter(({ fileId }) => notTakenOver.has(fileId))
			held.forEach(({ fileId }) => etags.delete(fileId))
			const kept = unrecorded.filter((item) => !held.includes(item))
			return kept.length === 0 ? { skipped: [] } : api.saveSidecarEtags(kept)
		}).then(({ skipped }) => {
			if (skipped.length > 0) {
				logger.warn('The server did not record some sidecar ETags', { skipped })
			}
		}, (error: unknown) => logger.warn('Could not record the sidecar ETags; the next visit compares the old ones', { error })).finally(() => (recording.value -= unrecorded.length))
	}

	/** The sidecar ETags recorded in this session, by file id. */
	function knownEtags(): ReadonlyMap<PictureId, string | null> {
		return etags
	}

	/** Waits for every save sent so far to answer, and fails with `FlagsStillSavingError` when they take too long (DELETE-002.28, .31). */
	async function flush() {
		let cancel = () => {}
		const tooLong = new Promise<never>((_, reject) => {
			cancel = schedule(() => reject(new FlagsStillSavingError()), FLAG_FLUSH_TIMEOUT_MS)
		})
		try {
			await Promise.race([Promise.all([etagTail, ...outstanding]), tooLong])
		} finally {
			cancel()
		}
	}

	/** Sends the waiting flag saves at once as `keepalive`, for a hiding page (XMP-008.20). */
	function hide() {
		queue.flushNow()
	}

	/** The flag rows waiting or sent and the sidecar ETags not yet recorded (XMP-008.19). */
	const pending = computed(() => queued.value + recording.value)

	/** The flag rows waiting or sent: the decisions still saving (XMP-008.22). */
	const saving = computed(() => queued.value)

	/** Whether the server skipped the file in the save that answered last. */
	const wasSkipped = (fileId: PictureId) => skippedIds.has(fileId)

	/** Whether the file's take-over is not saved, so its sidecar's ETag must not be recorded (XMP-003.62). */
	const isTakeOverUnsaved = (fileId: PictureId) => notTakenOver.has(fileId)

	return { save, saveTakenOver, isTakeOverUnsaved, wasSkipped, takeOver, record, knownEtags, flush, hide, pending, saving }
}
