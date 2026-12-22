// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ModePage } from '../../../src/logic/view-mode.ts'

import { describe, expect, it } from 'vitest'
import { entryAction, entryWord, otherView, shownMode, SWITCH_ENTRY, switchesInPlace } from '../../../src/logic/view-mode.ts'

const GRID: ModePage = { nextcloud: true, folderOpen: true, away: false, searching: false, groupView: false, pageView: 'cull' }

describe('shownMode', () => {
	// spec: BROWSE-002.15
	it('is the view of the open folder set, and Browse over search results', () => {
		expect(shownMode(GRID)).toBe('cull')
		expect(shownMode({ ...GRID, pageView: 'browse' })).toBe('browse')
		expect(shownMode({ ...GRID, searching: true })).toBe('browse')
	})

	// spec: BROWSE-002.15
	it('is none on Folders and pages of their own, without a folder set, in the group view and for Immich', () => {
		for (const page of [{ away: true }, { folderOpen: false }, { groupView: true }, { nextcloud: false }]) {
			expect(shownMode({ ...GRID, ...page })).toBeNull()
		}
	})
})

describe('the navigation entries', () => {
	// spec: BROWSE-002.2
	it('switch in place with a folder set open, and do nothing for the shown view', () => {
		expect(switchesInPlace(GRID)).toBe(true)
		expect(entryAction(GRID, 'browse')).toBe(SWITCH_ENTRY)
		expect(entryAction(GRID, 'cull')).toBe('none')
		expect(entryAction({ ...GRID, pageView: 'browse' }, 'cull')).toBe(SWITCH_ENTRY)
		expect(entryAction({ ...GRID, pageView: 'browse' }, 'browse')).toBe('none')
	})

	// spec: BROWSE-002.14
	it('open their target from Folders, a page of its own, without a folder set and from search results', () => {
		for (const page of [{ away: true }, { folderOpen: false }, { searching: true }]) {
			expect(switchesInPlace({ ...GRID, ...page })).toBe(false)
			expect(entryAction({ ...GRID, ...page }, 'browse')).toBe('open')
			expect(entryAction({ ...GRID, ...page }, 'cull')).toBe('open')
		}
	})

	// spec: BROWSE-002.16
	it('say switch here on the other view in a folder, else name their target', () => {
		expect(entryWord(GRID, 'browse', 'B')).toEqual({ kind: SWITCH_ENTRY })
		expect(entryWord(GRID, 'cull', 'Wedding')).toBeNull()
		expect(entryWord({ ...GRID, away: true }, 'browse', 'B')).toEqual({ kind: 'target', name: 'B' })
		expect(entryWord({ ...GRID, away: true }, 'cull', 'Wedding')).toEqual({ kind: 'target', name: 'Wedding' })
		expect(entryWord({ ...GRID, away: true }, 'cull', null)).toBeNull()
	})

	it('toggle to the other view', () => {
		expect(otherView('browse')).toBe('cull')
		expect(otherView('cull')).toBe('browse')
	})
})
