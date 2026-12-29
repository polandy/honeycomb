// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ViewState } from '../../src/logic/view-state.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { nextTick, ref } from 'vue'
import { INFO_WIDTH_KEY, NAVIGATION_SHOWN_KEY, useLoupePanels } from '../../src/loupe/loupe-panels.ts'
import { fakeStorage, fakeViewState } from './app-cull.ts'

describe('useLoupePanels', () => {
	it('starts with the info panel closed at its initial width', async () => {
		const panels = useLoupePanels(fakeStorage(), fakeViewState(), ref(false))
		await flushPromises()

		expect([panels.infoOpen.value, panels.infoWidth.value]).toEqual([false, 300])
	})

	// spec: LOUPE-001.13, LOUPE-003.6
	it('keeps the width in the browser and the open state in the view state', async () => {
		const stored: Record<string, string> = { [INFO_WIDTH_KEY]: '999' }
		const saved: Partial<ViewState>[] = []
		const panels = useLoupePanels(fakeStorage(stored), fakeViewState({ info_panel_open: true }, saved), ref(false))
		await flushPromises()
		expect([panels.infoOpen.value, panels.infoWidth.value]).toEqual([true, 480])

		panels.setInfoOpen(false)
		panels.setInfoWidth(256)

		expect(stored).toEqual({ [INFO_WIDTH_KEY]: '256' })
		expect(saved).toEqual([{ info_panel_open: false }])
		expect([panels.infoOpen.value, panels.infoWidth.value]).toEqual([false, 256])
	})

	// spec: LOUPE-001.14
	it('covers the Nextcloud navigation until it is shown, and keeps that choice', () => {
		const stored: Record<string, string> = {}
		const panels = useLoupePanels(fakeStorage(stored), fakeViewState(), ref(false))
		expect(panels.navigationShown.value).toBe(false)

		panels.setNavigationShown(true)

		expect(stored).toEqual({ [NAVIGATION_SHOWN_KEY]: 'true' })
		expect(useLoupePanels(fakeStorage(stored), fakeViewState(), ref(false)).navigationShown.value).toBe(true)
	})

	// spec: LOUPE-001.15, LOUPE-003.6
	it('shows the gesture guide until it is dismissed once', async () => {
		const saved: Partial<ViewState>[] = []
		const panels = useLoupePanels(fakeStorage(), fakeViewState({ gesture_guide_seen: null }, saved), ref(false))
		await flushPromises()
		expect(panels.gestureGuideSeen.value).toBe(false)

		panels.dismissGestureGuide()

		expect(panels.gestureGuideSeen.value).toBe(true)
		expect(saved).toEqual([{ gesture_guide_seen: true }])
	})

	// spec: LOUPE-001.16
	it('works for this visit where the browser blocks site data', () => {
		const panels = useLoupePanels(fakeStorage({}, true), fakeViewState(), ref(false))

		panels.setInfoOpen(true)
		panels.setInfoWidth(240)
		panels.setNavigationShown(true)

		expect([panels.infoOpen.value, panels.infoWidth.value, panels.navigationShown.value]).toEqual([true, 240, true])
	})
	// spec: LOUPE-001.50
	it('starts the sheet closed over a remembered open panel and saves nothing of it', async () => {
		const saved: Partial<ViewState>[] = []
		const panels = useLoupePanels(fakeStorage(), fakeViewState({ info_panel_open: true }, saved), ref(true))
		await flushPromises()
		expect(panels.infoOpen.value).toBe(false)

		panels.setInfoOpen(true)
		expect(panels.infoOpen.value).toBe(true)
		panels.setInfoOpen(false)

		expect(panels.infoOpen.value).toBe(false)
		expect(saved).toEqual([])
	})

	// spec: LOUPE-001.50
	it('closes the sheet on every turn to it and shows the side panel as remembered', async () => {
		const sheet = ref(false)
		const panels = useLoupePanels(fakeStorage(), fakeViewState({ info_panel_open: true }), sheet)
		await flushPromises()
		const turn = async (toSheet: boolean) => {
			sheet.value = toSheet
			await nextTick()
			return panels.infoOpen.value
		}

		expect(await turn(true)).toBe(false)
		panels.setInfoOpen(true)
		expect(await turn(false)).toBe(true)
		expect(await turn(true)).toBe(false)
	})
})
