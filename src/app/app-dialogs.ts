// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { NavigationTarget } from '../logic/cull-location.ts'

import { ref } from 'vue'
import { SETTINGS_ABOUT_TARGET } from '../logic/cull-location.ts'
import { cleanUpWithToast, clearCacheWithToast } from '../settings/cache-clear.ts'
import { copyVersionWithToast } from '../settings/copy-version.ts'
import { ABOUT_SECTION } from '../settings/sections.ts'
import { readAppVersion } from '../shared/app-version.ts'

/** The server actions the settings dialog offers. */
export interface SettingsActions {
	readonly clearCache: () => Promise<void>
	readonly cleanUp: () => Promise<number>
}

/** How the dialogs tell the user how an action went. */
export interface DialogToast {
	readonly show: (message: string) => void
	readonly showError: (message: string) => void
}

/** The app shell's own dialogs: the settings, the shortcut sheet and the Immich connection details. */
export function useAppDialogs(actions: SettingsActions, toast: DialogToast) {
	const settingsOpen = ref(false)
	const settingsSection = ref<string | null>(null)
	const shortcutsOpen = ref(false)
	const connectionOpen = ref(false)

	/** Opens the settings, scrolled to the section when one is named (SETTINGS-001.45). */
	function openSettings(section: string | null = null) {
		settingsSection.value = section
		settingsOpen.value = true
	}

	return {
		settingsOpen,
		settingsSection,
		/** Opens the settings, scrolled to the section when one is named (SETTINGS-001.45). */
		openSettings,
		shortcutsOpen,
		connectionOpen,
		/** Opens or closes the shortcut sheet. */
		toggleShortcuts: () => (shortcutsOpen.value = !shortcutsOpen.value),
		/** Whether a dialog that takes the keys is open; the shortcut sheet leaves them to the app. */
		holdsKeys: () => settingsOpen.value || connectionOpen.value,
		/** Opens the settings the way an address target asks: at *About* or at the top (SETTINGS-001.45). */
		openSettingsTarget: (target: NavigationTarget) => openSettings(target === SETTINGS_ABOUT_TARGET ? ABOUT_SECTION : null),
		/** The settings dialog's actions, each with its toast. */
		settingsActions: {
			clearCache: () => clearCacheWithToast(actions.clearCache, toast.show, toast.showError),
			copyVersion: () => copyVersionWithToast(readAppVersion(), (text) => navigator.clipboard.writeText(text), toast.show, toast.showError),
			cleanUp: () => cleanUpWithToast(actions.cleanUp, toast.show, toast.showError),
		},
	}
}
