// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { createThumbCache } from '../../../../src/logic/edit/thumb-cache.ts'

const thumb = (name: string, bytes: number) => ({ name, bytes })
const names = (entries: readonly { readonly name: string }[]) => entries.map(({ name }) => name)

describe('the cache of edited thumbnails', () => {
	// spec: EDIT-007.13
	it('holds up to its bound and lets the least recently used leave first', () => {
		const cache = createThumbCache<ReturnType<typeof thumb>>(10)
		expect(names(cache.put('a', thumb('a', 4)))).toEqual([])
		expect(names(cache.put('b', thumb('b', 3)))).toEqual([])
		expect(names(cache.put('c', thumb('c', 3)))).toEqual([])
		expect(cache.get('a')?.name).toBe('a')

		expect(names(cache.put('d', thumb('d', 5)))).toEqual(['b', 'c'])

		expect(['a', 'b', 'c', 'd'].map((key) => cache.get(key)?.name ?? null)).toEqual(['a', null, null, 'd'])
	})

	// spec: EDIT-007.13
	it('does not keep an entry larger than the bound, and keeps the others', () => {
		const cache = createThumbCache<ReturnType<typeof thumb>>(10)
		cache.put('a', thumb('a', 10))

		expect(names(cache.put('large', thumb('large', 11)))).toEqual(['large'])

		expect([cache.get('large'), cache.get('a')?.name]).toEqual([null, 'a'])
	})

	it('gives back the entry another one replaces, and counts only the new one', () => {
		const cache = createThumbCache<ReturnType<typeof thumb>>(10)
		cache.put('a', thumb('old', 8))

		expect(names(cache.put('a', thumb('new', 6)))).toEqual(['old'])
		expect(names(cache.put('b', thumb('b', 4)))).toEqual([])
		expect(cache.get('a')?.name).toBe('new')
	})
})
