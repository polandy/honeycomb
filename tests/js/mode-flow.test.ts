// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ModePage } from '../../src/logic/view-mode.ts'

import { describe, expect, it } from 'vitest'
import { useModes } from '../../src/browse/mode-flow.ts'

const GRID: ModePage = { nextcloud: true, folderOpen: true, away: false, searching: false, groupView: false, pageView: 'cull' }

/** The view switch over `page`, noting the views it switches to. */
function modesOn(page: Partial<ModePage>) {
	const switched: string[] = []
	const modes = useModes({
		page: () => ({ ...GRID, ...page }),
		switchTo: (view) => switched.push(view),
		leave: () => {},
		browse: () => {},
		newestCull: async () => null,
		openCull: () => {},
		showFolders: () => {},
		toast: () => {},
		browseName: () => null,
		newestShown: () => null,
	})
	return { modes, switched }
}

describe('the V key', () => {
	// spec: KEYS-001.21
	it('switches the open folder set', () => {
		const { modes, switched } = modesOn({})

		expect(modes.toggle()).toBe(true)
		expect(switched).toEqual(['browse'])
	})

	// spec: KEYS-001.21
	it('stays unhandled over search results, under the group view, on Folders and on an Immich page', () => {
		for (const page of [{ searching: true }, { groupView: true }, { away: true }, { nextcloud: false }]) {
			const { modes, switched } = modesOn(page)

			expect(modes.toggle()).toBe(false)
			expect(switched).toEqual([])
		}
	})
})
