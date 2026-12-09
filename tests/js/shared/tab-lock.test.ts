// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { tabLock } from '../../../src/shared/tab-lock.ts'

/** Web Locks of one name across tabs: each request is granted after the one before released. */
function fakeLocks() {
	let tail: Promise<unknown> = Promise.resolve()
	const names: string[] = []
	return {
		names,
		request: (name: string, callback: () => Promise<unknown>) => {
			names.push(name)
			const granted = tail.then(callback)
			tail = granted.catch(() => undefined)
			return granted
		},
	}
}

describe('a lock shared by the tabs', () => {
	// spec: DELETE-005.37
	it('grants the second holder only once the first released', async () => {
		const locks = fakeLocks()
		const lock = tabLock('honeycomb.deleteQueue.alice', locks)

		const first = await lock()
		let secondGranted = false
		const second = lock().then((release) => {
			secondGranted = true
			return release
		})
		await flushPromises()
		expect(secondGranted).toBe(false)

		first()
		;(await second)()
		expect(secondGranted).toBe(true)
		expect(locks.names).toEqual(['honeycomb.deleteQueue.alice', 'honeycomb.deleteQueue.alice'])
	})

	it('grants at once where the browser has no Web Locks', async () => {
		const release = await tabLock('honeycomb.deleteQueue.alice', undefined)()

		expect(() => release()).not.toThrow()
	})
})
