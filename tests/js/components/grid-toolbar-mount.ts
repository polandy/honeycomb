// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ToolbarDone } from '../../../src/grid/grid-toolbar.ts'
import type { PageView } from '../../../src/logic/browse-preset.ts'
import type { CountState, Flag } from '../../../src/logic/decision.ts'
import type { FolderSet } from '../../../src/logic/folder-set.ts'
import type { SortOrder } from '../../../src/logic/picture-order.ts'

import { mount } from '@vue/test-utils'
import GridToolbar from '../../../src/components/GridToolbar.vue'
import { PopoverStub } from './stubs.ts'

/** A cull that shows the toolbar with nothing to review, compare or move. */
const CULL: { flags: ReadonlySet<Flag>, decided: number, total: number, shown: number | null, activeFilters: number, filtersOpen: boolean, sortOrder: SortOrder, selecting: boolean, selected: number, rejected: number, series: number, reducible: number, rawRemovable: number, movable: number, allMovable: number, moveBlocked: string | null, clearable: number, xmpToWrite: number, resumeName: string | null, resumeOffered: boolean, originalsProtected: boolean, filesOff: string | null, pageView: PageView, count?: CountState } = {
	movable: 0,
	allMovable: 0,
	moveBlocked: null,
	clearable: 0,
	xmpToWrite: 0,
	resumeName: null,
	resumeOffered: false,
	filesOff: null,
	originalsProtected: false,
	selecting: false,
	rejected: 0,
	series: 0,
	reducible: 0,
	rawRemovable: 0,
	selected: 0,
	flags: new Set(['picked', 'unflagged']),
	decided: 1840,
	total: 2000,
	shown: null,
	activeFilters: 0,
	filtersOpen: false,
	sortOrder: 'file-name',
	pageView: 'cull',
}

/** Mounts the toolbar on the folder set with the cull changed by `cull`, the popover in place; `back` for a cull opened from *Folders*, `done` for its folder's done controls, `tree` whether the folder tree shows. */
export function mountToolbar(folderSet: FolderSet, folders = 1, cull: Partial<typeof CULL> = {}, back = false, done: ToolbarDone | null = null, tree?: boolean) {
	const { flags, decided, total, shown, activeFilters, filtersOpen, sortOrder, selecting, selected, pageView, count, ...tasks } = { ...CULL, ...cull }
	return mount(GridToolbar, {
		props: {
			folders: { set: folderSet, count: folders, back, ...(tree === undefined ? {} : { tree }) },
			view: { tileSize: 150.4, groupByFolder: false, fileNames: false, sortOrder, flags, flagCounts: { picked: 0, unflagged: 0, rejected: 0 }, filtersOpen, activeFilters, pageView },
			progress: { decided, total, shown, ...(count === undefined ? {} : { count }) },
			selection: { selecting, selected },
			tasks,
			done,
		},
		global: { stubs: { NcPopover: PopoverStub } },
	})
}
