// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ScanApi } from '../../../src/selection-folders/scan-run.ts'
import type { LatestScan, ScanStatus } from '../../../src/selection-folders/selection-folders-api.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { useSelectionFolderScan } from '../../../src/selection-folders/scan-run.ts'
import { latest, scanStatus } from './selection-folders-fixtures.ts'

/** A status `done` of 4 in the match pass, or the finished scan at 4. */
function at(done: number, overrides: Partial<ScanStatus> = {}): ScanStatus {
	const finished = done >= 4
	return scanStatus({ pass: finished ? 'done' : 'match', done: finished, scannedAt: finished ? 9 : null, copies: 4, finished: done >= 2 ? [100] : [], passes: { library: { done: 3, total: 3 }, copies: { done: 4, total: 4 }, match: { done, total: 4 } }, ...overrides })
}

/** An api whose run answers one chunk more each call and keeps every call. */
function fakeApi(options: { latest?: () => Promise<LatestScan>, run?: (calls: number) => Promise<ScanStatus> } = {}) {
	const calls: string[] = []
	let runs = 0
	const api: ScanApi = {
		start: async (folderIds) => {
			calls.push(`start ${folderIds.join(',')}`)
			return at(0)
		},
		run: async (scanId) => {
			calls.push(`run ${scanId}`)
			runs++
			return options.run === undefined ? at(runs) : options.run(runs)
		},
		stop: async () => {
			calls.push('stop')
			return at(runs, { stopped: true, done: true })
		},
		latest: async () => {
			calls.push('latest')
			return options.latest === undefined ? latest() : options.latest()
		},
	}
	return { api, calls }
}

/** A promise settled by hand, so a test holds a chunk in flight. */
function gate<T>() {
	let settle!: (value: T) => void
	const promise = new Promise<T>((resolve) => {
		settle = resolve
	})
	return { promise, settle }
}

describe('useSelectionFolderScan', () => {
	// spec: SELFOLDERS-002.14
	it('runs chunk after chunk until the scan is done and reads the finished folders while it runs', async () => {
		const { api, calls } = fakeApi()
		const scan = useSelectionFolderScan(api, () => undefined)

		const running = scan.start([100, 200])
		expect(scan.status.value).toBe('running')
		await running

		expect(calls).toEqual(['start 100,200', 'latest', 'run scan1', 'run scan1', 'latest', 'run scan1', 'run scan1', 'latest'])
		expect(scan.status.value).toBe('done')
		expect(scan.job.row()).toEqual({ title: 'Selection folder scan', status: 'done', done: 4, total: 4, detail: '', pausable: true })
	})

	// spec: SELFOLDERS-002.15
	it('sends no chunk while paused and goes on from the same place on Resume', async () => {
		const chunk = gate<ScanStatus>()
		const { api, calls } = fakeApi({ run: async (runs) => (runs === 1 ? chunk.promise : at(runs)) })
		const scan = useSelectionFolderScan(api, () => undefined)
		const running = scan.start([100])
		await flushPromises()

		scan.job.pause!()
		expect(scan.status.value).toBe('pausing')
		chunk.settle(at(1))
		await flushPromises()
		expect(scan.status.value).toBe('paused')
		const sent = calls.length
		await flushPromises()
		expect(calls).toHaveLength(sent)
		expect(scan.place.value).toEqual({ pass: 'match', level: 1, done: 1, total: 4 })

		scan.job.resume!()
		await running
		expect(scan.status.value).toBe('done')
		expect(calls.filter((call) => call.startsWith('run'))).toHaveLength(4)
	})

	// spec: SELFOLDERS-002.15
	it('stops after the chunk in flight, also from a pause', async () => {
		const chunk = gate<ScanStatus>()
		const { api, calls } = fakeApi({ run: async (runs) => (runs === 1 ? chunk.promise : at(runs)) })
		const scan = useSelectionFolderScan(api, () => undefined)
		const running = scan.start([100])
		await flushPromises()

		scan.stop()
		expect(scan.status.value).toBe('stopping')
		chunk.settle(at(1))
		await running

		expect(calls.slice(-2)).toEqual(['stop', 'latest'])
		expect(calls.filter((call) => call.startsWith('run'))).toHaveLength(1)
		expect(scan.status.value).toBe('stopped')

		const paused = fakeApi()
		const second = useSelectionFolderScan(paused.api, () => undefined)
		const again = second.start([100])
		second.pause()
		await flushPromises()
		expect(second.status.value).toBe('paused')
		second.job.stop()
		await again
		expect(second.status.value).toBe('stopped')
		expect(paused.calls).toContain('stop')
	})

	// spec: SELFOLDERS-002.16
	it('offers the scan a reload left and goes on from the place the server kept', async () => {
		const { api, calls } = fakeApi({ latest: async () => ({ ...latest(), scan: at(2) }), run: async () => at(4) })
		const scan = useSelectionFolderScan(api, () => undefined)

		await scan.reload()
		expect(scan.load.value).toBe('ready')
		expect(scan.interrupted.value).toBe(true)
		expect(scan.job.row()).toBeNull()

		await scan.resume()
		expect(calls).toEqual(['latest', 'latest', 'run scan1', 'latest'])
		expect(scan.status.value).toBe('done')
		expect(scan.interrupted.value).toBe(false)
	})

	// spec: SELFOLDERS-001.5
	it('reports a failed load and a failed chunk', async () => {
		const errors: unknown[] = []
		const failure = new Error('offline')
		const { api } = fakeApi({ latest: async () => Promise.reject(failure), run: async () => Promise.reject(failure) })
		const scan = useSelectionFolderScan(api, (error) => errors.push(error))

		await scan.reload()
		expect(scan.load.value).toBe('failed')
		await scan.start([100])
		expect(scan.status.value).toBe('failed')
		expect(errors).toEqual([failure, failure, failure])

		scan.dismiss()
		expect(scan.status.value).toBe('idle')
	})

	// spec: SELFOLDERS-002.15
	it('ignores Pause, Stop and Resume when nothing runs', async () => {
		const { api, calls } = fakeApi()
		const scan = useSelectionFolderScan(api, () => undefined)

		scan.pause()
		scan.stop()
		await scan.resume()

		expect(scan.status.value).toBe('idle')
		expect(calls).toEqual([])
		expect(scan.place.value).toBeNull()
	})
})
