// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest'
import { useCullBack } from '../../src/cull/cull-back.ts'
import { browseHash, searchHash } from '../../src/logic/browse-address.ts'
import { locationHash } from '../../src/logic/cull-location.ts'

const SET = { paths: ['/Trip'], subfolders: false }
const OTHER = { paths: ['/Home', '/Party'], subfolders: true }

function setup(open: boolean, restoring = false) {
	let hash = locationHash(SET, null)
	let fire = () => {}
	const stop = vi.fn()
	const leave = vi.fn()
	const stay = vi.fn()
	const enter = vi.fn()
	const enterBrowse = vi.fn()
	const enterSearch = vi.fn()
	const calls: unknown[] = []
	const reenter = vi.fn((place: unknown) => void calls.push(place))
	const show = vi.fn((view: unknown) => void calls.push(view))
	useCullBack({ listen: (run) => {
		fire = run
		return stop
	}, hash: () => hash, current: () => (open ? SET : null), restoring: () => restoring, leave, stay, enter, enterBrowse, enterSearch, reenter, show })
	return { leave, stay, stop, enter, enterBrowse, enterSearch, reenter, calls, back: (to: string) => {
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

	// spec: BROWSE-006.3, BROWSE-006.9
	it('opens the folder a Browse address names when another set is open, and does not leave', () => {
		const { enterBrowse, enter, leave, back } = setup(true)
		const address = { path: '/Photos/A', subfolders: false, view: 'browse', fileId: null } as const

		back(browseHash(address))

		expect(enterBrowse).toHaveBeenCalledWith(address)
		expect(enter).not.toHaveBeenCalled()
		expect(leave).not.toHaveBeenCalled()
	})

	// spec: BROWSE-006.4
	it('opens nothing for a Browse address of the open folder, whatever its view and photo', () => {
		const { enterBrowse, leave, back } = setup(true)

		back(browseHash({ path: '/Trip', subfolders: false, view: 'cull', fileId: 4 }))

		expect(enterBrowse).not.toHaveBeenCalled()
		expect(leave).not.toHaveBeenCalled()
	})

	// spec: BROWSE-006.6
	it('opens the search a search address names, and shows the open folder of one reached again', () => {
		const { enterSearch, enterBrowse, reenter, leave, back } = setup(true)
		const address = { path: '/Trip', subfolders: false, view: 'browse', fileId: 4 } as const

		back(searchHash({ query: 'dolo', folder: '/Trip' }))
		expect(enterSearch.mock.calls).toEqual([[{ query: 'dolo', folder: '/Trip' }]])
		back(browseHash(address))

		expect(reenter.mock.calls).toEqual([[address]])
		expect(enterBrowse).not.toHaveBeenCalled()
		expect(leave).not.toHaveBeenCalled()
	})

	// spec: BROWSE-006.5, DECISIONS-002.28
	it('shows the open folder before it switches the view, since the view cannot switch over results', () => {
		const { calls, back } = setup(true)
		const address = { path: '/Trip', subfolders: false, view: 'browse', fileId: null } as const

		back(browseHash(address))
		back(locationHash(SET, 5))

		expect(calls).toEqual([address, 'browse', expect.objectContaining({ fileId: 5 }), 'cull'])
	})

	// spec: BROWSE-006.14
	it('opens the open folder again while another entry is still being restored', () => {
		const { enterBrowse, enter, back } = setup(true, true)
		const address = { path: '/Trip', subfolders: false, view: 'browse', fileId: null } as const

		back(browseHash(address))
		back(locationHash(SET, null))

		expect(enterBrowse).toHaveBeenCalledWith(address)
		expect(enter).toHaveBeenCalledWith({ folderSet: SET, fileId: null })
	})

	// spec: BROWSE-006.8
	it('opens Browse as its navigation entry does for a Browse address that cannot be read', () => {
		const { enterBrowse, back } = setup(false)

		back('#/browse/Photos/B?photo=4711')

		expect(enterBrowse).toHaveBeenCalledWith(null)
	})
})
