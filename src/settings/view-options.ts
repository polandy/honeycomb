// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { PageView } from '../logic/browse-preset.ts'
import type { SortOrder } from '../logic/picture-order.ts'
import type { BrowserStorage } from '../shared/browser-storage.ts'

import { computed, ref } from 'vue'
import { presetFilters, VIEW_PRESETS } from '../logic/browse-preset.ts'
import { defaultSortOrder } from '../logic/picture-order.ts'
import { parseTileSize } from '../logic/tile-size.ts'
import { readStored, writeStored } from '../shared/browser-storage.ts'
import { useFilterChoice } from './filter-choice.ts'

/** The browser storage key of the thumbnail size. */
const TILE_SIZE_KEY = 'honeycomb.tileSize'

/** How the cull is shown: the view, filters, sort order, grouping, thumbnail size and the open panels; `folders` counts the cull's folders. */
export function useViewOptions(storage: BrowserStorage, folders: () => number) {
	const pageView = ref<PageView>('cull')
	const preset = computed(() => VIEW_PRESETS[pageView.value])
	const defaults = computed(() => presetFilters(pageView.value))
	const { filters, activeFilters, reset: resetFilters, setFlags, toggleFiltersOff } = useFilterChoice(() => defaults.value)
	const sortOrder = ref<SortOrder>('file-name')
	const filtersOpen = ref(false)
	const pickerOpen = ref(false)
	const groupByFolder = ref(false)
	const tileSize = ref(parseTileSize(readStored(storage, TILE_SIZE_KEY)))
	const grouped = computed(() => groupByFolder.value && folders() > 1)

	/** Starts a newly opened cull in the Cull view with fresh filters, the sort order its folders suggest and the picker closed (BROWSE-002). */
	function reset() {
		pageView.value = 'cull'
		resetFilters()
		sortOrder.value = defaultSortOrder(folders())
		pickerOpen.value = false
	}

	/** Switches the view and sets its flag filter, keeping the other groups (BROWSE-002). */
	function setPageView(view: PageView) {
		pageView.value = view
		setFlags(defaults.value.flags)
	}

	/** Sets the thumbnail size and keeps it for the next visit. */
	function setTileSize(size: number) {
		tileSize.value = size
		writeStored(storage, TILE_SIZE_KEY, String(size))
	}

	return { pageView, preset, defaults, filters, sortOrder, filtersOpen, pickerOpen, groupByFolder, tileSize, activeFilters, grouped, reset, setFlags, setPageView, toggleFiltersOff, setTileSize }
}
