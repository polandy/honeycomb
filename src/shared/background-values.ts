// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'

import { computed, onScopeDispose, ref, shallowRef, triggerRef, watch } from 'vue'
import { byFileId, saveQueue } from '../logic/save-queue.ts'
import { runPool } from '../logic/work-pool.ts'
import { fireAndLog } from './fire-and-log.ts'
import { logger } from './logger.ts'

/** How many computed values one save carries while computing goes on (ADR 0024). */
const SAVE_BATCH = 100

/** A file version: a new etag means new pixels. */
export const versionKey = (member: ListingEntry) => `${member.fileId}:${member.etag}`

/** Where a member's value stands: listed or computed, failed in this visit, or still to compute. */
export type ValueState = 'done' | 'failed' | 'pending'

/** A value the browser computes per file version and saves to the server: how, what it saves and how failures are logged. */
export interface BackgroundJob<Value, Row extends { readonly fileId: number }> {
	readonly compute: (member: ListingEntry) => Promise<Value>
	readonly save: (rows: readonly Row[]) => Promise<unknown>
	readonly wait: (seconds: number) => Promise<void>
	/** The row saved for a computed value. */
	readonly row: (member: ListingEntry, value: Value) => Row
	/** Whether the listing already delivered the member's value. */
	readonly listed: (member: ListingEntry) => boolean
	/** The log messages of a failed compute and a failed save. */
	readonly failures: { readonly compute: string, readonly save: string }
	/** Called with each computed value and its file version. */
	readonly computed?: (key: string, value: Value) => void
	/** Called once no value is left to compute. */
	readonly settled?: () => void
	/** How many values are computed at once; one when unset (SERIES-003.32). */
	readonly concurrency?: number
}

/** Computes the missing values of `members` in the background and saves them in batches; failures count for this visit only (SERIES-003.12, .13, .27, SERIES-006.15–.18). */
export function useBackgroundValues<Value, Row extends { readonly fileId: number }>(job: BackgroundJob<Value, Row>, members: () => readonly ListingEntry[], ready: () => boolean = () => true) {
	const values = shallowRef(new Map<string, Value>())
	const failed = shallowRef(new Set<string>())
	const saveFailed = ref(false)
	let pending: ListingEntry[] = []
	const unsaved: Row[] = []
	let running = false
	let saving = false
	let closed = false
	const computing = new Set<string>()
	const queue = saveQueue<Row, number>(async (rows) => {
		await job.save(rows)
	}, { key: byFileId, wait: job.wait })

	/** Saves one batch at a time: full batches while computing goes on, the rest once it stops. */
	function save() {
		if (saving || !(unsaved.length >= SAVE_BATCH || (!running && unsaved.length > 0))) {
			return
		}
		saving = true
		const batch = unsaved.splice(0, SAVE_BATCH)
		fireAndLog(queue(batch).then((result) => {
			saveFailed.value = !result.ok
			if (!result.ok) {
				logger.warn(job.failures.save, { error: result.error, count: batch.length })
			}
			saving = false
			save()
		}), 'Could not save the background values')
	}

	/** Keeps a computed value and saves it with the next batch; a throwing delivery counts the value as failed. */
	function store(member: ListingEntry, value: Value) {
		const key = versionKey(member)
		computing.delete(key)
		let row: Row
		try {
			row = job.row(member, value)
			job.computed?.(key, value)
		} catch (error) {
			fail(member, error)
			return
		}
		values.value.set(key, value)
		triggerRef(values)
		unsaved.push(row)
		save()
	}

	/** Logs a failed compute; the file version is not computed again in this visit. */
	function fail(member: ListingEntry, error: unknown) {
		computing.delete(versionKey(member))
		failed.value.add(versionKey(member))
		triggerRef(failed)
		logger.warn(job.failures.compute, { error, fileId: member.fileId })
	}

	/** Hands the pending members out in turn, so the tile loads keep their priority (SERIES-003.26), computing a few at once and saving as it goes (SERIES-003.32). */
	async function drain() {
		running = true
		const run = (member: ListingEntry) => {
			computing.add(versionKey(member))
			return job.compute(member)
		}
		try {
			while (pending.length > 0 && !closed) {
				await runPool({ next: () => pending.shift(), run, done: store, failed: fail, cancelled: () => closed }, job.concurrency ?? 1)
			}
		} finally {
			running = false
		}
		save()
		job.settled?.()
	}

	/** Where the member's value stands. */
	function stateOf(member: ListingEntry): ValueState {
		const key = versionKey(member)
		if (job.listed(member) || values.value.has(key)) {
			return 'done'
		}
		return failed.value.has(key) ? 'failed' : 'pending'
	}

	const shown = computed(() => members())
	watch([shown, ready], ([list, isReady]) => {
		pending = isReady ? list.filter((member) => stateOf(member) === 'pending' && !computing.has(versionKey(member))) : []
		if (!running && pending.length > 0) {
			fireAndLog(drain(), 'Could not drain the background values')
		}
	}, { immediate: true })
	onScopeDispose(() => {
		closed = true
		pending = []
	}, true)

	return {
		stateOf,
		/** The value computed for the member's file version in this visit, if any. */
		computedOf: (member: ListingEntry): Value | undefined => values.value.get(versionKey(member)),
		/** The computed values by file version. */
		values,
		/** Whether the last save failed. */
		saveFailed,
	}
}
