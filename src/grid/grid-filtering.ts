// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'
import type { PageView } from '../logic/browse-preset.ts'
import type { Decision, Flag } from '../logic/decision.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { Filters } from '../logic/picture-filter.ts'
import type { SearchFlow } from '../search/search-flow.ts'
import type { ToolbarProgress, ToolbarView } from './grid-toolbar.ts'

import { computed } from 'vue'
import { BROWSE_VIEW, presetFilters } from '../logic/browse-preset.ts'
import { flagCounts, pictureFolders } from '../logic/picture-filter.ts'

/** What the grid's filters read and set of the open folder's cull. */
export interface FolderFiltering {
	readonly filters: Ref<Filters>
	readonly activeFilters: Readonly<Ref<number>>
	readonly defaultFilters: Readonly<Ref<Filters>>
	readonly pageView: Readonly<Ref<PageView>>
	readonly folderPaths: Readonly<Ref<readonly string[]>>
	readonly folderSet: Readonly<Ref<FolderSet | null>>
	readonly view: Readonly<Ref<readonly Picture<ListingEntry>[]>>
	readonly pictures: Readonly<Ref<readonly Picture<ListingEntry>[]>>
	setFlags(flags: Filters['flags']): void
	decisionOf(picture: Picture<ListingEntry>): Decision
	compareNames(a: string, b: string): number
}

/** What the grid's filters read: the open folder's cull and, while they show, the search results. */
export interface GridFilteringSources {
	readonly cull: FolderFiltering
	/** The search while its results take the grid's place, else null. */
	readonly results: () => SearchFlow | null
	/** The flags of the open folder's photos. */
	readonly folderFlags: () => Readonly<Record<Flag, number>>
}

/** What the filter bar shows. */
interface FilterBarView {
	readonly filters: Filters
	readonly folders: readonly string[]
	readonly folderSet: FolderSet | undefined
	readonly shown: number
	readonly total: number
	readonly defaults: Filters
	readonly withoutExif: boolean
}

/** The filters the flag chips, the *Filters* button and the filter bar show and set: the open folder's, or the photo results' own while those show (SEARCH-003.5). */
export function useGridFiltering({ cull, results, folderFlags }: GridFilteringSources) {
	const resultFlags = computed(() => flagCounts(results()?.pictures.value ?? [], cull.decisionOf))

	/** The folders of the found photos, and the chosen ones a refined query no longer finds, so their chips can be released. */
	function foundFolders(search: SearchFlow): string[] {
		return [...new Set([...pictureFolders(search.pictures.value, cull.compareNames), ...search.filterChoice.filters.value.folders])].sort(cull.compareNames)
	}

	const toolbar = computed<Pick<ToolbarView, 'flags' | 'flagCounts' | 'activeFilters' | 'pageView'>>(() => {
		const search = results()
		return search === null
			? { flags: cull.filters.value.flags, flagCounts: folderFlags(), activeFilters: cull.activeFilters.value, pageView: cull.pageView.value }
			: { flags: search.filterChoice.filters.value.flags, flagCounts: resultFlags.value, activeFilters: search.filterChoice.activeFilters.value, pageView: BROWSE_VIEW }
	})

	/** The count of the found photos, null over a folder (SEARCH-003.18). */
	const progress = computed<ToolbarProgress | null>(() => {
		const search = results()
		if (search === null) {
			return null
		}
		const { picked, rejected } = resultFlags.value
		return { decided: picked + rejected, total: search.pictures.value.length, shown: search.filterChoice.activeFilters.value > 0 ? search.filtered.value.length : null, found: true }
	})

	const bar = computed<FilterBarView>(() => {
		const search = results()
		return search === null
			? { filters: cull.filters.value, folders: cull.folderPaths.value, folderSet: cull.folderSet.value ?? undefined, shown: cull.view.value.length, total: cull.pictures.value.length, defaults: cull.defaultFilters.value, withoutExif: false }
			: { filters: search.filterChoice.filters.value, folders: foundFolders(search), folderSet: undefined, shown: search.filtered.value.length, total: search.pictures.value.length, defaults: presetFilters(BROWSE_VIEW), withoutExif: true }
	})

	return {
		toolbar,
		progress,
		bar,
		/** Whether the filters hide every photo found (SEARCH-003.15). */
		filteredOut: computed(() => {
			const search = results()
			return search !== null && search.pictures.value.length > 0 && search.filtered.value.length === 0
		}),
		setFilters: (filters: Filters) => (results()?.filterChoice.filters ?? cull.filters).value = filters,
		setFlags: (flags: Filters['flags']) => (results()?.filterChoice ?? cull).setFlags(flags),
	}
}
