// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { OrphanedSidecar, OrphanedSidecarAnswer, OrphanedSidecarPage, OrphanedSidecarReport } from '../logic/orphaned-sidecars.ts'

import { computed, ref, shallowRef } from 'vue'
import { groupByFolder, moveReport } from '../logic/orphaned-sidecars.ts'
import { ADAPTIVE_BATCHES, nextBatchSize } from '../logic/request-chunks.ts'
import { MAX_RETRY_AFTER_SECONDS, RateLimitedError } from '../logic/retry-after.ts'
import { logger } from '../shared/logger.ts'

type TrashedSidecar = Pick<OrphanedSidecar, 'fileId' | 'etag'>

/** What the page needs from the server, a wait and a clock in milliseconds. */
export interface OrphanedSidecarSeams {
	readonly scan: (path: string, cursor: string) => Promise<OrphanedSidecarPage>
	readonly trash: (sidecars: readonly TrashedSidecar[]) => Promise<OrphanedSidecarAnswer[]>
	readonly wait: (seconds: number) => Promise<void>
	readonly now: () => number
}

/** Where the page stands: nothing listed, scanning, a list waiting for the confirmation, moving, or moved. */
export type OrphanedSidecarStatus = 'idle' | 'scanning' | 'found' | 'moving' | 'done'

/** Scans a folder for orphaned sidecars and moves the found list to the trash bin only when asked (XMP-009). */
export function useOrphanedSidecars(seams: OrphanedSidecarSeams) {
	const status = ref<OrphanedSidecarStatus>('idle')
	const problem = ref<'scan' | 'trash' | null>(null)
	const found = shallowRef<OrphanedSidecar[]>([])
	const report = shallowRef<OrphanedSidecarReport | null>(null)
	let run = 0

	/** Forgets the list, and the pages of a scan still under way. */
	function drop() {
		run++
		status.value = 'idle'
		problem.value = null
		found.value = []
		report.value = null
	}

	/** Lists every orphaned sidecar below `path`, page after page; a new scan or a drop ends it. */
	async function scan(path: string) {
		drop()
		const own = run
		status.value = 'scanning'
		const sidecars: OrphanedSidecar[] = []
		let cursor: string | null = ''
		try {
			while (cursor !== null) {
				const page: OrphanedSidecarPage = await seams.scan(path, cursor)
				if (own !== run) {
					return
				}
				sidecars.push(...page.sidecars)
				cursor = page.nextCursor
			}
		} catch (error) {
			if (own === run) {
				logger.error('Could not look for orphaned sidecars.', { error })
				status.value = 'idle'
				problem.value = 'scan'
			}
			return
		}
		found.value = sidecars
		status.value = 'found'
	}

	/** Moves the found list to the trash bin in requests sized by their answer time; a request that fails twice stops it (XMP-009.12, .15, .16). */
	async function move() {
		if (status.value !== 'found') {
			return
		}
		status.value = 'moving'
		const sent = found.value
		const answers: OrphanedSidecarAnswer[] = []
		let size = ADAPTIVE_BATCHES.first
		for (let start = 0; start < sent.length;) {
			const batch = sent.slice(start, start + size).map(({ fileId, etag }) => ({ fileId, etag }))
			const began = seams.now()
			try {
				const { answer, retried } = await trashOnceMore(batch)
				answers.push(...answer)
				size = retried ? ADAPTIVE_BATCHES.first : nextBatchSize(size, seams.now() - began)
			} catch (error) {
				logger.error('Could not move orphaned sidecars to the trash bin.', { error })
				problem.value = 'trash'
				break
			}
			start += batch.length
		}
		report.value = moveReport(sent, answers)
		found.value = []
		status.value = 'done'
	}

	/** Sends one request, once more after a failure; a second failure rejects. */
	async function trashOnceMore(batch: readonly TrashedSidecar[]): Promise<{ answer: OrphanedSidecarAnswer[], retried: boolean }> {
		try {
			return { answer: await trashLimited(batch), retried: false }
		} catch (error) {
			logger.warn('A trash request for orphaned sidecars failed; sending it once more.', { error })
			return { answer: await trashLimited(batch), retried: true }
		}
	}

	/** Sends one request until the server no longer limits it, waiting as each `429` asks. */
	async function trashLimited(batch: readonly TrashedSidecar[]): Promise<OrphanedSidecarAnswer[]> {
		for (;;) {
			try {
				return await seams.trash(batch)
			} catch (error) {
				if (!(error instanceof RateLimitedError)) {
					throw error
				}
				await seams.wait(Math.min(error.seconds, MAX_RETRY_AFTER_SECONDS))
			}
		}
	}

	return { status, problem, list: computed(() => groupByFolder(found.value)), report, scan, move, drop }
}
