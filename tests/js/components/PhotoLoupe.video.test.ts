// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { listingEntry, picturesOf } from '../logic/listing-entries.ts'
import { button, menuItem, mountLoupe } from './mount-loupe.ts'

enableAutoUnmount(afterEach)

const PICTURES = picturesOf([
	listingEntry(1, '/P/IMG_1.JPG', { width: 3000, height: 2000 }),
	listingEntry(2, '/P/clip.mp4', { mime: 'video/mp4' }),
])
const TURN_KEYS = [',', '.', '<', '>']

describe('PhotoLoupe on a video', () => {
	// spec: LOUPE-001.45
	it('offers no rotate and no zoom, and the rotate keys do nothing', async () => {
		const { wrapper, root } = await mountLoupe(1, {}, false, { pictures: PICTURES })

		for (const key of TURN_KEYS) {
			await root.trigger('keydown', { key, shiftKey: key === '<' || key === '>' })
		}

		expect(menuItem(wrapper, 'Rotate left').exists()).toBe(false)
		expect(menuItem(wrapper, 'Rotate right').exists()).toBe(false)
		expect(button(wrapper, 'Toggle fit and 100 percent').exists()).toBe(false)
		expect(wrapper.emitted('rotate')).toBeUndefined()
	})

	// spec: LOUPE-001.45
	it('keeps both on the photo beside it', async () => {
		const { wrapper, root } = await mountLoupe(0, {}, false, { pictures: PICTURES })

		for (const key of TURN_KEYS) {
			await root.trigger('keydown', { key, shiftKey: key === '<' || key === '>' })
		}

		expect(menuItem(wrapper, 'Rotate left').exists()).toBe(true)
		expect(button(wrapper, 'Toggle fit and 100 percent').exists()).toBe(true)
		expect(wrapper.emitted('rotate')?.map(([, direction]) => direction)).toEqual(['left', 'right', 'left', 'right'])
	})
})
