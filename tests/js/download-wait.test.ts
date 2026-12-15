// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { DownloadState } from '../../src/api/index.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { DOWNLOAD_POLL_MS, DOWNLOAD_WAIT_MS, waitForDownload } from '../../src/download/download-wait.ts'
import { fakeScheduler } from './fake-scheduler.ts'

/** Reads the given states in turn, then keeps the last; a thrown error stands for a failed read. */
function reader(states: (DownloadState | Error)[]) {
	const reads: number[] = []
	return {
		reads,
		read: async (): Promise<DownloadState> => {
			reads.push(reads.length)
			const next = states[Math.min(reads.length - 1, states.length - 1)]!
			if (next instanceof Error) {
				throw next
			}
			return next
		},
	}
}

/** Fires the scheduled poll `times` times, letting each read settle. */
async function poll(fire: () => void, times: number) {
	for (let each = 0; each < times; each++) {
		fire()
		await flushPromises()
	}
}

describe('waitForDownload', () => {
	// spec: DOWNLOAD-001.18
	it('asks after each poll interval until the ticket is no longer waiting', async () => {
		const { schedule, timers, fire } = fakeScheduler()
		const states = reader(['waiting', 'waiting', 'started'])
		let result: DownloadState | null = null
		void waitForDownload(states.read, schedule).then((state) => {
			result = state
		})
		await flushPromises()

		expect(states.reads).toHaveLength(0)
		await poll(fire, 3)

		expect(result).toBe('started')
		expect(states.reads).toHaveLength(3)
		expect(timers.every((timer) => timer.ms === DOWNLOAD_POLL_MS)).toBe(true)
	})

	// spec: DOWNLOAD-001.18
	it('answers unreadable and failed as the server says', async () => {
		for (const state of ['unreadable', 'failed', 'expired'] as const) {
			const { schedule, fire } = fakeScheduler()
			const waited = waitForDownload(reader([state]).read, schedule)
			await poll(fire, 1)

			await expect(waited).resolves.toBe(state)
		}
	})

	// spec: DOWNLOAD-001.18
	it('keeps asking through a failed read and gives up as expired after the wait', async () => {
		const { schedule, timers, fire } = fakeScheduler()
		const states = reader([new Error('offline'), 'waiting'])
		let result: DownloadState | null = null
		void waitForDownload(states.read, schedule).then((state) => {
			result = state
		})
		const polls = DOWNLOAD_WAIT_MS / DOWNLOAD_POLL_MS

		await poll(fire, polls - 1)
		expect(result).toBeNull()
		await poll(fire, 1)

		expect(result).toBe('expired')
		expect(states.reads).toHaveLength(polls)
		expect(timers.filter((timer) => !timer.cancelled)).toHaveLength(0)
	})

	// spec: DOWNLOAD-001.18
	it('ends on the first answer after a failed read', async () => {
		const { schedule, fire } = fakeScheduler()
		const waited = waitForDownload(reader([new Error('offline'), 'started']).read, schedule)
		await poll(fire, 2)

		await expect(waited).resolves.toBe('started')
	})
})
