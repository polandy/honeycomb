// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Filters } from '../logic/picture-filter.ts'

import { computed, shallowRef } from 'vue'
import { activeFilterCount } from '../logic/picture-filter.ts'

/** The filters of one list of photos, a folder's or the search results', starting and cleared at `defaults`. */
export function useFilterChoice(defaults: () => Filters) {
	const filters = shallowRef<Filters>(defaults())
	const activeFilters = computed(() => activeFilterCount(filters.value, defaults().flags))
	let filtersOff: Filters | null = null

	/** Goes back to the defaults and forgets the filters turned off. */
	function reset() {
		filtersOff = null
		filters.value = defaults()
	}

	/** Replaces the flag filter and keeps the other groups. */
	function setFlags(flags: Filters['flags']) {
		filters.value = { ...filters.value, flags }
	}

	/** Turns the filters off; the next press turns them back on unless others were set meanwhile. */
	function toggleFiltersOff() {
		if (filtersOff !== null && activeFilters.value === 0) {
			filters.value = filtersOff
			filtersOff = null
		} else {
			filtersOff = filters.value
			filters.value = defaults()
		}
	}

	return { filters, activeFilters, reset, setFlags, toggleFiltersOff }
}
