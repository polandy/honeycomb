// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ClientErrorReport } from '../../src/shared/client-errors.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { createClientErrorReporter } from '../../src/shared/client-errors.ts'

function setup({ enabled = true, fails = false } = {}) {
	const sent: { report: ClientErrorReport, keepalive: boolean }[] = []
	const send = vi.fn(async (report: ClientErrorReport, { keepalive }: { keepalive: boolean }) => {
		sent.push({ report, keepalive })
		if (fails) {
			throw new Error('429')
		}
	})
	const hides: (() => void)[] = []
	const onPageHide = vi.fn((run: () => void) => {
		hides.push(run)
		return () => {}
	})
	const log = vi.fn()
	const report = createClientErrorReporter({ enabled, version: '0.6.0', send, onPageHide, log })
	const hide = () => hides.forEach((run) => run())
	return { sent, send, onPageHide, log, report, hide }
}

/** An error with a fixed stack, as the browser would make it. */
function error(message = 'boom', name = 'TypeError') {
	return Object.assign(new Error(message), { name, stack: `${name}: ${message}\n    at f (https://c.example/apps/honeycomb/js/honeycomb-main-A.mjs:1:2)` })
}

describe('createClientErrorReporter', () => {
	// spec: APP-001.35
	it('sends the first occurrence of an error at once with its fields, the version and count 1', () => {
		const s = setup()

		s.report(error(), 'a')

		expect(s.sent).toEqual([{ report: { name: 'TypeError', message: 'boom', stack: 'TypeError: boom\n    at f (https://c.example/apps/honeycomb/js/honeycomb-main-A.mjs:1:2)', version: '0.6.0', count: 1 }, keepalive: false }])
	})

	// spec: APP-001.35
	it('sends a repeat only at page hide, with keepalive and the repeats since the last report', () => {
		const s = setup()

		s.report(error(), 'a')
		s.report(error(), 'a')
		s.report(error(), 'a')
		s.report(error('other'), 'b')
		expect(s.sent).toHaveLength(2)

		s.hide()
		expect(s.sent.slice(2)).toEqual([{ report: expect.objectContaining({ message: 'boom', count: 2 }), keepalive: true }])

		s.hide()
		expect(s.sent).toHaveLength(3)

		s.report(error('other'), 'b')
		s.hide()
		expect(s.sent.slice(3)).toEqual([{ report: expect.objectContaining({ message: 'other', count: 1 }), keepalive: true }])
	})

	// spec: APP-001.35
	it('sends nothing at page hide when no error repeated', () => {
		const s = setup()

		s.hide()
		s.report(error(), 'a')
		s.hide()

		expect(s.sent).toHaveLength(1)
	})

	// spec: APP-001.35
	it('cuts each field to the route limit by characters, never inside a character', () => {
		const s = setup()

		s.report(Object.assign(new Error('😀'.repeat(600)), { name: 'N'.repeat(150), stack: 'é'.repeat(5000) }), 'a')

		const { report } = s.sent[0]!
		expect([report.name.length, [...report.message].length, report.message.endsWith('😀'), report.stack.length]).toEqual([100, 500, true, 4000])
	})

	// spec: APP-001.35
	it('reports a rejection that is no Error by its text', () => {
		const s = setup()

		s.report('plain text', 'a')
		s.report(undefined, 'b')

		expect(s.sent.map(({ report }) => [report.name, report.message, report.stack])).toEqual([['non-error', 'plain text', ''], ['non-error', 'undefined', '']])
	})

	// spec: APP-001.36
	it('stops sending for the page load after a failed send, without passing the failure on', async () => {
		const s = setup({ fails: true })

		s.report(error(), 'a')
		await flushPromises()
		s.report(error('other'), 'b')
		s.report(error(), 'a')
		s.hide()
		await flushPromises()

		expect(s.send).toHaveBeenCalledTimes(1)
		expect(s.log).toHaveBeenCalledTimes(1)
		expect(s.log.mock.calls[0]![1].error).toEqual(new Error('429'))
	})

	// spec: APP-001.36
	it('stops when the send throws before it returns a promise', () => {
		const s = setup()
		s.send.mockImplementationOnce(() => {
			throw new Error('no fetch')
		})

		s.report(error(), 'a')
		s.report(error('other'), 'b')

		expect(s.send).toHaveBeenCalledTimes(1)
		expect(s.log).toHaveBeenCalledTimes(1)
	})

	// spec: APP-001.37
	it('sends nothing and watches no page hide when the page says not to report', () => {
		const off = setup({ enabled: false })
		const on = setup()

		for (const s of [off, on]) {
			s.report(error(), 'a')
			s.report(error(), 'a')
			s.hide()
		}

		expect(off.send).not.toHaveBeenCalled()
		expect(off.onPageHide).not.toHaveBeenCalled()
		expect(on.send).toHaveBeenCalledTimes(2)
	})
})
