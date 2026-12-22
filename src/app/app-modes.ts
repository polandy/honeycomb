// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowsePositionFlow } from '../browse/browse-position-flow.ts'
import type { BrowseTreeFlow } from '../browse/browse-tree-flow.ts'
import type { useCull } from '../cull/cull-flow.ts'
import type { useRecent } from '../folders/recent-flow.ts'
import type { ResumePosition } from '../logic/resume-position.ts'
import type { useLoupeOpening } from '../loupe/loupe-opening.ts'

import { useModes } from '../browse/mode-flow.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'

/** What the app's view switch reads and acts on. */
export interface AppModeSources {
	readonly cull: Pick<ReturnType<typeof useCull>, 'folderSet' | 'pageView' | 'setPageView' | 'view'>
	readonly recent: Pick<ReturnType<typeof useRecent>, 'listing' | 'newest' | 'stored'>
	readonly browseTree: { readonly browse: BrowseTreeFlow['browse'], readonly search: Pick<BrowseTreeFlow['search'], 'showing' | 'clear'> }
	readonly browsePosition: Pick<BrowsePositionFlow, 'name'>
	readonly loupe: Pick<ReturnType<typeof useLoupeOpening>, 'keepOn'>
	/** The folder grid while it shows. */
	grid(): { keepPlace(change: () => void): Promise<void> } | null
	immich(): boolean
	/** Whether *Folders* or a page of its own covers the cull page. */
	away(): boolean
	groupView(): boolean
	closePages(): void
	openRecent(position: ResumePosition): void
	/** Shows *Folders*, asking first where a write failed. */
	showFolders(): void
	toast(message: string): void
}

/** The app's view switch: the grid and the loupe keep their place (BROWSE-002). */
export function useAppModes(sources: AppModeSources) {
	const { cull, recent, browseTree } = sources
	return useModes({
		page: () => ({
			nextcloud: !sources.immich(),
			folderOpen: cull.folderSet.value !== null && !recent.listing.value,
			away: sources.away(),
			searching: browseTree.search.showing.value,
			groupView: sources.groupView(),
			pageView: cull.pageView.value,
		}),
		switchTo(view) {
			const change = () => sources.loupe.keepOn(() => cull.view.value, () => cull.setPageView(view))
			const grid = sources.grid()
			if (grid) {
				fireAndLog(grid.keepPlace(change), 'keep the grid place on a view switch')
			} else {
				change()
			}
		},
		leave() {
			browseTree.search.clear()
			sources.closePages()
		},
		browse: browseTree.browse,
		newestCull: recent.newest,
		openCull: sources.openRecent,
		showFolders: sources.showFolders,
		toast: sources.toast,
		browseName: () => sources.browsePosition.name.value,
		newestShown: () => recent.stored.value[0] ?? null,
	})
}
