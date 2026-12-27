// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent } from 'vue'
import TripMoveConfirm from '../../../src/selection-folders/components/TripMoveConfirm.vue'

/** A folder tree that offers one folder, `/Trips/Chosen`, to choose. */
const FolderTreeStub = defineComponent({
	emits: ['toggle'],
	template: '<button data-pick type="button" @click="$emit(\'toggle\', \'/Trips/Chosen\')">pick</button>',
})

const plan = { lines: [{ folderId: 200, path: '/Photos/Auswahl 2011', count: 2, most: 2, target: null, copies: [] }], photos: [], waiting: 2 }

function mountConfirm() {
	return mount(TripMoveConfirm, { props: { plan, names: '', listFolders: async () => [] }, global: { stubs: { FolderTree: FolderTreeStub } }, attachTo: document.body })
}

const choose = () => [...document.body.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Choose another folder…')!

afterEach(() => {
	document.body.replaceChildren()
})

describe('TripMoveConfirm', () => {
	// spec: SELFOLDERS-006.3
	it('opens the picker per line, closes it on a second press and sends the chosen folder', async () => {
		const wrapper = mountConfirm()

		choose().click()
		await wrapper.vm.$nextTick()
		expect(document.body.querySelector('[data-move-picker]')).not.toBeNull()
		choose().click()
		await wrapper.vm.$nextTick()
		expect(document.body.querySelector('[data-move-picker]')).toBeNull()

		choose().click()
		await wrapper.vm.$nextTick()
		;(document.body.querySelector('[data-pick]') as HTMLElement).click()
		await wrapper.vm.$nextTick()

		expect(wrapper.emitted('target')).toEqual([[200, '/Trips/Chosen']])
		expect(document.body.querySelector('[data-move-picker]')).toBeNull()
	})
})
