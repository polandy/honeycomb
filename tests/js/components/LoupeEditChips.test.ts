import type { EditContext } from '../../../src/edit/edit-context.ts'

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import LoupeInfo from '../../../src/components/LoupeInfo.vue'
import LoupeTitleRow from '../../../src/components/LoupeTitleRow.vue'
import { EDIT_CONTEXT } from '../../../src/edit/edit-context.ts'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { readEdit } from '../../../src/logic/edit/crs.ts'
import { exposed, fakeEditContext, photo, SIZE, writeOf } from '../edit/edit-fakes.ts'

enableAutoUnmount(afterEach)
afterEach(() => {
	vi.unstubAllGlobals()
})

/** The title row over one photo whose sidecar holds the properties, read as the app reads them. */
async function mountOver(props: Record<string, string>, kind: 'rendered' | 'raw' = 'rendered') {
	vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
	const source = { kind }
	const { settings, foreign } = readEdit(new Map(Object.entries(props)), SIZE, source)
	const { context, calls } = fakeEditContext({ read: async () => ({ edit: { settings, size: SIZE, source, orientation: 1 }, foreign }) })
	const wrapper = mountRow(context)
	await flushPromises()
	expect(calls.reads).toEqual(['IMG_1'])
	expect(wrapper.get('.loupe-title-row__name').text()).toBe('IMG_1')
	return wrapper
}

function mountRow(context: EditContext) {
	return mount(LoupeTitleRow, {
		props: { picture: photo(1), name: 'IMG_1', index: 0, count: 2, zoom: null, infoOpen: false, filmstripOpen: true, navigationShown: false, flagButtonsShown: true },
		global: { provide: { [EDIT_CONTEXT as symbol]: context } },
	})
}

const BALANCE = { 'crs:WhiteBalance': 'Custom', 'crs:Temperature': '6100', 'crs:Tint': '+4' }

/** An edit context for one photo with an edit and a tone curve. */
function editedElsewhere() {
	return fakeEditContext({ read: async () => ({ edit: writeOf(exposed(1)), foreign: ['crs:ToneCurvePV2012'] }) }).context
}

describe('the loupe over an edited photo with foreign settings', () => {
	// spec: EDIT-004.19, EDIT-004.20
	it('carries the two chips right after the name in its title row', async () => {
		vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
		const wrapper = mountRow(editedElsewhere())
		await flushPromises()

		const source = wrapper.get('.loupe-title-row__source').element
		expect(Array.from(source.children).map((child) => child.classList[0])).toEqual(['loupe-title-row__name', 'edit-chips'])
		expect(wrapper.findAll('.edit-chip').map((chip) => chip.text())).toEqual(['Edited', 'Edited elsewhere'])
	})

	// spec: EDIT-004.19
	it.each([
		['only tool defaults', { 'crs:ColorNoiseReduction': '25', 'crs:LuminanceSmoothing': '0', 'crs:PostCropVignetteStyle': '1' }],
		['only a darktable history', { 'darktable:history': '' }],
	])('names nothing for %s', async (_case, props) => {
		expect((await mountOver(props)).findAll('.edit-chip')).toHaveLength(0)
	})

	// spec: EDIT-011.7
	it.each([
		['a custom white balance on a RAW', BALANCE, 'raw', 0],
		['the same white balance on a rendered photo', BALANCE, 'rendered', 1],
		['a look alone', { 'crs:Look': '' }, 'raw', 1],
	] as const)('names %s as far as it is foreign', async (_case, props, kind, chips) => {
		expect((await mountOver(props, kind)).findAll('.edit-chip--elsewhere')).toHaveLength(chips)
	})

	// spec: EDIT-004.20
	it('says in the info sheet that other programs may not show the edit', async () => {
		const wrapper = mount(LoupeInfo, {
			props: { picture: photo(1), decision: UNDECIDED },
			global: { provide: { [EDIT_CONTEXT as symbol]: editedElsewhere() } },
		})
		await flushPromises()

		expect(wrapper.text()).toContain('Other programs may show this photo without the edit.')
		expect(wrapper.text()).toContain('Some settings from another program are not shown here.')
	})
})
