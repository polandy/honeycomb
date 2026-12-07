// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { App as VueApp } from 'vue'

import { afterEach, describe, expect, it, vi } from 'vitest'
import { installUnexpectedErrors } from '../../src/shared/unexpected-errors.ts'

function setup() {
	const notify = vi.fn<(toast: { message: string, action: { label: string, run: () => void }, reference: string | null }) => void>()
	const log = vi.fn()
	const reload = vi.fn()
	const target = Object.assign(new EventTarget(), { location: { reload } })
	const report = vi.fn<(error: unknown, key: string) => void>()
	const app = { config: {} } as unknown as VueApp
	const counts = installUnexpectedErrors(app, { notify, log, report, target })
	const vueHandler = (error: unknown) => app.config.errorHandler?.(error, null, 'render function')
	const windowError = (error: unknown) => target.dispatchEvent(Object.assign(new Event('error'), { error }))
	const rejection = (reason: unknown) => target.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason }))
	return { notify, log, report, reload, counts, vueHandler, windowError, rejection }
}

afterEach(() => {
	vi.restoreAllMocks()
})

/** Throws from one place, so every error it makes has the same first frame. */
function boom(message = 'boom') {
	return new Error(message)
}

describe('installUnexpectedErrors', () => {
	// spec: APP-001.31
	it.each([
		['the Vue error handler', (s: ReturnType<typeof setup>) => s.vueHandler(new Error('boom'))],
		['an error event', (s: ReturnType<typeof setup>) => s.windowError(new Error('boom'))],
		['an unhandled rejection', (s: ReturnType<typeof setup>) => s.rejection(new Error('boom'))],
	])('shows one toast with a Reload action for %s', (_name, raise) => {
		const s = setup()

		raise(s)

		expect(s.notify).toHaveBeenCalledTimes(1)
		const toast = s.notify.mock.calls[0]![0]
		expect(toast.message).toBe('Something went wrong. Reload the page before you continue.')
		expect(toast.action.label).toBe('Reload')
		toast.action.run()
		expect(s.reload).toHaveBeenCalledTimes(1)
		expect(s.log).toHaveBeenCalledTimes(1)
	})

	// spec: APP-004.12
	it('passes the reference of an internal server answer to the toast, and none for any other error', () => {
		const s = setup()

		s.rejection(Object.assign(new Error('failed'), { response: { status: 500, data: { error: 'internal', ref: 'a1b2c3d4' } } }))
		s.rejection(boom('other'))

		expect(s.notify.mock.calls.map(([toast]) => toast.reference)).toEqual(['a1b2c3d4', null])
	})

	// spec: APP-001.31
	it('shows and logs a repeated error once and counts the repeats, but shows a different one', () => {
		const s = setup()

		for (let i = 0; i < 1000; i++) {
			s.windowError(boom())
		}
		s.rejection(boom())
		s.vueHandler(boom('other'))

		expect(s.notify).toHaveBeenCalledTimes(2)
		expect(s.log).toHaveBeenCalledTimes(2)
		expect([...s.counts().values()]).toEqual([1001, 1])
	})

	// spec: APP-001.31
	it('tells two errors with the same message apart by where they were made', () => {
		const s = setup()

		s.windowError(boom())
		s.windowError(new Error('boom'))

		expect(s.notify).toHaveBeenCalledTimes(2)
	})

	// spec: APP-001.31
	it('ignores an error event without an error object, as the browser fires for a ResizeObserver loop, but shows one with it', () => {
		const s = setup()

		s.windowError(null)
		s.windowError(undefined)
		expect(s.notify).not.toHaveBeenCalled()
		expect(s.log).not.toHaveBeenCalled()

		s.windowError(boom())
		expect(s.notify).toHaveBeenCalledTimes(1)
	})

	// spec: APP-001.31
	it('shows a rejection that is no Error, once per value', () => {
		const s = setup()

		s.rejection('plain text')
		s.rejection('plain text')
		s.rejection(undefined)

		expect(s.notify).toHaveBeenCalledTimes(2)
	})

	// spec: APP-001.31
	it('ignores an AbortError but shows any other error', () => {
		const s = setup()

		s.rejection(new DOMException('The operation was aborted.', 'AbortError'))
		s.windowError(new DOMException('The operation was aborted.', 'AbortError'))
		s.vueHandler(new DOMException('The operation was aborted.', 'AbortError'))
		expect(s.notify).not.toHaveBeenCalled()
		expect(s.log).not.toHaveBeenCalled()

		s.rejection(new Error('boom'))
		expect(s.notify).toHaveBeenCalledTimes(1)
	})

	// spec: APP-001.31
	it('falls back to the console when the toast throws, and does not loop', () => {
		const s = setup()
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
		s.notify.mockImplementation(() => {
			s.windowError(new Error('raised by the toast'))
			throw new Error('toast broke')
		})

		s.windowError(new Error('boom'))

		expect(s.notify).toHaveBeenCalledTimes(1)
		expect(consoleError).toHaveBeenCalled()
	})

	// spec: APP-001.35
	it('hands each occurrence to the report with the key of its kind, but never an AbortError', () => {
		const s = setup()

		s.windowError(boom())
		s.windowError(boom())
		s.rejection(boom('other'))
		s.rejection(new DOMException('The operation was aborted.', 'AbortError'))

		expect(s.report).toHaveBeenCalledTimes(3)
		const keys = s.report.mock.calls.map(([, key]) => key)
		expect(keys[0]).toBe(keys[1])
		expect(keys[2]).not.toBe(keys[0])
		expect(s.report.mock.calls[2]![0]).toEqual(new Error('other'))
	})
})
