// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { ref, shallowRef } from 'vue'
import { useVisualHashes } from '../../src/hashes/visual-hashes.ts'
import { fakeStorage } from './app-cull.ts'
import { picturesOf } from './logic/listing-entries.ts'
import { BURST, fakeHasher } from './visual-hash-fakes.ts'

describe('useVisualHashes while a similarity run hashes', () => {
	// spec: SERIES-003.33
	it('hashes nothing while paused and goes on once the pause ends', async () => {
		const hasher = fakeHasher()
		const paused = ref(true)
		const pictures = shallowRef(picturesOf(BURST))
		const hashes = useVisualHashes({ hashImage: hasher.hashImage, saveVisualHashes: async () => {}, wait: async () => {}, paused: () => paused.value }, fakeStorage(), () => pictures.value, 1)
		await flushPromises()

		expect(hasher.calls).toHaveLength(0)
		expect(hashes.progress.value.phase).toBe('running')
		paused.value = false
		await flushPromises()

		expect(hasher.calls.map((call) => call.member.fileId)).toEqual([1])
	})

	// spec: SERIES-003.33
	it('finishes the hash in flight when a pause begins and starts no other', async () => {
		const hasher = fakeHasher()
		const paused = ref(false)
		const pictures = shallowRef(picturesOf(BURST))
		useVisualHashes({ hashImage: hasher.hashImage, saveVisualHashes: async () => {}, wait: async () => {}, paused: () => paused.value }, fakeStorage(), () => pictures.value, 1)
		await flushPromises()

		paused.value = true
		await flushPromises()
		hasher.calls[0]!.resolve('0000000000000001')
		await flushPromises()

		expect(hasher.calls.map((call) => call.member.fileId)).toEqual([1])
	})
})
