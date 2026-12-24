// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import LoupeInfo from '../../../src/components/LoupeInfo.vue'
import LoupeTitleRow from '../../../src/components/LoupeTitleRow.vue'
import { EDIT_CONTEXT } from '../../../src/edit/edit-context.ts'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { exposed, fakeEditContext, photo, writeOf } from '../edit/edit-fakes.ts'

enableAutoUnmount(afterEach)
afterEach(() => {
	vi.unstubAllGlobals()
})

/** An edit context for one photo with an edit and a tone curve. */
function editedElsewhere() {
	return fakeEditContext({ read: async () => ({ edit: writeOf(exposed(1)), foreign: ['crs:ToneCurvePV2012'] }) }).context
}

describe('the loupe over an edited photo with foreign settings', () => {
	// spec: EDIT-004.19, EDIT-004.20
	it('carries the two chips right after the name in its title row', async () => {
		vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
		const wrapper = mount(LoupeTitleRow, {
			props: { picture: photo(1), name: 'IMG_1', index: 0, count: 2, zoom: null, infoOpen: false, filmstripOpen: true, navigationShown: false, flagButtonsShown: true },
			global: { provide: { [EDIT_CONTEXT as symbol]: editedElsewhere() } },
		})
		await flushPromises()

		const source = wrapper.get('.loupe-title-row__source').element
		expect(Array.from(source.children).map((child) => child.classList[0])).toEqual(['loupe-title-row__name', 'edit-chips'])
		expect(wrapper.findAll('.edit-chip').map((chip) => chip.text())).toEqual(['Edited', 'Edited elsewhere'])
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
