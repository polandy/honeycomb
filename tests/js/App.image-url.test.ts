// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import PhotoGrid from '../../src/components/PhotoGrid.vue'
import PhotoLoupe from '../../src/components/PhotoLoupe.vue'
import { gridStub, mountApp, openCull } from './app-cull.ts'

describe('App: the image URL', () => {
	it('hands the folder source\'s image URLs, built on its image URL seam, to the grid and the loupe through the cull context', async () => {
		const imageUrl = (fileId: number | string, size: number, mtime: number) => `/fake/${fileId}/${size}/${mtime}`
		const { wrapper } = mountApp({ imageUrl }, [], { PhotoGrid: gridStub().component })
		await openCull(wrapper)

		const gridUrl = wrapper.findComponent(PhotoGrid).props('imageUrl')
		expect(gridUrl?.(7, 512, 3)).toBe('/fake/7/512/3')
		wrapper.findComponent(PhotoGrid).vm.$emit('open', 0)
		await flushPromises()
		expect(wrapper.findComponent(PhotoLoupe).props('imageUrl')).toBe(gridUrl)
	})
})
