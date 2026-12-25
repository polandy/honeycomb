// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useLeavePrompt } from '../../src/cull/leave-prompt.ts'

describe('useLeavePrompt', () => {
	// spec: XMP-008.23
	it('leaves at once while no write is pending', () => {
		const go = vi.fn()
		const prompt = useLeavePrompt(() => 0)

		prompt.request(go)

		expect(go).toHaveBeenCalledTimes(1)
		expect(prompt.asking.value).toBe(false)
	})

	// spec: XMP-008.23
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

	// spec: XMP-008.23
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

	// spec: XMP-008.23
	it('does nothing on confirm or cancel without a question', () => {
		const prompt = useLeavePrompt(() => 1)

		expect(() => {
			prompt.confirm()
			prompt.cancel()
		}).not.toThrow()
	})

	// spec: XMP-008.23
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

describe('useLeavePrompt: a folder switch', () => {
	/** Writes that answer when the test says so, counting the failures among them. */
	function writes(pending = 1) {
		const state = { pending, failures: 0, flushes: 0 }
		const waiting: (() => void)[] = []
		const flush = () => {
			state.flushes++
			return new Promise<void>((resolve) => waiting.push(resolve))
		}
		/** Answers the writes, failed or not, and every flush that waits for them. */
		const answer = (failed: boolean) => {
			state.failures += failed ? 1 : 0
			state.pending = 0
			waiting.splice(0).forEach((resolve) => resolve())
		}
		const prompt = useLeavePrompt(() => state.pending, { flush, failures: () => state.failures })
		return { state, prompt, answer }
	}

	// spec: XMP-008.24
	it('switches at once and writes nothing while nothing waits', async () => {
		const { state, prompt } = writes(0)
		const go = vi.fn(async () => undefined)

		await prompt.switchFolder(go)

		expect(go).toHaveBeenCalledTimes(1)
		expect(state.flushes).toBe(0)
		expect(prompt.asking.value).toBe(false)
		expect(prompt.failed.value).toBe(false)
	})

	// spec: XMP-008.24
	it('writes what waits first and switches once it answered, without asking', async () => {
		const { state, prompt, answer } = writes()
		const go = vi.fn(async () => undefined)

		const switched = prompt.switchFolder(go)
		expect(state.flushes).toBe(1)
		expect(go).not.toHaveBeenCalled()
		answer(false)
		await switched

		expect(go).toHaveBeenCalledTimes(1)
		expect(prompt.asking.value).toBe(false)
	})

	// spec: XMP-008.26
	it('asks when a write of the flush failed, says so, and stays on Cancel', async () => {
		const { prompt, answer } = writes()
		const go = vi.fn(async () => undefined)
		const stay = vi.fn()

		const switched = prompt.switchFolder(go, stay)
		answer(true)
		await switched
		expect(prompt.asking.value).toBe(true)
		expect(prompt.failed.value).toBe(true)
		expect(go).not.toHaveBeenCalled()

		prompt.cancel()
		expect(stay).toHaveBeenCalledTimes(1)
		expect(go).not.toHaveBeenCalled()
		expect(prompt.failed.value).toBe(false)
	})

	// spec: XMP-008.26
	it('switches on Leave after a failed write', async () => {
		const { prompt, answer } = writes()
		const go = vi.fn(async () => undefined)

		const switched = prompt.switchFolder(go)
		answer(true)
		await switched
		prompt.confirm()

		expect(go).toHaveBeenCalledTimes(1)
		expect(prompt.asking.value).toBe(false)
	})

	/** Whether the prompt says its question is over. */
	async function isAnswered(prompt: ReturnType<typeof useLeavePrompt>) {
		let over = false
		void prompt.answered().then(() => (over = true))
		await flushPromises()
		return over
	}

	/** A prompt asking after a failed write whether to switch by `go`. */
	async function askingToSwitch(go: () => Promise<void>) {
		const { state, prompt, answer } = writes()
		const switched = prompt.switchFolder(go)
		answer(true)
		await switched
		expect(await isAnswered(prompt)).toBe(false)
		return { state, prompt }
	}

	// spec: BROWSE-006.14
	it('is answered from the start, and after Leave only once the chosen folder has opened', async () => {
		expect(await isAnswered(writes().prompt)).toBe(true)
		let opened = () => {}
		const { prompt } = await askingToSwitch(() => new Promise((resolve) => (opened = resolve)))

		prompt.confirm()
		expect(await isAnswered(prompt)).toBe(false)
		opened()
		expect(await isAnswered(prompt)).toBe(true)
	})

	// spec: BROWSE-006.14
	it('is answered on Cancel', async () => {
		const { prompt } = await askingToSwitch(async () => undefined)

		prompt.cancel()

		expect(await isAnswered(prompt)).toBe(true)
	})

	// spec: BROWSE-006.14
	it('is answered when another question takes over', async () => {
		const { state, prompt } = await askingToSwitch(async () => undefined)
		state.pending = 1

		prompt.request(() => undefined)

		expect(prompt.asking.value).toBe(true)
		expect(await isAnswered(prompt)).toBe(true)
	})

	// spec: BROWSE-006.16
	it('is switching from the first write until the chosen folder has opened, a question between them included', async () => {
		const { prompt, answer } = writes()
		let opened = () => {}
		expect(prompt.switching()).toBe(false)

		const switched = prompt.switchFolder(() => new Promise((resolve) => (opened = resolve)))
		expect(prompt.switching()).toBe(true)
		answer(true)
		await switched
		await flushPromises()
		expect(prompt.asking.value).toBe(true)
		expect(prompt.switching()).toBe(true)
		prompt.confirm()
		await flushPromises()
		expect(prompt.switching()).toBe(true)
		opened()
		await flushPromises()

		expect(prompt.switching()).toBe(false)
	})

	// spec: BROWSE-006.16
	it('is no longer switching after a switch that failed', async () => {
		const { prompt } = writes(0)

		await expect(prompt.switchFolder(() => Promise.reject(new Error('gone')))).rejects.toThrow('gone')
		await flushPromises()

		expect(prompt.switching()).toBe(false)
	})

	// spec: XMP-008.26
	it('does not ask for a failure that came before the switch', async () => {
		const { state, prompt, answer } = writes()
		state.failures = 2
		const go = vi.fn(async () => undefined)

		const switched = prompt.switchFolder(go)
		answer(false)
		await switched

		expect(go).toHaveBeenCalledTimes(1)
		expect(prompt.asking.value).toBe(false)
	})

	// spec: XMP-008.26
	it('opens only the last of two switches made while the writes answer', async () => {
		const { prompt, answer } = writes()
		const first = vi.fn(async () => undefined)
		const second = vi.fn(async () => undefined)

		const one = prompt.switchFolder(first)
		const two = prompt.switchFolder(second)
		answer(false)
		await Promise.all([one, two])

		expect(first).not.toHaveBeenCalled()
		expect(second).toHaveBeenCalledTimes(1)
	})

	// spec: BROWSE-003.2, BROWSE-003.8
	it('answers whether it switched: once the open settled, not when it asked or a later switch went on', async () => {
		const { state, prompt, answer } = writes()
		let settle = () => {}
		const go = vi.fn(() => new Promise<void>((resolve) => (settle = resolve)))
		const done = vi.fn()

		const asked = prompt.switchFolder(go)
		answer(true)
		expect(await asked).toBe(false)
		prompt.cancel()
		state.pending = 1

		const one = prompt.switchFolder(vi.fn(async () => undefined))
		const two = prompt.switchFolder(go).then(done)
		answer(false)
		expect(await one).toBe(false)
		await Promise.resolve()
		expect(go).toHaveBeenCalledTimes(1)
		expect(done).not.toHaveBeenCalled()
		settle()
		await two
		expect(done).toHaveBeenCalledWith(true)
	})

	// spec: XMP-008.23
	it('keeps the question of a leave without a failure', () => {
		const { prompt } = writes()

		prompt.request(vi.fn())

		expect(prompt.asking.value).toBe(true)
		expect(prompt.failed.value).toBe(false)
	})

	// spec: EDIT-004.11
	it('saves an open edit first, then leaves', async () => {
		const order: string[] = []
		const prompt = useLeavePrompt(() => 0, { flush: async () => undefined, failures: () => 0, finishOpen: async () => {
			order.push('saved')
			return true
		} })

		prompt.request(() => order.push('left'))
		await prompt.switchFolder(async () => void order.push('switched'))
		await flushPromises()

		expect(order.filter((each) => each === 'saved')).toHaveLength(2)
		expect(order.indexOf('saved')).toBeLessThan(order.indexOf('left'))
		expect(order.at(-1)).toBe('switched')
		expect(prompt.asking.value).toBe(false)
	})

	// spec: EDIT-004.11, EDIT-004.12
	it('stays when the open edit could not be saved', async () => {
		const go = vi.fn()
		const stay = vi.fn()
		const prompt = useLeavePrompt(() => 0, { flush: async () => undefined, failures: () => 0, finishOpen: async () => false })

		prompt.request(go, stay)
		await flushPromises()
		expect(await prompt.switchFolder(async () => void go(), stay)).toBe(false)

		expect(go).not.toHaveBeenCalled()
		expect(stay).toHaveBeenCalledTimes(2)
	})

	// spec: EDIT-004.11
	it('leaves in the same task while no edit is open', () => {
		const go = vi.fn()
		const prompt = useLeavePrompt(() => 0, { flush: async () => undefined, failures: () => 0, finishOpen: () => null })

		prompt.request(go)

		expect(go).toHaveBeenCalledTimes(1)
	})
})
