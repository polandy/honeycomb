// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import LoupeTitleRow from '../../../src/components/LoupeTitleRow.vue'
import { fileKind } from '../../../src/logic/pair-badge.ts'
import { listingEntry, pictureOf, picturesOf } from '../logic/listing-entries.ts'
import { mountLoupe } from './mount-loupe.ts'

enableAutoUnmount(afterEach)

const MIXED = picturesOf([listingEntry(1, '/P/IMG_1.CR3'), listingEntry(2, '/P/IMG_1.JPG'), listingEntry(3, '/P/IMG_2.NEF'), listingEntry(4, '/P/IMG_3.JPG')])
const JPEGS = picturesOf([listingEntry(1, '/P/IMG_1.JPG'), listingEntry(2, '/P/IMG_2.JPG')])
/** Each filmstrip thumbnail's two squares, as the state of each. */
const squares = (root: ReturnType<typeof mount>) => root.findAll('.loupe-filmstrip__photo').map((thumb) => thumb.findAll('.file-kind-chip__slot').map((slot) => slot.classes().find((name) => name.startsWith('file-kind-chip__slot--'))!.replace('file-kind-chip__slot--', '')))

describe('LoupeTitleRow file kind', () => {
	const mountRow = (kind: ReturnType<typeof fileKind> | null) => mount(LoupeTitleRow, {
		props: { name: 'IMG_7', index: 6, count: 120, zoom: null, infoOpen: false, filmstripOpen: true, navigationShown: false, flagButtonsShown: true, kind },
	})

	// spec: LOUPE-001.36
	it('follows the name with the file kind chip, named for assistive technology', () => {
		const wrapper = mountRow(fileKind(pictureOf(listingEntry(1, '/P/IMG_7.CR3'), listingEntry(2, '/P/IMG_7.JPG')), true))
		const chip = wrapper.find('.loupe-title-row__kind')

		expect(chip.element.parentElement!.previousElementSibling!.classList).toContain('loupe-title-row__source')
		expect(chip.attributes('role')).toBe('img')
		expect(chip.attributes('aria-label')).toBe('JPG+CR3 pair')
		expect(chip.findAll('.file-kind-chip__slot').map((slot) => slot.attributes('data-slot'))).toEqual(['RAW ✓', 'JPG'])
	})

	// spec: LOUPE-001.36
	it('shows no chip without a kind', () => {
		expect(mountRow(null).find('.loupe-title-row__kind').exists()).toBe(false)
	})
})

describe('PhotoLoupe file kind', () => {
	// spec: LOUPE-001.36
	it('shows the shown picture\'s chip and a marker on every filmstrip thumbnail', async () => {
		const { wrapper } = await mountLoupe(1, {}, false, { pictures: MIXED })

		expect(wrapper.find('.loupe-title-row__kind').attributes('aria-label')).toBe('NEF only')
		expect(squares(wrapper)).toEqual([['raw', 'rendered'], ['raw', 'missing'], ['missing', 'rendered']])
	})

	// spec: LOUPE-001.36, GRID-001.28
	it('shows neither in a folder set without any RAW', async () => {
		const { wrapper } = await mountLoupe(0, {}, false, { pictures: JPEGS })

		expect(wrapper.find('.loupe-title-row__kind').exists()).toBe(false)
		expect(wrapper.findAll('.loupe-filmstrip__photo')).toHaveLength(2)
		expect(wrapper.find('.file-kind-chip').exists()).toBe(false)
	})

	// spec: LOUPE-001.36
	it('shows neither for a source without file kinds', async () => {
		const { wrapper } = await mountLoupe(1, {}, false, { pictures: MIXED, fileKinds: false })

		expect(wrapper.find('.loupe-title-row__kind').exists()).toBe(false)
		expect(wrapper.find('.file-kind-chip').exists()).toBe(false)
	})
})
