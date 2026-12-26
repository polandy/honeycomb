// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import LoupeStage from '../../../src/components/LoupeStage.vue'
import { nameOf } from './accessible-name.ts'
import { OPEN_OFFER } from './end-done-offers.ts'
import { indices, mountLoupe, PICTURES } from './mount-loupe.ts'

enableAutoUnmount(afterEach)

const DOLOMITES = { folder: '2026-10-12 Dolomites', previous: null, next: '2026-10-13 Seiser Alm', decided: 42, total: 120 }
/** The end of the folder while the tree is read, and after the read failed. */
const UNREAD = { ...DOLOMITES, next: null, unread: 'reading' }
const card = (wrapper: Awaited<ReturnType<typeof mountLoupe>>['wrapper']) => wrapper.find('.loupe-end-card')
const cardButton = (wrapper: Awaited<ReturnType<typeof mountLoupe>>['wrapper'], text: string) => card(wrapper).findAll('button').find((each) => nameOf(each.element).startsWith(text))
const names = (wrapper: Awaited<ReturnType<typeof mountLoupe>>['wrapper']) => card(wrapper).find('.end-card-actions').findAll('button').map((each) => nameOf(each.element))

describe('PhotoLoupe end card', () => {
	// spec: BROWSE-003.1, LOUPE-001.37
	it('shows the end card over the last photo by Right Arrow, the photo staying the last', async () => {
		const { wrapper, root } = await mountLoupe(9, {}, false, { folderEnd: DOLOMITES })
		expect(card(wrapper).exists()).toBe(false)

		await root.trigger('keydown', { key: 'ArrowRight' })

		expect(card(wrapper).find('.loupe-end-card__title').text()).toBe('End of 2026-10-12 Dolomites.')
		expect(card(wrapper).text()).toContain('42 of 120 decided.')
		expect(names(wrapper)).toEqual(['Open next folder ›', 'Back to the grid', 'Back to the last photo', 'Next folder 2026-10-13 Seiser Alm'])
		expect(indices(wrapper)).toBeUndefined()
		expect(wrapper.find('h2').text()).toBe('IMG_10')
	})

	// spec: BROWSE-003.2, BROWSE-003.24
	it('asks for the next folder only by its button, never by further arrow presses, key repeat or Home and End', async () => {
		const { wrapper, root } = await mountLoupe(9, {}, false, { folderEnd: DOLOMITES })
		await root.trigger('keydown', { key: 'ArrowRight' })
		await root.trigger('keydown', { key: 'ArrowRight', repeat: true })
		await root.trigger('keydown', { key: 'ArrowRight' })
		await root.trigger('keydown', { key: 'ArrowDown' })
		for (const key of ['ArrowLeft', 'ArrowUp', 'Home', 'End']) {
			await root.trigger('keydown', { key })
		}

		expect(wrapper.emitted('nextFolder')).toBeUndefined()
		expect(indices(wrapper)).toBeUndefined()
		expect(card(wrapper).exists()).toBe(true)

		await cardButton(wrapper, 'Next folder')!.trigger('click')

		expect(wrapper.emitted('nextFolder')).toHaveLength(1)
	})

	// spec: BROWSE-003.24
	it('goes back to the last photo by Esc and by Back to the last photo, the loupe staying open', async () => {
		const { wrapper, root } = await mountLoupe(9, {}, false, { folderEnd: DOLOMITES })
		await root.trigger('keydown', { key: 'ArrowRight' })
		await root.trigger('keydown', { key: 'Escape' })
		expect(card(wrapper).exists()).toBe(false)

		await root.trigger('keydown', { key: 'ArrowRight' })
		await cardButton(wrapper, 'Back to the last photo')!.trigger('click')
		expect(card(wrapper).exists()).toBe(false)
		expect(wrapper.emitted('close')).toBeUndefined()
		expect(indices(wrapper)).toBeUndefined()
		expect(wrapper.find('h2').text()).toBe('IMG_10')
	})

	// spec: SEARCH-003.16
	it('pages back from the end of the results by Left Arrow, the keys of the folder card staying with the folder card', async () => {
		const { wrapper, root } = await mountLoupe(9, {}, false, { results: { query: 'img', running: false } })
		await root.trigger('keydown', { key: 'ArrowRight' })
		expect(card(wrapper).text()).toContain('End of the results.')

		await root.trigger('keydown', { key: 'ArrowLeft' })

		expect(card(wrapper).exists()).toBe(false)
		expect(indices(wrapper)).toEqual([8])
	})

	// spec: BROWSE-003.23
	it('opens the first photo not shown yet by Show', async () => {
		const { wrapper, root } = await mountLoupe(9, {}, false, { folderEnd: { ...DOLOMITES, summary: { facts: { raw: { stay: 0, total: 0 }, bytes: { now: 0, after: 0 }, deleting: null, kinds: { pairs: 0, rawOnly: 0, renderedOnly: 10 }, taken: null }, attention: [{ kind: 'notShown', count: 2, first: 3 }] } } })
		await root.trigger('keydown', { key: 'ArrowRight' })
		await cardButton(wrapper, 'Show')!.trigger('click')

		expect(indices(wrapper)).toEqual([3])
		expect(card(wrapper).exists()).toBe(false)
	})

	// spec: BROWSE-003.3
	it('closes the loupe by Back to the grid', async () => {
		const { wrapper, root } = await mountLoupe(9, {}, false, { folderEnd: DOLOMITES })
		await root.trigger('keydown', { key: 'ArrowRight' })
		await cardButton(wrapper, 'Back to the grid')!.trigger('click')

		expect(wrapper.emitted('close')).toHaveLength(1)
	})

	// spec: BROWSE-003.1
	it('shows the card by a swipe past the last photo and hides it on paging back by the stage', async () => {
		const { wrapper } = await mountLoupe(9, {}, false, { folderEnd: DOLOMITES })
		wrapper.findComponent(LoupeStage).vm.$emit('page', 1)
		await wrapper.vm.$nextTick()
		expect(card(wrapper).exists()).toBe(true)

		wrapper.findComponent(LoupeStage).vm.$emit('page', -1)
		await wrapper.vm.$nextTick()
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
	it('reads End of the library with Back to the grid as the primary after the last folder, Right Arrow asking for nothing', async () => {
		const { wrapper, root } = await mountLoupe(9, {}, false, { folderEnd: { ...DOLOMITES, next: null } })
		await root.trigger('keydown', { key: 'ArrowRight' })
		await root.trigger('keydown', { key: 'ArrowRight' })

		expect(card(wrapper).find('.loupe-end-card__title').text()).toBe('End of the library.')
		expect(names(wrapper)).toEqual(['Back to the grid', 'Back to the last photo'])
		expect(wrapper.emitted('nextFolder')).toBeUndefined()
	})

	// spec: LOUPE-001.3
	it('shows no card for a set that is not one folder of the tree', async () => {
		const plain = await mountLoupe(9)
		await plain.root.trigger('keydown', { key: 'ArrowRight' })
		expect(card(plain.wrapper).exists()).toBe(false)
		expect(indices(plain.wrapper)).toBeUndefined()
		expect(['previousFolder', 'nextFolder', 'markDone', 'markDoneNext', 'close', 'decide'].filter((name) => plain.wrapper.emitted(name) !== undefined)).toEqual([])
	})

	// spec: BROWSE-003.29, LOUPE-001.37
	it('shows the card at once while the folder tree is read, and keeps it when the answer names the next folder', async () => {
		const { wrapper, root } = await mountLoupe(9, {}, false, { folderEnd: UNREAD })
		await root.trigger('keydown', { key: 'ArrowRight' })
		expect(card(wrapper).find('.loupe-end-card__title').text()).toBe('End of 2026-10-12 Dolomites.')
		expect(names(wrapper)).toEqual(['Back to the last photo'])

		await wrapper.setProps({ folderEnd: DOLOMITES })
		expect(names(wrapper)).toEqual(['Open next folder ›', 'Back to the grid', 'Back to the last photo', 'Next folder 2026-10-13 Seiser Alm'])
		await cardButton(wrapper, 'Next folder')!.trigger('click')
		expect(wrapper.emitted('nextFolder')).toHaveLength(1)
		expect(indices(wrapper)).toBeUndefined()
	})

	// spec: BROWSE-003.30
	it('keeps the card without a next folder when the read fails, and closes it when there is no end here', async () => {
		const { wrapper, root } = await mountLoupe(9, {}, false, { folderEnd: UNREAD })
		await root.trigger('keydown', { key: 'ArrowRight' })

		await wrapper.setProps({ folderEnd: { ...UNREAD, unread: 'failed' } })
		expect(names(wrapper)).toEqual(['Back to the grid', 'Back to the last photo'])

		await wrapper.setProps({ folderEnd: null })
		expect(card(wrapper).exists()).toBe(false)
		expect(wrapper.find('h2').text()).toBe('IMG_10')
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
		card(wrapper).findComponent({ name: 'EndCardActions' }).vm.$emit('reopen')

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
