// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { LOOKALIKE_SCOPE_KEY, useLookalikeGroup } from '../../src/loupe/use-lookalike-group.ts'

/** A storage in memory, as the browser's. */
function memory(values: Record<string, string> = {}) {
	const store = new Map(Object.entries(values))
	return { store, storage: () => ({ getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value), removeItem: (key: string) => void store.delete(key) }) }
}

describe('useLookalikeGroup', () => {
	// spec: LOUPE-005.6
	it('opens on a photo and closes', () => {
		const group = useLookalikeGroup(memory().storage)

		expect(group.photo.value).toBeNull()
		group.open('IMG_1')
		expect(group.photo.value).toBe('IMG_1')
		group.close()

		expect(group.photo.value).toBeNull()
	})

	// spec: LOUPE-005.10
	it('starts with every scope part on and keeps a switch for the next visit', () => {
		const { store, storage } = memory()
		const group = useLookalikeGroup(storage)

		expect(group.scope.value).toEqual({ own: true, siblings: true, parent: true })
		group.setScope({ own: true, siblings: false, parent: true })

		expect(group.scope.value).toEqual({ own: true, siblings: false, parent: true })
		expect(store.get(LOOKALIKE_SCOPE_KEY)).toBe('own,parent')
		expect(useLookalikeGroup(storage).scope.value).toEqual({ own: true, siblings: false, parent: true })
	})

	// spec: LOUPE-005.10
	it('keeps the switch for this visit where site data is blocked', () => {
		const blocked = () => {
			throw new Error('blocked')
		}
		const group = useLookalikeGroup(blocked)
		group.setScope({ own: false, siblings: true, parent: true })

		expect(group.scope.value).toEqual({ own: false, siblings: true, parent: true })
	})
})
