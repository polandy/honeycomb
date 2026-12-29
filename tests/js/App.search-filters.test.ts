// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SearchMatch } from '../../src/api/search.ts'

import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import PhotoGrid from '../../src/components/PhotoGrid.vue'
import PhotoLoupe from '../../src/components/PhotoLoupe.vue'
import SearchField from '../../src/components/SearchField.vue'
import { mountApp, openCull, SEARCH_TOOLBAR } from './app-cull.ts'
import { listingEntry } from './logic/listing-entries.ts'

enableAutoUnmount(afterEach)

const FOUND: SearchMatch[] = [901, 902, 903].map((id) => ({ root: '/Trip', folder: '/Trip/Day', name: `IMG_${id}`, permissions: 31, files: [listingEntry(id, `/Trip/Day/IMG_${id}.jpg`)] }))

/** Presses a key on the page. */
async function press(key: string) {
	document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
	await flushPromises()
}

describe('App: the keys over filtered search results', () => {
	it('decides and opens the photo focused among those that pass, not the one at its index of all found', async () => {
		const { wrapper, grid } = mountApp({
			searchPage: async () => ({ matches: FOUND, scanned: 3, folder: '/Trip/Day', nextCursor: null, unreadable: [] }),
			schedule: () => () => undefined,
		}, [], { GridToolbar: SEARCH_TOOLBAR })
		await openCull(wrapper)
		const field = wrapper.findComponent(SearchField)
		field.vm.$emit('update:text', 'img')
		field.vm.$emit('submit')
		await flushPromises()
		const shown = () => wrapper.findComponent(PhotoGrid).props('pictures').map(({ baseName }) => baseName)
		expect(shown()).toEqual(['IMG_901', 'IMG_902', 'IMG_903'])
		grid.focused = 2
		await press('x')

		wrapper.findComponent(SEARCH_TOOLBAR).vm.$emit('update:flags', new Set(['rejected']))
		await flushPromises()
		expect(shown()).toEqual(['IMG_903'])
		grid.focused = 0
		await press('4')
		const { decisionOf, pictures } = wrapper.findComponent(PhotoGrid).props()
		expect(decisionOf!(pictures[0]!)).toMatchObject({ flag: 'rejected', rating: 4 })

		await press('e')
		expect(wrapper.findComponent(PhotoLoupe).props('pictures').map(({ baseName }) => baseName)).toEqual(['IMG_903'])
	})
})
