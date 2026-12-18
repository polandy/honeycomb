// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Schedule } from '../logic/long-press.ts'
import type { BrowserStorage } from '../shared/browser-storage.ts'
import type { OnPageHide } from '../shared/page-hide.ts'

import { generateUrl } from '@nextcloud/router'
import { browserSchedule } from '../shared/browser-schedule.ts'
import { toggleBrowserFullscreen } from '../shared/fullscreen.ts'
import { onBrowserPageHide, onBrowserPageShow } from '../shared/page-hide.ts'
import { browserDay } from '../statistics/year-review-hint.ts'

/** The browser's address changes: the hash, and the history entry shown. */
function onBrowserHashChange(run: () => void): () => void {
	window.addEventListener('hashchange', run)
	window.addEventListener('popstate', run)
	return () => {
		window.removeEventListener('hashchange', run)
		window.removeEventListener('popstate', run)
	}
}

const MS_PER_SECOND = 1000

/** The seams of the browser: storage, timers, page events, full screen and the clocks. */
export interface BrowserSeams {
	storage?: BrowserStorage
	/** The tab's own storage, which the move record lives in (MOVE-003.9). */
	sessionStorage?: BrowserStorage
	/** The logged-in user, whom the move record is kept for. */
	user?: () => string | null
	schedule?: Schedule
	/** Writes the waiting sidecars when the page hides (XMP-003.29). */
	onPageHide?: OnPageHide
	/** Reads the decided counts again when the page shows again (DECISIONS-002.25). */
	onPageShow?: OnPageHide
	/** Runs `run` on each change of the page address, e.g. by the back button, until the returned stop is called (XMP-008.23). */
	onHashChange?: (run: () => void) => () => void
	toggleFullscreen?: (element: HTMLElement) => void
	/** Opens the Nextcloud trash bin, where a trash run's files can be restored (DELETE-002.12). */
	openTrashBin?: () => void
	/** Opens a folder of the user's files in Nextcloud's Files app, in a new tab (MOVE-006.31). */
	openFilesFolder?: (path: string) => void
	/** A monotonic clock in ms, which active time is measured by (STATS-001.35). */
	clock?: () => number
	/** The browser's local day as YYYY-MM-DD, which the year-in-review hint shows by (STATS-001.26). */
	today?: () => string
	/** The wall clock in Unix seconds, which the Immich time filter counts from (IMMICH-002.11). */
	now?: () => number
}

/** The browser seams the app uses in production. */
export const BROWSER_SEAMS = {
	storage: () => window.localStorage,
	sessionStorage: () => window.sessionStorage,
	// Nextcloud names the logged-in user on the page's head, as @nextcloud/auth reads it.
	user: () => document.head.dataset.user ?? null,
	schedule: browserSchedule,
	onPageHide: onBrowserPageHide,
	onPageShow: onBrowserPageShow,
	onHashChange: onBrowserHashChange,
	toggleFullscreen: toggleBrowserFullscreen,
	openTrashBin: () => window.location.assign(generateUrl('/apps/files/trashbin')),
	openFilesFolder: (path: string) => window.open(`${generateUrl('/apps/files/files')}?dir=${encodeURIComponent(path)}`, '_blank', 'noopener'),
	clock: () => performance.now(),
	today: browserDay,
	now: () => Date.now() / MS_PER_SECOND,
}
