// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { selectionMenuState } from '../../../src/selection-folders/folder-menu-state.ts'

const CANDIDATES = [
	{ path: '/Photos/2019/Sardinien/Selektion' },
	{ path: '/Photos/2019/Sardinien/Auswahl' },
	{ path: '/Photos/2019/Alps/best of' },
	{ path: '/Photos/2019-old/Selektion' },
	{ path: '/Photos/2015/Diashow Rom' },
]

describe('the selection-folders entry of a folder menu', () => {
	// spec: SELFOLDERS-001.13
	it('offers *Check as selection folder…* with the badge for a candidate name of either kind', () => {
		expect(selectionMenuState({ path: '/Photos/2019/Sardinien/Selektion', photos: 40, rateable: true }, CANDIDATES)).toEqual({ kind: 'check', badge: true, disabled: false })
		expect(selectionMenuState({ path: '/Photos/2015/Diashow Rom', photos: 8, rateable: true }, CANDIDATES)).toEqual({ kind: 'check', badge: true, disabled: false })
	})

	// spec: SELFOLDERS-001.13
	it('offers *Check as selection folder…* without the badge for any other folder with photos', () => {
		expect(selectionMenuState({ path: '/Photos/2020/Trip', photos: 12, rateable: true }, CANDIDATES)).toEqual({ kind: 'check', badge: false, disabled: false })
		expect(selectionMenuState({ path: '/Photos/2020/Trip', photos: 12, rateable: true }, null)).toEqual({ kind: 'check', badge: false, disabled: false })
	})

	// spec: SELFOLDERS-001.13
	it('counts the candidates inside a folder whose own name is none, not a sibling that starts alike', () => {
		expect(selectionMenuState({ path: '/Photos/2019', photos: 5, rateable: true }, CANDIDATES)).toEqual({ kind: 'inside', count: 3, disabled: false })
		expect(selectionMenuState({ path: '/Photos/2019/Sardinien', photos: 0, rateable: true }, CANDIDATES)).toEqual({ kind: 'inside', count: 2, disabled: false })
	})

	// spec: SELFOLDERS-001.13
	it('disables the entry of a read-only folder', () => {
		expect(selectionMenuState({ path: '/Photos/2020/Shared', photos: 12, rateable: false }, CANDIDATES)).toEqual({ kind: 'check', badge: false, disabled: true })
		expect(selectionMenuState({ path: '/Photos/2019', photos: 0, rateable: false }, CANDIDATES)).toEqual({ kind: 'inside', count: 3, disabled: true })
	})

	// spec: SELFOLDERS-001.13
	it('shows no entry without photos and without a candidate below', () => {
		expect(selectionMenuState({ path: '/Photos/Empty', photos: 0, rateable: true }, CANDIDATES)).toEqual({ kind: 'hidden' })
		expect(selectionMenuState({ path: '/Photos/Empty', photos: 0, rateable: true }, null)).toEqual({ kind: 'hidden' })
	})
})
