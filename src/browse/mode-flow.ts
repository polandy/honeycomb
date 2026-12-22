// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PageView } from '../logic/browse-preset.ts'
import type { ResumePosition } from '../logic/resume-position.ts'
import type { ModePage } from '../logic/view-mode.ts'
import type { NavigationModes } from './mode-words.ts'

import { computed } from 'vue'
import { folderSetName } from '../folders/recent-text.ts'
import { BROWSE_VIEW, CULL_VIEW } from '../logic/browse-preset.ts'
import { entryAction, entryWord, OPEN_ENTRY, otherView, shownMode, SWITCH_ENTRY, switchesInPlace } from '../logic/view-mode.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { modeWord } from './mode-words.ts'
import { chooseFolderToCullText, viewSwitchedText } from './view-text.ts'

/** What the view entries, `V` and the loupe's ⋯ entry read and do (BROWSE-002). */
export interface ModeOptions {
	page(): ModePage
	/** Switches the open folder set's view, keeping the grid's and the loupe's place. */
	switchTo(view: PageView): void
	/** Closes the search and the page of its own that cover the cull page. */
	leave(): void
	/** Opens the Browse position (BROWSE-004). */
	browse(): void
	/** The newest resume position, null without one. */
	newestCull(): Promise<ResumePosition | null>
	openCull(position: ResumePosition): void
	showFolders(): void
	toast(message: string): void
	/** The folder of the Browse position, for *Browse*'s target word. */
	browseName(): string | null
	/** The newest resume position already read, for *Cull*'s target word. */
	newestShown(): ResumePosition | null
}

/** The view switch: the navigation's entries *Browse* and *Cull*, and `V` (BROWSE-002). */
export function useModes(options: ModeOptions) {
	/** Says what changed (BROWSE-002.2). */
	function switchView(view: PageView) {
		options.switchTo(view)
		options.toast(viewSwitchedText(view))
	}

	/** *Cull* from elsewhere: the newest cull, else *Folders* with a hint (BROWSE-002.14). */
	async function openNewestCull() {
		const position = await options.newestCull()
		if (position === null) {
			options.showFolders()
			options.toast(chooseFolderToCullText())
		} else {
			options.openCull(position)
		}
	}

	const navigation = computed<NavigationModes>(() => {
		const page = options.page()
		const newest = options.newestShown()
		return {
			shown: shownMode(page),
			words: {
				browse: modeWord(entryWord(page, BROWSE_VIEW, options.browseName())),
				cull: modeWord(entryWord(page, CULL_VIEW, newest === null ? null : folderSetName(newest.folderSet))),
			},
		}
	})

	return {
		navigation,
		/** A navigation entry is pressed. */
		choose(view: PageView) {
			const action = entryAction(options.page(), view)
			if (action === SWITCH_ENTRY) {
				switchView(view)
			} else if (action === OPEN_ENTRY) {
				options.leave()
				if (view === BROWSE_VIEW) {
					options.browse()
				} else {
					fireAndLog(openNewestCull(), 'Could not open the newest cull')
				}
			}
		},
		/** `V` and the loupe's ⋯ entry; false where the page has no view to switch. */
		toggle(): boolean {
			const page = options.page()
			if (page.groupView || !switchesInPlace(page)) {
				return false
			}
			switchView(otherView(page.pageView))
			return true
		},
	}
}

/** The view switch as the app wires it. */
export type ModeFlow = ReturnType<typeof useModes>
