// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installMarkedCatalogue, uninstallMarkedCatalogue } from '../l10n/marked-catalogue.ts'
import { listingEntry, pictureOf } from '../logic/listing-entries.ts'
import { fakeLoads, mountTile } from './tile-loads.ts'

const PAIR = pictureOf(listingEntry(1, '/A/IMG_0001.JPG', { mtime: 7 }), listingEntry(2, '/A/IMG_0001.CR3'))

describe('PhotoTile failed preview', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(uninstallMarkedCatalogue)

	// spec: GRID-001.23
	it('dims a tile whose small preview failed, with a broken-image glyph, its name, its type, No preview and the failure in its label', async () => {
		const { loads, settled } = fakeLoads()
		const wrapper = mountTile(PAIR, { loads })
		expect(wrapper.find('.photo-tile__failed').exists()).toBe(false)

		await settled('/img/1/256/7', 'reject')

		expect(wrapper.classes()).toContain('photo-tile--failed')
		expect(wrapper.find('.photo-tile__failed svg').exists()).toBe(true)
		expect(wrapper.find('.preview-fallback__name').text()).toBe('IMG_0001')
		expect(wrapper.find('.preview-fallback__type').text()).toBe('JPG')
		expect(wrapper.find('.preview-fallback__note').text()).toBe('[de] No preview')
		expect(wrapper.attributes('aria-label')).toContain('Preview failed to load')
		expect(wrapper.emitted('imageFailed')).toEqual([[true]])
	})

	// spec: GRID-001.23
	it('loads the small preview again on a retry and shows it when it arrives', async () => {
		const { started, loads, settled } = fakeLoads()
		const wrapper = mountTile(PAIR, { loads })
		await settled('/img/1/256/7', 'reject')

		await wrapper.setProps({ retry: 1 })
		expect(started).toEqual(['/img/1/256/7', '/img/1/256/7'])
		expect(wrapper.classes()).not.toContain('photo-tile--failed')
		expect(wrapper.classes()).toContain('skeleton-tile')
		await settled('/img/1/256/7')

		expect(wrapper.find('img').attributes('src')).toBe('/img/1/256/7')
		expect(wrapper.find('.photo-tile__failed').exists()).toBe(false)
		expect(wrapper.emitted('imageFailed')).toEqual([[true], [false]])
	})

	// spec: GRID-001.23
	it('reports that it no longer failed when it unmounts', async () => {
		const { loads, settled } = fakeLoads()
		const reports: boolean[] = []
		const wrapper = mountTile(PAIR, { loads, onImageFailed: (failed: boolean) => reports.push(failed) })
		await settled('/img/1/256/7', 'reject')

		wrapper.unmount()

		expect(reports).toEqual([true, false])
	})

	// spec: GRID-001.23
	it('ignores a retry while the preview shows or is on its way', async () => {
		const { started, loads, settled } = fakeLoads()
		const wrapper = mountTile(PAIR, { loads })

		await wrapper.setProps({ retry: 1 })
		await settled('/img/1/256/7')
		await wrapper.setProps({ retry: 2 })

		expect(started).toEqual(['/img/1/256/7', '/img/1/1024/7'])
	})
})

describe('PhotoTile in a trash run', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(uninstallMarkedCatalogue)

	// spec: GRID-001.32
	it('dims a waiting photo, spins on the current one and stays with a Not moved badge when its files failed', () => {
		const idle = mountTile(PAIR)
		const pending = mountTile(PAIR, { trashMark: 'pending' })
		const current = mountTile(PAIR, { trashMark: 'current' })
		const failed = mountTile(PAIR, { trashMark: 'failed' })

		expect(idle.find('.photo-tile__trash').exists()).toBe(false)
		expect([pending, current, failed].map((tile) => tile.classes('photo-tile--trashing'))).toEqual([true, true, false])
		expect([pending, current, failed].map((tile) => tile.find('.photo-tile__trash-spinner').exists())).toEqual([false, true, false])
		expect(failed.find('.photo-tile__trash').text()).toContain('Not moved')
		expect(failed.attributes('aria-label')).toContain('Not moved')
		expect(pending.find('.photo-tile__trash').exists()).toBe(false)
	})

	// spec: DELETE-005.26
	it('dims a photo queued for the background delete with a clock badge, and dashes the one on its way', () => {
		const queued = mountTile(PAIR, { trashMark: 'queued' })
		const moving = mountTile(PAIR, { trashMark: 'moving' })
		const idle = mountTile(PAIR)

		expect([queued, moving, idle].map((tile) => tile.classes('photo-tile--queued'))).toEqual([true, true, false])
		expect([queued, moving, idle].map((tile) => tile.classes('photo-tile--moving'))).toEqual([false, true, false])
		expect(queued.find('.photo-tile__queue').text()).toContain('queued')
		expect(moving.find('.photo-tile__queue').text()).toContain('moving')
		expect(idle.find('.photo-tile__queue').exists()).toBe(false)
		expect([queued, moving].map((tile) => tile.attributes('aria-label')!.endsWith('queued for trash'))).toEqual([true, true])
		expect([queued, moving].map((tile) => tile.classes('photo-tile--trashing'))).toEqual([false, false])
	})
})
