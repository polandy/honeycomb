// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { browserLocation } from '../../src/shared/browser-location.ts'

describe('browserLocation', () => {
	// spec: DECISIONS-002.17
	it('writes the hash in place and removes it for an empty one', () => {
		const entries = window.history.length

		browserLocation.write('#/cull?x=1')
		expect(browserLocation.read()).toBe('#/cull?x=1')

		browserLocation.write('')
		expect(browserLocation.read()).toBe('')
		expect(window.history.length).toBe(entries)
	})
})

describe('browserLocation.push', () => {
	// spec: BROWSE-006.3
	it('adds a history entry for the hash', () => {
		const entries = window.history.length

		browserLocation.push('#/browse/Photos/B?v=1')

		expect(browserLocation.read()).toBe('#/browse/Photos/B?v=1')
		expect(window.history.length).toBe(entries + 1)
	})
})

describe('browserLocation entry numbers', () => {
	it('numbers an added entry after the one it follows and keeps the number of one written in place', () => {
		window.history.replaceState(null, '', '#/browse/Photos/A?v=1')
		expect(browserLocation.entry()).toBe(0)

		browserLocation.push('#/browse/search?v=1&q=do')
		browserLocation.write('#/browse/search?v=1&q=dolo')
		expect(browserLocation.entry()).toBe(1)
		browserLocation.push('#/browse/Photos/B?v=1')

		expect(browserLocation.entry()).toBe(2)
	})

	it('numbers an entry the browser added, as for a pasted address, after every other once it is written', () => {
		window.history.replaceState(null, '', '#/browse/Photos/A?v=1')
		browserLocation.push('#/browse/Photos/B?v=1')
		const before = browserLocation.entry()
		window.history.pushState(null, '', '#/browse/search?v=1&q=do')
		expect(browserLocation.entry()).toBe(0)

		browserLocation.write('#/browse/search?v=1&q=do')

		expect(browserLocation.entry()).toBeGreaterThan(before)
	})

	it('reads an entry whose state is not its own as the first', () => {
		window.history.replaceState({ other: true }, '', '#/browse/Photos/A?v=1')

		expect(browserLocation.entry()).toBe(0)
	})
})
