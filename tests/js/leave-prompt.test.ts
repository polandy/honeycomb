// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useLeavePrompt } from '../../src/cull/leave-prompt.ts'

describe('useLeavePrompt', () => {
	// spec: XMP-008.22
	it('leaves at once while no write is pending', () => {
		const go = vi.fn()
		const prompt = useLeavePrompt(() => 0)

		prompt.request(go)

		expect(go).toHaveBeenCalledTimes(1)
		expect(prompt.asking.value).toBe(false)
	})

	// spec: XMP-008.22
	it('asks while a write is pending and leaves only once confirmed', () => {
		const go = vi.fn()
		const prompt = useLeavePrompt(() => 1)

		prompt.request(go)
		expect(prompt.asking.value).toBe(true)
		expect(go).not.toHaveBeenCalled()

		prompt.confirm()
		expect(go).toHaveBeenCalledTimes(1)
		expect(prompt.asking.value).toBe(false)
	})

	// spec: XMP-008.22
	it('stays on cancel and tells the caller so', () => {
		const go = vi.fn()
		const stay = vi.fn()
		const prompt = useLeavePrompt(() => 3)

		prompt.request(go, stay)
		prompt.cancel()

		expect(go).not.toHaveBeenCalled()
		expect(stay).toHaveBeenCalledTimes(1)
		expect(prompt.asking.value).toBe(false)
	})

	// spec: XMP-008.22
	it('does nothing on confirm or cancel without a question', () => {
		const prompt = useLeavePrompt(() => 1)

		expect(() => {
			prompt.confirm()
			prompt.cancel()
		}).not.toThrow()
	})

	// spec: XMP-008.22
	it('leaves at once when the writes answered before the question', () => {
		const pending = ref(1)
		const go = vi.fn()
		const prompt = useLeavePrompt(() => pending.value)

		prompt.request(go)
		pending.value = 0
		prompt.request(go)

		expect(go).toHaveBeenCalledTimes(1)
	})
})
