// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'
import type { SubtreeSectionsFlow } from '../browse/subtree-sections-flow.ts'
import type { Flag } from '../logic/decision.ts'
import type { Filters } from '../logic/picture-filter.ts'
import type { GridSection } from '../logic/subtree-sections.ts'

import { computed } from 'vue'
import { pendingPhotos, subtreeCounts, subtreeToolbar } from '../logic/subtree-sections.ts'

/** What the grid screen's numbers of a subtree listed by section read. */
export interface GridSubtreeSources {
	readonly sections: SubtreeSectionsFlow | undefined
	readonly sectioned: Readonly<Ref<boolean>>
	readonly filters: Readonly<Ref<Filters>>
	/** The listed photos' chips, progress and shown count. */
	readonly listed: () => { flags: Readonly<Record<Flag, number>>, decided: number, total: number, shown: number }
}

/** The grid's sections and the toolbar's numbers of a subtree listed by section; null while none is open (BROWSE-005). */
export function useGridSubtree(sources: GridSubtreeSources) {
	const open = () => (sources.sectioned.value ? sources.sections?.sections.value ?? null : null)

	const gridSections = computed<GridSection[] | null>(() => open()?.map((section) => ({ folder: section.row.path, pending: pendingPhotos(section, sources.filters.value), state: section.state })) ?? null)

	const toolbar = computed(() => {
		const sections = open()
		return sections && subtreeToolbar(sources.listed(), subtreeCounts(sections, sources.filters.value))
	})

	/** The photos of the whole subtree, for the notice above the grid. */
	const photos = computed(() => open()?.reduce((total, section) => total + section.row.photos, 0) ?? null)

	return { gridSections, toolbar, photos }
}
