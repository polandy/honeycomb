// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest'
import { useCullBack } from '../../src/cull/cull-back.ts'
import { locationHash } from '../../src/logic/cull-location.ts'

const SET = { paths: ['/Trip'], subfolders: false }

function setup(open: boolean) {
	let hash = locationHash(SET, null)
	let fire = () => {}
	const stop = vi.fn()
	const leave = vi.fn()
	const stay = vi.fn()
	useCullBack({ listen: (run) => {
		fire = run
		return stop
	}, hash: () => hash, open: () => open, leave, stay })
	return { leave, stay, stop, back: (to: string) => {
		hash = to
		fire()
	} }
}

describe('useCullBack', () => {
	// spec: XMP-008.23
	it('leaves the open cull when the address no longer names one', () => {
		const { leave, back } = setup(true)

		back('')

		expect(leave).toHaveBeenCalledTimes(1)
	})

	// spec: XMP-008.23
	it('puts the address back when the user stays', () => {
		const { leave, stay, back } = setup(true)

		back('')
		leave.mock.calls[0]![0]()

		expect(stay).toHaveBeenCalledTimes(1)
	})

	// spec: XMP-008.23
	it('ignores an address that still names a cull, and a closed cull', () => {
		const named = setup(true)
		named.back(locationHash(SET, 5))
		const closed = setup(false)
		closed.back('')

		expect(named.leave).not.toHaveBeenCalled()
		expect(closed.leave).not.toHaveBeenCalled()
	})
})
