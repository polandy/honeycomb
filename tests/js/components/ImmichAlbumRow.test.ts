// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { AlbumSummary, ImmichAlbum } from '../../../src/logic/immich-albums.ts'

import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ImmichAlbumRow from '../../../src/components/ImmichAlbumRow.vue'

enableAutoUnmount(afterEach)

const ICELAND: ImmichAlbum = { albumId: 'a1b2c3d4-0000-4000-8000-000000000001', name: 'Iceland', shared: false, owned: true, updatedAt: '2026-11-20T18:00:00.000Z', coverAssetId: null }
const NORWAY: ImmichAlbum = { ...ICELAND, albumId: 'a1b2c3d4-0000-4000-8000-000000000002', name: 'Norway', shared: true, owned: false }
const NEWEST = 1_794_996_400
const OPEN: AlbumSummary = { assetCount: 214, picked: 100, rejected: 77, undecided: 37, newestAt: NEWEST, done: null }
const COMPLETE: AlbumSummary = { assetCount: 214, picked: 140, rejected: 74, undecided: 0, newestAt: NEWEST, done: null }
const DONE_AT = 1_795_000_000

function mountRow(summary: AlbumSummary | 'failed' | undefined, props: Record<string, unknown> = {}) {
	const observeNear = vi.fn(() => () => undefined)
	const wrapper = mount(ImmichAlbumRow, { props: { connectionId: 'andy-phone', album: ICELAND, summary, observeNear, ...props } })
	return { wrapper, observeNear }
}

const buttons = (wrapper: ReturnType<typeof mountRow>['wrapper']) => wrapper.findAll('.folder-row__actions button').map((each) => each.attributes('aria-label') ?? each.text())

describe('ImmichAlbumRow', () => {
	// spec: IMMICH-005.6, IMMICH-005.8
	it('shows the name, the counts, the split and Mark done beside Cull for an open album', () => {
		const { wrapper } = mountRow(OPEN)

		expect(wrapper.find('.folder-row__name').text()).toBe('Iceland')
		expect(wrapper.find('.folder-row__counts').text()).toContain('214 photos')
		expect(wrapper.find('.folder-row__counts').text()).toContain('37 undecided')
		expect(wrapper.find('.folder-row__counts').text()).toContain('2026')
		expect(wrapper.findAll('.folder-row__split span').map((each) => each.attributes('style'))).toEqual([expect.stringContaining('47'), expect.stringContaining('17'), expect.stringContaining('36')])
		expect(buttons(wrapper)).toEqual(['Mark done: Iceland', 'Cull Iceland'])
		expect(wrapper.find('.folder-row--done').exists()).toBe(false)
	})

	// spec: IMMICH-005.6
	it('shows the album\'s cover asset as its thumbnail, the folder icon without one', () => {
		const withCover = mountRow(OPEN, { album: { ...ICELAND, coverAssetId: 'a1b2c3d4-0000-4000-8000-0000000000c1' } }).wrapper
		const src = withCover.find('.folder-cover img').attributes('src')

		expect(src).toContain('/immich/andy-phone/assets/a1b2c3d4-0000-4000-8000-0000000000c1/image')
		expect(src).toContain('size=thumbnail')
		expect(mountRow(OPEN).wrapper.find('.folder-cover img').exists()).toBe(false)
		expect(mountRow(OPEN).wrapper.find('.folder-cover__icon').exists()).toBe(true)
	})

	// spec: IMMICH-005.29
	it('marks a shared album Shared', () => {
		expect(mountRow(OPEN, { album: NORWAY }).wrapper.find('.folder-row__parent').text()).toContain('Shared')
		expect(mountRow(OPEN).wrapper.find('.folder-row__parent').exists()).toBe(false)
	})

	// spec: IMMICH-005.11
	it('says Complete without Cull when nothing is undecided, and keeps Mark done', () => {
		const { wrapper } = mountRow(COMPLETE)

		expect(wrapper.find('.folder-row__state').text()).toContain('Complete')
		expect(buttons(wrapper)).toEqual(['Mark done: Iceland'])
		expect(wrapper.find('.folder-row__counts').text()).not.toContain('undecided')
	})

	// spec: IMMICH-005.12
	it('asks to mark the album done and to cull it', async () => {
		const { wrapper } = mountRow(OPEN)

		await wrapper.find('.folder-row__mark-done').trigger('click')
		await wrapper.find('.folder-row__cull').trigger('click')

		expect(wrapper.emitted('markDone')).toHaveLength(1)
		expect(wrapper.emitted('cull')).toHaveLength(1)
	})

	// spec: IMMICH-005.12
	it('shows Marking… and presses no second time while the write runs', async () => {
		const { wrapper } = mountRow(OPEN, { busy: true })

		expect(wrapper.find('.folder-row__mark-done').text()).toBe('Marking…')
		await wrapper.find('.folder-row__mark-done').trigger('click')
		expect(wrapper.emitted('markDone')).toBeUndefined()
	})

	// spec: IMMICH-005.14, IMMICH-005.15
	it('shows a done album as Done with Reopen, and no Cull while nothing is new', async () => {
		const { wrapper } = mountRow({ ...OPEN, assetCount: 214, done: { at: DONE_AT, assets: 214 } })

		expect(wrapper.classes()).toContain('folder-row--done')
		expect(wrapper.find('.folder-row__state').text()).toMatch(/^Done .*2026/)
		expect(wrapper.find('.folder-row__state').text()).not.toContain('new')
		expect(buttons(wrapper)).toEqual(['Reopen Iceland'])
		await wrapper.find('.folder-row__reopen').trigger('click')
		expect(wrapper.emitted('reopen')).toHaveLength(1)
	})

	// spec: IMMICH-005.15
	it('shows the photos Immich added since Mark done as n new with Cull new', async () => {
		const { wrapper } = mountRow({ ...OPEN, assetCount: 217, done: { at: DONE_AT, assets: 214 } })

		expect(wrapper.find('.folder-row__state').text()).toContain('3 new')
		expect(buttons(wrapper)).toEqual(['Reopen Iceland', 'Cull new in Iceland'])
		await wrapper.find('.folder-row__cull-new').trigger('click')
		expect(wrapper.emitted('cull')).toHaveLength(1)
	})

	// spec: IMMICH-005.15
	it('shows no new count when Immich removed photos since Mark done', () => {
		const { wrapper } = mountRow({ ...OPEN, assetCount: 200, done: { at: DONE_AT, assets: 214 } })

		expect(wrapper.find('.folder-row__state').text()).not.toMatch(/new|\s-\d/)
		expect(buttons(wrapper)).toEqual(['Reopen Iceland'])
	})

	// spec: IMMICH-005.8
	it('says Counting… without actions until the summary came', () => {
		const { wrapper } = mountRow(undefined)

		expect(wrapper.find('.folder-row__counts').text()).toContain('Counting…')
		expect(buttons(wrapper)).toEqual([])
	})

	// spec: IMMICH-005.10
	it('says Empty for an album without photos and offers nothing to mark', () => {
		const { wrapper } = mountRow({ assetCount: 0, picked: 0, rejected: 0, undecided: 0, newestAt: null, done: null })

		expect(wrapper.find('.folder-row__counts').text()).toContain('Empty')
		expect(buttons(wrapper)).toEqual([])
	})

	// spec: IMMICH-005.39
	it('says Could not count with Try again, which asks for a new count', async () => {
		const { wrapper } = mountRow('failed')

		expect(wrapper.find('.folder-row__counts').text()).toContain('Could not count')
		expect(buttons(wrapper)).toEqual(['Try again'])
		await wrapper.find('.folder-row__retry').trigger('click')
		expect(wrapper.emitted('retry')).toHaveLength(1)
	})

	// spec: IMMICH-005.37
	it('asks for its summary when it comes near the view, once, and stops watching', () => {
		const stop = vi.fn()
		let near: () => void = () => undefined
		const observeNear = vi.fn((_target: Element, _root: Element | null, onNear: () => void) => {
			near = onNear
			return stop
		})
		const { wrapper } = mountRow(undefined, { observeNear })

		expect(wrapper.emitted('near')).toBeUndefined()
		near()
		near()

		expect(wrapper.emitted('near')).toHaveLength(1)
		expect(stop).toHaveBeenCalled()
	})

	// spec: IMMICH-005.37
	it('does not watch a row whose summary is already known', () => {
		const { observeNear } = mountRow(OPEN)

		expect(observeNear).not.toHaveBeenCalled()
	})
})
