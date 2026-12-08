// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SubtreeSectionsFlow } from '../../src/browse/subtree-sections-flow.ts'
import type { SubtreeSection } from '../../src/logic/subtree-sections.ts'

import { describe, expect, it, vi } from 'vitest'
import { ref, shallowRef } from 'vue'
import { useGridSubtree } from '../../src/grid/grid-subtree.ts'
import { DEFAULT_FILTERS } from '../../src/logic/picture-filter.ts'
import { row } from './logic/folder-fixtures.ts'

const LISTED = { flags: { picked: 1, unflagged: 2, rejected: 0 }, decided: 1, total: 3, shown: 3 }

/** Sections of `/T/A` listed with 3 photos and `/T/B` waiting with 10, 4 picked, 4 undecided, 2 rejected. */
function flow(): SubtreeSectionsFlow {
	const sections: SubtreeSection[] = [
		{ row: row({ path: '/T/A', photos: 3, picked: 1, undecided: 2, rejected: 0 }), state: 'listed' },
		{ row: row({ path: '/T/B', photos: 10, picked: 4, undecided: 4, rejected: 2 }), state: 'waiting' },
	]
	return { sections: shallowRef(sections), open: vi.fn(), near: vi.fn(), retry: vi.fn() }
}

describe('useGridSubtree', () => {
	// The default flags, picked and unflagged, leave out section B's 2 rejected photos.
	// spec: BROWSE-005.2, BROWSE-005.5
	it('lays out each section with its pending photos and adds the waiting ones to the toolbar', () => {
		const subtree = useGridSubtree({ sections: flow(), sectioned: ref(true), filters: ref(DEFAULT_FILTERS), listed: () => LISTED })

		expect(subtree.gridSections.value).toEqual([
			{ folder: '/T/A', pending: 0, state: 'listed' },
			{ folder: '/T/B', pending: 8, state: 'waiting' },
		])
		expect(subtree.toolbar.value).toEqual({ flags: { picked: 5, unflagged: 6, rejected: 2 }, decided: 7, total: 13, shown: 11, partial: false })
		expect(subtree.photos.value).toBe(13)
	})

	it('answers null while the open cull is not listed by section', () => {
		const subtree = useGridSubtree({ sections: flow(), sectioned: ref(false), filters: ref(DEFAULT_FILTERS), listed: () => LISTED })

		expect([subtree.gridSections.value, subtree.toolbar.value, subtree.photos.value]).toEqual([null, null, null])
	})

	it('answers null without the sections flow', () => {
		const subtree = useGridSubtree({ sections: undefined, sectioned: ref(true), filters: ref(DEFAULT_FILTERS), listed: () => LISTED })

		expect([subtree.gridSections.value, subtree.toolbar.value, subtree.photos.value]).toEqual([null, null, null])
	})
})
