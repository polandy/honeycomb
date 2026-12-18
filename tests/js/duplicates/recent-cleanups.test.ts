// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CleanupRun } from '../../../src/logic/cleanup-runs.ts'

import { describe, expect, it } from 'vitest'
import { useRecentCleanups } from '../../../src/duplicates/recent-cleanups.ts'

const run = (left: number): CleanupRun => ({ run: 'abcdefgh12345678', at: 100, copies: 2, files: 2, bytes: 200, folders: [], left, restored: 2 - left, gone: 0 })

describe('useRecentCleanups', () => {
	// spec: DUPLICATES-006.18
	it('restores a run by its key and lists the runs again', async () => {
		const calls: string[] = []
		let left = 2
		const recent = useRecentCleanups({
			list: async () => {
				calls.push('list')
				return [run(left)]
			},
			restore: async (key) => {
				calls.push(`restore ${key}`)
				left = 0
				return { restored: 2, gone: 0, failed: 0 }
			},
		})
		await recent.reload()

		await recent.restore('abcdefgh12345678')

		expect(calls).toEqual(['list', 'restore abcdefgh12345678', 'list'])
		expect(recent.runs.value).toEqual([run(0)])
		expect(recent.lastRestore.value).toEqual({ run: 'abcdefgh12345678', counts: { restored: 2, gone: 0, failed: 0 } })
		expect(recent.restoring.value).toBeNull()
	})

	// spec: DUPLICATES-006.18
	it('says a failed restore and a failed listing, keeping what was listed', async () => {
		let fail = false
		const recent = useRecentCleanups({
			list: async () => (fail ? Promise.reject(new Error('offline')) : [run(2)]),
			restore: async () => Promise.reject(new Error('offline')),
		})
		await recent.reload()
		fail = true

		await recent.restore('abcdefgh12345678')

		expect(recent.lastRestore.value).toEqual({ run: 'abcdefgh12345678', counts: null })
		expect(recent.failed.value).toBe(true)
		expect(recent.runs.value).toEqual([run(2)])
	})

	// spec: DUPLICATES-006.18
	it('sends no second restore while one runs', async () => {
		const calls: string[] = []
		let release: () => void = () => {}
		const recent = useRecentCleanups({
			list: async () => [],
			restore: async () => {
				calls.push('restore')
				await new Promise<void>((resolve) => {
					release = resolve
				})
				return { restored: 0, gone: 0, failed: 0 }
			},
		})

		const first = recent.restore('a')
		await recent.restore('b')
		release()
		await first

		expect(calls).toEqual(['restore'])
	})
})
