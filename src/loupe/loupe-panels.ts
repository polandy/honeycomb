// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Ref } from 'vue'
import type { ViewStateStore } from '../settings/view-state-flow.ts'
import type { BrowserStorage } from '../shared/browser-storage.ts'

import { computed, ref, watch } from 'vue'
import { INFO_PANEL, parsePanelWidth } from '../logic/panel-width.ts'
import { readStored, writeStored } from '../shared/browser-storage.ts'

export const INFO_WIDTH_KEY = 'honeycomb.infoWidth'
export const NAVIGATION_SHOWN_KEY = 'honeycomb.loupeNavigationShown'

/** The loupe's panels: the info panel's width and whether Nextcloud's navigation shows depend on the screen and stay in the browser like the tile size; the open state, the gesture guide and the first-series hint come from the view state, except that a sheet's open state is the loupe's own and starts closed (LOUPE-001.50). */
export function useLoupePanels(storage: BrowserStorage, viewState: ViewStateStore, sheet: Readonly<Ref<boolean>>) {
	const infoWidth = ref(parsePanelWidth(readStored(storage, INFO_WIDTH_KEY), INFO_PANEL))
	const navigationShown = ref(readStored(storage, NAVIGATION_SHOWN_KEY) === 'true')
	const sheetOpen = ref(false)
	watch(sheet, () => (sheetOpen.value = false))

	return {
		infoOpen: computed(() => (sheet.value ? sheetOpen.value : viewState.infoPanelOpen.value)),
		infoWidth,
		navigationShown,
		viewStateRead: viewState.loaded,
		gestureGuideSeen: viewState.gestureGuideSeen,
		setInfoOpen(open: boolean) {
			if (sheet.value) {
				sheetOpen.value = open
			} else {
				viewState.setInfoPanelOpen(open)
			}
		},
		setInfoWidth(width: number) {
			infoWidth.value = width
			writeStored(storage, INFO_WIDTH_KEY, String(width))
		},
		setNavigationShown(shown: boolean) {
			navigationShown.value = shown
			writeStored(storage, NAVIGATION_SHOWN_KEY, String(shown))
		},
		dismissGestureGuide: viewState.dismissGestureGuide,
		seriesHintSeen: viewState.seriesHintSeen,
		dismissSeriesHint: viewState.dismissSeriesHint,
	}
}
