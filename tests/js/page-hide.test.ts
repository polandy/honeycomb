// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { onBrowserPageHide, onBrowserPageShow } from '../../src/shared/page-hide.ts'

afterEach(() => vi.restoreAllMocks())

describe('onBrowserPageHide', () => {
	// spec: XMP-003.29
	it('runs when the page turns hidden or is left, not when it turns visible nor once stopped', () => {
		const run = vi.fn()
		const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
		const stop = onBrowserPageHide(run)

		document.dispatchEvent(new Event('visibilitychange'))
		expect(run).not.toHaveBeenCalled()
		state.mockReturnValue('hidden')
		document.dispatchEvent(new Event('visibilitychange'))
		expect(run).toHaveBeenCalledTimes(1)

		stop()
		window.dispatchEvent(new Event('pagehide'))
		expect(run).toHaveBeenCalledTimes(1)
	})

	// spec: XMP-008.20
	it('runs once for a page turning hidden and then left, and again after it was shown', () => {
		const run = vi.fn()
		const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
		const stop = onBrowserPageHide(run)

		document.dispatchEvent(new Event('visibilitychange'))
		window.dispatchEvent(new Event('pagehide'))
		expect(run).toHaveBeenCalledTimes(1)

		state.mockReturnValue('visible')
		document.dispatchEvent(new Event('visibilitychange'))
		window.dispatchEvent(new Event('pagehide'))
		expect(run).toHaveBeenCalledTimes(2)

		window.dispatchEvent(new Event('pageshow'))
		state.mockReturnValue('hidden')
		document.dispatchEvent(new Event('visibilitychange'))
		expect(run).toHaveBeenCalledTimes(3)
		stop()
	})
})

describe('onBrowserPageShow', () => {
	// spec: DECISIONS-002.25
	it('runs when the page turns visible, not when it turns hidden nor once stopped', () => {
		const run = vi.fn()
		const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
		const stop = onBrowserPageShow(run)

		document.dispatchEvent(new Event('visibilitychange'))
		expect(run).not.toHaveBeenCalled()
		state.mockReturnValue('visible')
		document.dispatchEvent(new Event('visibilitychange'))
		expect(run).toHaveBeenCalledTimes(1)

		stop()
		document.dispatchEvent(new Event('visibilitychange'))
		expect(run).toHaveBeenCalledTimes(1)
	})
})
