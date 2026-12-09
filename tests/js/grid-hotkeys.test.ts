// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { GridHotkeyTargets } from '../../src/grid/grid-hotkeys.ts'

import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { gridHotkeys } from '../../src/grid/grid-hotkeys.ts'
import { useSelectionMode } from '../../src/grid/selection-mode.ts'

const unused = () => {
	throw new Error('not reached')
}

/** The grid keys over an open filter bar and a search that `escape` steps through. */
function keysWith(searchSteps: string[]) {
	const filtersOpen = ref(true)
	const selection = useSelectionMode(() => [], () => 0)
	const escaped: string[] = []
	const targets: GridHotkeyTargets = {
		grid: () => null,
		view: () => [],
		selection,
		common: unused,
		decide: unused,
		openLoupe: unused,
		toggleFullscreen: unused,
		seriesOf: () => new Map(),
		pickRest: unused,
		notInSeries: unused,
		toggleFiltersOff: unused,
		openTags: unused,
		headerShown: ref(true),
		filtersOpen,
		filterBar: () => undefined,
		search: {
			escape: () => {
				const step = searchSteps.shift()
				if (step === undefined) {
					return false
				}
				escaped.push(step)
				return true
			},
		},
	}
	return { keys: gridHotkeys(targets), filtersOpen, selection, escaped }
}

describe('gridHotkeys: Esc', () => {
	// spec: KEYS-001.16
	it('closes the filter bar, then stops the running search, then closes it', () => {
		const { keys, filtersOpen, escaped } = keysWith(['stop', 'close'])

		expect(keys.close!()).toBe(true)
		expect(filtersOpen.value).toBe(false)
		expect(escaped).toEqual([])

		expect(keys.close!()).toBe(true)
		expect(escaped).toEqual(['stop'])
		expect(keys.close!()).toBe(true)
		expect(escaped).toEqual(['stop', 'close'])

		expect(keys.close!()).toBe(false)
	})

	// spec: KEYS-001.16
	it('leaves selection mode before it touches the search', () => {
		const { keys, filtersOpen, selection, escaped } = keysWith(['stop'])
		filtersOpen.value = false
		selection.setSelecting(true)

		expect(keys.close!()).toBe(true)
		expect(selection.selecting.value).toBe(false)
		expect(escaped).toEqual([])
		expect(keys.close!()).toBe(true)
		expect(escaped).toEqual(['stop'])
	})
})
