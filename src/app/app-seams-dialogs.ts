// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SettingsList, StoredSettings } from '../logic/settings.ts'
import type { ViewStateApi } from '../settings/view-state-flow.ts'
import type { DecidedIn } from '../statistics/year-review-hint.ts'
import type { ReleaseText } from '../whatsnew/whats-new-flow.ts'

import whatsNewText from '../../whatsnew.md?raw'
import { loadSettings as apiLoadSettings, saveSettings as apiSaveSettings, cleanUpOrphanedData, loadStatistics, loadViewState, saveSettingsList, saveViewState } from '../api/index.ts'
import { decidedIn } from '../logic/year-review.ts'
import { readAppVersion } from '../shared/app-version.ts'
import { clearCache } from '../sidecars/xmp-cache-api.ts'

/** The element the server renders the app into, which carries its data attributes. */
const APP_ELEMENT = 'honeycomb'

/** The seams of the settings and the dialogs: settings, view state and the settings actions. */
export interface DialogSeams {
	loadSettings?: () => Promise<unknown>
	saveSettings?: (settings: StoredSettings) => Promise<void>
	saveSettingsList?: (name: SettingsList, items: readonly string[]) => Promise<void>
	viewState?: ViewStateApi
	/** The pictures the user decided in a year, which the year-in-review hint needs (STATS-001.25). */
	decidedIn?: DecidedIn
	clearCache?: () => Promise<void>
	/** Whether the user is an admin, who may clean up the orphaned data (SETTINGS-001.27). */
	admin?: () => boolean
	/** Whether an admin turned `protect_originals` on, which hides delete and move (ADR 0079); missing means off. */
	originalsProtected?: () => boolean
	/** Whether an admin allows deleting for good; missing means allowed (DELETE-001.24). */
	permanentDelete?: () => boolean
	cleanUp?: () => Promise<number>
	/** The release text and the installed version (APP-007). */
	whatsNew?: ReleaseText
}

/** The dialogs seams the app uses in production. */
export const DIALOG_SEAMS = {
	loadSettings: apiLoadSettings,
	saveSettings: apiSaveSettings,
	saveSettingsList,
	viewState: () => ({ loadViewState, saveViewState }),
	decidedIn: async (year: number) => decidedIn((await loadStatistics()).counters, year),
	clearCache,
	admin: () => document.getElementById(APP_ELEMENT)?.dataset.admin === 'true',
	originalsProtected: () => document.getElementById(APP_ELEMENT)?.dataset.protectOriginals === 'true',
	permanentDelete: () => document.getElementById(APP_ELEMENT)?.dataset.permanentDelete !== 'false',
	cleanUp: cleanUpOrphanedData,
	whatsNew: () => ({ source: whatsNewText, running: readAppVersion()?.honeycomb ?? null }),
}
