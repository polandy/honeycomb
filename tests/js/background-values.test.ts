// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { BackgroundJob } from '../../src/shared/background-values.ts'

import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { shallowRef } from 'vue'
import { useBackgroundValues } from '../../src/shared/background-values.ts'
import { logger } from '../../src/shared/logger.ts'
import { listingEntry } from './logic/listing-entries.ts'
import { fakeHasher } from './visual-hash-fakes.ts'

afterEach(() => vi.restoreAllMocks())

/** Background values over `count` members, computing four at once, with a compute the test settles. */
function setUp(count: number, computed: NonNullable<BackgroundJob<string, { fileId: number }>['computed']> = () => {}) {
	const hasher = fakeHasher()
	const members = shallowRef(Array.from({ length: count }, (_, index) => listingEntry(index + 1, `/P/${index + 1}.JPG`)))
	const values = useBackgroundValues<string, { fileId: number }>({
		compute: hasher.hashImage,
		save: async () => {},
		wait: async () => {},
		row: (member) => ({ fileId: member.fileId }),
		listed: () => false,
		failures: { compute: 'Could not compute', save: 'Could not save' },
		computed,
		concurrency: 4,
	}, () => members.value)
	return { ...hasher, members, values }
}

describe('useBackgroundValues', () => {
	// spec: SERIES-003.32
	it('does not queue a member again that is computed while the shown members change', async () => {
		const { calls, members } = setUp(6)
		members.value = [...members.value]
		await flushPromises()
		calls.forEach((call) => call.resolve('a'))
		await flushPromises()
		calls.forEach((call) => call.resolve('a'))
		await flushPromises()

		expect(calls.map((call) => call.member.fileId)).toEqual([1, 2, 3, 4, 5, 6])
	})

	// spec: SERIES-003.32
	it('counts a value whose delivery throws as failed and goes on with the rest', async () => {
		const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {})
		const error = new Error('publish failed')
		const { calls, members, values } = setUp(6, (key) => {
			if (key.startsWith('1:')) {
				throw error
			}
		})
		calls[0]!.resolve('a')
		await flushPromises()
		calls.forEach((call) => call.resolve('b'))
		await flushPromises()
		calls.forEach((call) => call.resolve('b'))
		await flushPromises()

		expect(calls.map((call) => call.member.fileId)).toEqual([1, 2, 3, 4, 5, 6])
		expect(values.stateOf(members.value[0]!)).toBe('failed')
		expect(values.stateOf(members.value[5]!)).toBe('done')
		expect(warn).toHaveBeenCalledWith('Could not compute', { error, fileId: 1 })
	})
})
