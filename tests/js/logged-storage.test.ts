// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { loggedStorage } from '../../src/shared/logged-storage.ts'

/** A storage whose every access throws like a full or turned-off `sessionStorage`. */
function broken(): never {
	throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
}

describe('loggedStorage', () => {
	// spec: MOVE-003.14
	it('reads, writes and removes through the storage', () => {
		const items = new Map<string, string>()
		const store = loggedStorage(() => ({ getItem: (key) => items.get(key) ?? null, setItem: (key, value) => void items.set(key, value), removeItem: (key) => void items.delete(key) }), () => {})

		store.write('a', '1')
		expect(store.read('a')).toBe('1')
		store.remove('a')
		expect(store.read('a')).toBeNull()
	})

	// spec: MOVE-003.14
	it('ignores every storage error and logs only the first', () => {
		const logged: unknown[] = []
		const store = loggedStorage(broken, (error) => logged.push(error))

		store.write('a', '1')
		expect(store.read('a')).toBeNull()
		store.remove('a')

		expect(logged).toHaveLength(1)
		expect(logged[0]).toBeInstanceOf(DOMException)
		expect((logged[0] as DOMException).name).toBe('QuotaExceededError')
	})
})
