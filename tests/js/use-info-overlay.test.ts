// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useInfoOverlay } from '../../src/loupe/use-info-overlay.ts'
import { logger } from '../../src/shared/logger.ts'

afterEach(() => {
	vi.restoreAllMocks()
})

/** The overlay over a server that answers `load` and records each write. */
function overlayOn(load: () => Promise<unknown> = async () => ({}), save: () => Promise<void> = async () => undefined) {
	const saved: unknown[] = []
	const overlay = useInfoOverlay({ viewState: { loadViewState: load, saveViewState: (patch) => {
		saved.push(patch)
		return save()
	} } })
	return { ...overlay, saved }
}

describe('useInfoOverlay', () => {
	// spec: EDIT-009.1, EDIT-009.7
	it('steps histogram, details, off and writes each state once', async () => {
		const { state, step, saved } = overlayOn()
		await flushPromises()
		expect(state.value).toBe('off')

		const seen = [1, 2, 3].map(() => {
			step()
			return state.value
		})

		expect(seen).toEqual(['histogram', 'details', 'off'])
		expect(saved).toEqual([{ info_overlay: 'histogram' }, { info_overlay: 'details' }, { info_overlay: 'off' }])
	})

	// spec: EDIT-009.7, LOUPE-003.13
	it('starts with the stored state and writes nothing for it', async () => {
		const { state, step, saved } = overlayOn(async () => ({ info_overlay: 'details' }))
		await flushPromises()
		expect(state.value).toBe('details')
		expect(saved).toEqual([])

		step()
		expect(state.value).toBe('off')
	})

	// spec: EDIT-009.1
	it.each([[{ info_overlay: 'curves' }], [{ info_overlay: null }], [{ info_overlay: true }], [{}], [null], ['details']])('reads %j as off', async (answer) => {
		const { state } = overlayOn(async () => answer)
		await flushPromises()

		expect(state.value).toBe('off')
	})

	it('keeps a step made before the answer arrives', async () => {
		const { state, step } = overlayOn(async () => ({ info_overlay: 'details' }))
		step()
		await flushPromises()

		expect(state.value).toBe('histogram')
	})

	// spec: LOUPE-003.8
	it('keeps the state on the screen when its write fails, and logs it', async () => {
		const error = vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		const offline = new Error('offline')
		const { state, step } = overlayOn(undefined, () => Promise.reject(offline))
		step()
		await flushPromises()

		expect(state.value).toBe('histogram')
		expect(error.mock.calls).toEqual([['Could not save what the info overlay shows', { error: offline }]])
	})

	// spec: LOUPE-003.8
	it('is off when the read fails, and logs it', async () => {
		const error = vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		const offline = new Error('offline')
		const { state } = overlayOn(() => Promise.reject(offline))
		await flushPromises()

		expect(state.value).toBe('off')
		expect(error.mock.calls).toEqual([['Could not read what the info overlay shows', { error: offline }]])
	})
})
