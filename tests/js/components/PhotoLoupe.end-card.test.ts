// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import LoupeStage from '../../../src/components/LoupeStage.vue'
import { OPEN_OFFER } from './end-done-offers.ts'
import { indices, mountLoupe, PICTURES } from './mount-loupe.ts'

enableAutoUnmount(afterEach)

const DOLOMITES = { folder: '2026-10-12 Dolomites', previous: null, next: '2026-10-13 Seiser Alm', decided: 42, total: 120 }
const card = (wrapper: Awaited<ReturnType<typeof mountLoupe>>['wrapper']) => wrapper.find('.loupe-end-card')
const cardButton = (wrapper: Awaited<ReturnType<typeof mountLoupe>>['wrapper'], text: string) => card(wrapper).findAll('button').find((each) => each.text().startsWith(text))

describe('PhotoLoupe end card', () => {
	// spec: BROWSE-003.1, LOUPE-001.37
	it('shows the end card over the last photo by Right Arrow, the photo staying the last', async () => {
		const { wrapper, root } = await mountLoupe(9, {}, false, { folderEnd: DOLOMITES })
		expect(card(wrapper).exists()).toBe(false)

		await root.trigger('keydown', { key: 'ArrowRight' })

		expect(card(wrapper).text()).toContain('End of 2026-10-12 Dolomites. 42 of 120 decided.')
		expect(card(wrapper).findAll('button').map((each) => each.text())).toEqual(['Next folder: 2026-10-13 Seiser Alm ›', 'Back to the grid'])
		expect(indices(wrapper)).toBeUndefined()
		expect(wrapper.find('h2').text()).toBe('IMG_10')
	})

	// spec: BROWSE-003.2
	it('asks for the next folder only by its button, never by further Right Arrow presses or key repeat', async () => {
		const { wrapper, root } = await mountLoupe(9, {}, false, { folderEnd: DOLOMITES })
		await root.trigger('keydown', { key: 'ArrowRight' })
		await root.trigger('keydown', { key: 'ArrowRight', repeat: true })
		await root.trigger('keydown', { key: 'ArrowRight' })
		await root.trigger('keydown', { key: 'ArrowDown' })

		expect(wrapper.emitted('nextFolder')).toBeUndefined()
		expect(card(wrapper).exists()).toBe(true)

		await cardButton(wrapper, 'Next folder')!.trigger('click')

		expect(wrapper.emitted('nextFolder')).toHaveLength(1)
	})

	// spec: BROWSE-003.3
	it('closes the loupe by Back to the grid', async () => {
		const { wrapper, root } = await mountLoupe(9, {}, false, { folderEnd: DOLOMITES })
		await root.trigger('keydown', { key: 'ArrowRight' })
		await cardButton(wrapper, 'Back to the grid')!.trigger('click')

		expect(wrapper.emitted('close')).toHaveLength(1)
	})

	// spec: BROWSE-003.1
	it('shows the card by a swipe past the last photo and hides it on paging back', async () => {
		const { wrapper, root } = await mountLoupe(9, {}, false, { folderEnd: DOLOMITES })
		wrapper.findComponent(LoupeStage).vm.$emit('page', 1)
		await wrapper.vm.$nextTick()
		expect(card(wrapper).exists()).toBe(true)

		await root.trigger('keydown', { key: 'ArrowLeft' })
		expect(card(wrapper).exists()).toBe(false)
		expect(indices(wrapper)).toEqual([8])
	})

	// spec: BROWSE-003.1
	it('keeps the card while the folder\'s counts update, and hides it for another folder', async () => {
		const { wrapper, root } = await mountLoupe(9, {}, false, { folderEnd: DOLOMITES })
		await root.trigger('keydown', { key: 'ArrowRight' })

		await wrapper.setProps({ folderEnd: { ...DOLOMITES, decided: 43 } })
		expect(card(wrapper).text()).toContain('43 of 120 decided.')

		await wrapper.setProps({ folderEnd: { ...DOLOMITES, folder: '2026-10-13 Seiser Alm', next: null } })
		expect(card(wrapper).exists()).toBe(false)
	})

	// spec: BROWSE-003.6
	it('reads End of the library with Back to the grid only after the last folder, Right Arrow asking for nothing', async () => {
		const { wrapper, root } = await mountLoupe(9, {}, false, { folderEnd: { ...DOLOMITES, next: null } })
		await root.trigger('keydown', { key: 'ArrowRight' })
		await root.trigger('keydown', { key: 'ArrowRight' })

		expect(card(wrapper).text()).toContain('End of the library.')
		expect(card(wrapper).findAll('button').map((each) => each.text())).toEqual(['Back to the grid'])
		expect(wrapper.emitted('nextFolder')).toBeUndefined()
	})

	// spec: LOUPE-001.3
	it('shows no card for a set that is not one folder of the tree', async () => {
		const plain = await mountLoupe(9)
		await plain.root.trigger('keydown', { key: 'ArrowRight' })
		expect(card(plain.wrapper).exists()).toBe(false)
		expect(indices(plain.wrapper)).toBeUndefined()
	})

	// spec: LOUPE-001.3
	it('pages to the last photo without a card before it', async () => {
		const before = await mountLoupe(8, {}, false, { folderEnd: DOLOMITES })
		await before.root.trigger('keydown', { key: 'ArrowRight' })
		expect(card(before.wrapper).exists()).toBe(false)
		expect(indices(before.wrapper)).toEqual([9])
	})

	// spec: BROWSE-003.9, BROWSE-003.10, BROWSE-003.11
	it('passes the card\'s Mark done and open next, Mark done and Reopen on, keeping the card', async () => {
		const { wrapper, root } = await mountLoupe(9, {}, false, { folderEnd: { ...DOLOMITES, offer: OPEN_OFFER } })
		await root.trigger('keydown', { key: 'ArrowRight' })
		await cardButton(wrapper, 'Mark done and open next')!.trigger('click')
		await card(wrapper).findAll('button').find((each) => each.text() === 'Mark done')!.trigger('click')
		card(wrapper).findComponent({ name: 'FolderEndDone' }).vm.$emit('reopen')

		expect(['markDoneNext', 'markDone', 'reopen'].map((name) => wrapper.emitted(name)?.length)).toEqual([1, 1, 1])
		expect(card(wrapper).exists()).toBe(true)
	})

	// spec: LOUPE-001.37
	it('keeps the card when the pictures come again as a new list of the same pictures, and hides it when they change', async () => {
		const { wrapper, root } = await mountLoupe(9, {}, false, { folderEnd: DOLOMITES })
		await root.trigger('keydown', { key: 'ArrowRight' })

		await wrapper.setProps({ pictures: [...PICTURES] })
		expect(card(wrapper).exists()).toBe(true)

		await wrapper.setProps({ pictures: [...PICTURES].reverse() })
		expect(card(wrapper).exists()).toBe(false)
	})
})
