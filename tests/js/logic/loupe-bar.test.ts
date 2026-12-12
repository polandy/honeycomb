// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { LoupeBarState } from '../../../src/logic/loupe-bar.ts'

import { describe, expect, it } from 'vitest'
import { FLAG_BUTTONS_LAYOUTS, loupeBarControls } from '../../../src/logic/loupe-bar.ts'

/** A painted, writable, unflagged photo in the Cull view with the default layout, nothing to undo. */
const SHOWN: LoupeBarState = { layout: 'rejectNext', cull: true, edges: false, flag: 'unflagged', canUndo: false, ended: false, empty: false, readOnly: false, painted: true }

const ALL_ON = { bar: true, undo: true, reject: true, rejectPressed: false, rejectActs: true, next: true, pick: true, pickPressed: false }

describe('FLAG_BUTTONS_LAYOUTS', () => {
	// spec: SETTINGS-001.40
	it('offers Reject and Next first, then Pick, Unflag, Reject', () => {
		expect(FLAG_BUTTONS_LAYOUTS).toEqual(['rejectNext', 'pickUnflagReject'])
	})
})

describe('loupeBarControls', () => {
	// spec: LOUPE-002.21
	it('shows the bar in the Cull view with Reject and Next, every control live once there is a step to undo', () => {
		expect(loupeBarControls({ ...SHOWN, canUndo: true })).toEqual(ALL_ON)
	})

	// spec: SETTINGS-001.40
	it('keeps today\'s buttons for the setting Pick, Unflag, Reject', () => {
		expect(loupeBarControls({ ...SHOWN, layout: 'pickUnflagReject' }).bar).toBe(false)
	})

	it('keeps today\'s buttons in Browse and over the results', () => {
		expect(loupeBarControls({ ...SHOWN, cull: false }).bar).toBe(false)
	})

	it('keeps today\'s edge buttons in landscape on touch until the edges are built', () => {
		expect(loupeBarControls({ ...SHOWN, edges: true }).bar).toBe(false)
	})

	// spec: LOUPE-002.25
	it('disables Undo in place with no step to take back', () => {
		expect(loupeBarControls(SHOWN)).toEqual({ ...ALL_ON, undo: false })
	})

	// spec: LOUPE-002.23
	it('presses Pick on a picked photo and Reject on a rejected one', () => {
		expect(loupeBarControls({ ...SHOWN, flag: 'picked' })).toMatchObject({ pickPressed: true, rejectPressed: false })
		expect(loupeBarControls({ ...SHOWN, flag: 'rejected' })).toMatchObject({ pickPressed: false, rejectPressed: true })
	})

	it('presses neither where the flags differ', () => {
		expect(loupeBarControls({ ...SHOWN, flag: undefined })).toMatchObject({ pickPressed: false, rejectPressed: false })
	})

	// spec: LOUPE-002.28
	it('lets Reject act only once a preview tier painted, Next either way', () => {
		expect(loupeBarControls({ ...SHOWN, painted: false })).toEqual({ ...ALL_ON, undo: false, rejectActs: false })
	})

	// spec: LOUPE-002.30
	it('disables Reject, Next and Pick in place while the end card shows, Undo stays live', () => {
		expect(loupeBarControls({ ...SHOWN, ended: true, canUndo: true })).toEqual({ ...ALL_ON, reject: false, rejectActs: false, next: false, pick: false })
	})

	it('disables Undo at the end too when there is nothing to take back', () => {
		expect(loupeBarControls({ ...SHOWN, ended: true }).undo).toBe(false)
	})

	// spec: LOUPE-002.31
	it('keeps the bar on an empty view with every control disabled but Undo', () => {
		expect(loupeBarControls({ ...SHOWN, empty: true, flag: undefined, canUndo: true })).toEqual({ ...ALL_ON, reject: false, rejectActs: false, next: false, pick: false })
	})

	// spec: LOUPE-002.18
	it('disables Reject and Pick on a read-only photo, Next and Undo work', () => {
		expect(loupeBarControls({ ...SHOWN, readOnly: true, canUndo: true })).toEqual({ ...ALL_ON, reject: false, rejectActs: false, pick: false })
	})
})
