// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest'
import { useCullBack } from '../../src/cull/cull-back.ts'
import { locationHash } from '../../src/logic/cull-location.ts'

const SET = { paths: ['/Trip'], subfolders: false }
const OTHER = { paths: ['/Home', '/Party'], subfolders: true }

function setup(open: boolean) {
	let hash = locationHash(SET, null)
	let fire = () => {}
	const stop = vi.fn()
	const leave = vi.fn()
	const stay = vi.fn()
	const enter = vi.fn()
	useCullBack({ listen: (run) => {
		fire = run
		return stop
	}, hash: () => hash, current: () => (open ? SET : null), leave, stay, enter })
	return { leave, stay, stop, enter, back: (to: string) => {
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

	// spec: DECISIONS-002.20
	it('opens the cull a pasted address names when none is open', () => {
		const { enter, leave, back } = setup(false)

		back(locationHash(OTHER, 7))

		expect(enter).toHaveBeenCalledWith({ folderSet: OTHER, fileId: 7 })
		expect(leave).not.toHaveBeenCalled()
	})

	// spec: DECISIONS-002.20
	it('opens the cull a pasted address names instead of another open one', () => {
		const { enter, back } = setup(true)

		back(locationHash(OTHER, null))

		expect(enter).toHaveBeenCalledWith({ folderSet: OTHER, fileId: null })
	})

	// spec: DECISIONS-002.20
	it('opens nothing for the open folder set written another way, or a malformed address', () => {
		const same = setup(true)
		same.back(locationHash({ paths: ['/Trip'], subfolders: false, excluded: [] }, 5))
		const malformed = setup(false)
		malformed.back('#cull=%7Bbroken')

		expect(same.enter).not.toHaveBeenCalled()
		expect(malformed.enter).not.toHaveBeenCalled()
		expect(malformed.leave).not.toHaveBeenCalled()
	})
})
