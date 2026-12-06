// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { StoredDecision } from '../logic/decision.ts'
import type { Schedule } from '../logic/long-press.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { SidecarEtagItem } from '../logic/sidecar-etags.ts'
import type { StatsCounts } from '../logic/stats-counts.ts'
import type { FlagApi, FlagItem } from './flags-api.ts'

import { computed, shallowRef } from 'vue'
import { PartialFlagsError } from '../logic/partial-flags-error.ts'
import { waitSeconds } from '../logic/retry-after.ts'
import { byFileId, PartialSaveError, saveQueue } from '../logic/save-queue.ts'
import { summedCounts } from '../logic/stats-counts.ts'
import { FLAG_FLUSH_TIMEOUT_MS, FlagsStillSavingError } from '../logic/timed-request.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'

/** The flag fields of a row, as the endpoints take them. */
const itemOf = ({ fileId, flag, keepRaw }: StoredDecision): FlagItem => ({ fileId, flag, keepRaw })

/** The cull's flag saves and sidecar ETag records, and the take-over of pictures seen for the first time (XMP-003.34, .38, .45). */
export function useCullFlags(api: FlagApi, schedule: Schedule = browserSchedule) {
	const etags = new Map<PictureId, string | null>()
	// What the saves not yet sent count, summed per file so a coalesced save loses none.
	const counted = new Map<PictureId, StatsCounts>()
	const sentItems = new WeakMap<readonly FlagItem[], FlagItem[]>()
	const skippedIds = new Set<PictureId>()
	const outstanding = new Set<Promise<unknown>>()
	let etagTail: Promise<unknown> = Promise.resolve()
	const queued = shallowRef(0)
	const recording = shallowRef(0)

	/** The rows with the counts they carry, taken from what waits; the same items again when a limited save is sent again. */
	function itemsOf(rows: readonly FlagItem[]): FlagItem[] {
		const known = sentItems.get(rows)
		if (known !== undefined) {
			return known
		}
		const items = rows.map((row) => {
			const own = counted.get(row.fileId)
			counted.delete(row.fileId)
			return own === undefined ? row : { ...row, counts: own }
		})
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

	const queue = saveQueue<FlagItem, PictureId>(async (rows, keepalive) => {
		const items = itemsOf(rows)
		const { skipped } = await api.save(items, { keepalive }).catch((error: unknown) => {
			throw error instanceof PartialFlagsError ? partialSave(rows, error) : error
		})
		rows.forEach(({ fileId }) => skippedIds.delete(fileId))
		skipped.forEach(({ fileId }) => skippedIds.add(fileId))
		if (skipped.length > 0) {
			logger.warn('The server did not save some flags; they are taken back', { skipped })
		}
	}, { key: byFileId, wait: waitSeconds(schedule), onPending: (rows) => (queued.value = rows) })

	/** Saves the rows' flags, each with its counts by file id, one save at a time with the saves queued meanwhile coalesced; answers the file ids not saved, those no later save stored when the save fails (XMP-008.17, STATS-001). */
	function save(rows: readonly StoredDecision[], counts: ReadonlyMap<PictureId, StatsCounts> = new Map()): Promise<ReadonlySet<PictureId>> {
		const items = rows.map(itemOf)
		items.forEach(({ fileId }) => {
			const own = counts.get(fileId)
			if (own !== undefined) {
				counted.set(fileId, summedCounts(counted.get(fileId) ?? {}, own))
			}
		})
		const saved = queue(items).then((result) => {
			if (result.ok) {
				return new Set(items.filter(({ fileId }) => skippedIds.has(fileId)).map(({ fileId }) => fileId))
			}
			logger.error('Could not save the flags; they are taken back', { error: result.error })
			return new Set(result.unsaved.map(({ fileId }) => fileId))
		})
		outstanding.add(saved)
		fireAndLog(saved.finally(() => outstanding.delete(saved)), 'Could not save the flags')
		return saved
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

	/** Records the sidecar ETags on their rows after the saves before, and keeps them for the session; a failure is only logged (XMP-003.45, .46). */
	function record(items: readonly SidecarEtagItem[]) {
		if (items.length === 0) {
			return
		}
		items.forEach(({ fileId, sidecarEtag }) => etags.set(fileId, sidecarEtag))
		recording.value += items.length
		etagTail = Promise.all([etagTail, ...outstanding]).then(() => api.saveSidecarEtags(items)).then(({ skipped }) => {
			if (skipped.length > 0) {
				logger.warn('The server did not record some sidecar ETags', { skipped })
			}
		}, (error: unknown) => logger.warn('Could not record the sidecar ETags; the next visit compares the old ones', { error })).finally(() => (recording.value -= items.length))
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

	return { save, takeOver, record, knownEtags, flush, hide, pending }
}
