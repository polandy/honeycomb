// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Settings, SettingsList, StoredSettings } from '../logic/settings.ts'

import { ref, shallowRef } from 'vue'
import { saveQueue } from '../logic/save-queue.ts'
import { DEFAULT_SETTINGS, parseSettings, splitChange, storedSettings } from '../logic/settings.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'

/** The server seams of the settings (ADR 0014, ADR 0051). */
export interface SettingsApi {
	loadSettings(): Promise<unknown>
	saveSettings(settings: StoredSettings): Promise<void>
	saveSettingsList(name: SettingsList, items: readonly string[]): Promise<void>
}

/** The settings object, or one list saved on its own. */
type SettingsPart = SettingsList | typeof OBJECT

const OBJECT = 'settings'

/** The user's settings: the defaults until the stored ones arrive, each change applied at once and saved whole, a list on its own. */
export function useSettings(api: SettingsApi, toast: (message: string) => void) {
	const settings = shallowRef<Settings>(DEFAULT_SETTINGS)
	let loaded: 'pending' | 'read' | 'failed' = 'pending'
	/** Whether the stored settings were read or could not be. */
	const settled = ref(false)
	let early: Partial<Settings> = {}
	// A save sends what the settings hold when its turn comes, so the newest value goes out last.
	const queue = saveQueue<SettingsPart, SettingsPart>(async (parts) => {
		const failures: unknown[] = []
		for (const part of parts) {
			await (part === OBJECT ? api.saveSettings(storedSettings(settings.value)) : api.saveSettingsList(part, settings.value[part])).catch((error: unknown) => failures.push(error))
		}
		if (failures.length > 0) {
			throw failures[0]
		}
	}, { key: (part) => part })

	api.loadSettings().then((stored) => {
		loaded = 'read'
		settled.value = true
		settings.value = { ...parseSettings(stored), ...early }
		if (Object.keys(early).length > 0) {
			save(early)
		}
	}).catch((error: unknown) => {
		loaded = 'failed'
		settled.value = true
		logger.error('Could not read the settings; the defaults apply.', { error })
		if (Object.keys(early).length > 0) {
			unsaved()
		}
	})

	/** Says that the settings last for this visit only. */
	function unsaved() {
		toast(t('honeycomb', 'Could not save the settings; they apply until you reload.'))
	}

	/** Saves each list the change touches, and the settings object when it touches another setting, one at a time; a failed save keeps them for this visit. */
	function save(patch: Partial<Settings>) {
		const { object, lists } = splitChange(patch)
		fireAndLog(queue(object ? [...lists, OBJECT] : lists).then((result) => {
			if (!result.ok) {
				logger.error('Could not save the settings.', { error: result.error })
				unsaved()
			}
		}), 'Could not save the settings')
	}

	/** Applies the change at once and saves it once the stored settings are read, never over ones that could not be. */
	function update(patch: Partial<Settings>) {
		settings.value = { ...settings.value, ...patch }
		if (loaded === 'read') {
			save(patch)
		} else if (loaded === 'pending') {
			early = { ...early, ...patch }
		} else {
			unsaved()
		}
	}

	return { settings, settled, update }
}
