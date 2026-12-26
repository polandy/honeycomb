// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { LookalikeAnswer } from '../../../src/logic/lookalikes.ts'

import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { listingEntry, picturesOf } from '../logic/listing-entries.ts'
import { button, menuItem, mountLoupe } from './mount-loupe.ts'

enableAutoUnmount(afterEach)

const PICTURES = picturesOf([
	listingEntry(1, '/P/IMG_1.JPG', { width: 3000, height: 2000 }),
	listingEntry(2, '/P/clip.mp4', { mime: 'video/mp4' }),
])
const TURN_KEYS = [',', '.', '<', '>']
const CHIP = '.loupe-title-row__lookalikes'
const MENU_ENTRY = 'Copies and similar…'
const ANSWER: LookalikeAnswer = { copies: { copies: [{}] }, similar: [] }

/** The loupe on `pictures` at `index`, with the look-up's dwell already over. */
async function mountLookup(index: number, pictures = PICTURES) {
	const lookalikesOf = vi.fn(async () => ANSWER)
	const mounted = await mountLoupe(index, {}, false, { pictures, lookalikesOf })
	mounted.scheduler.fire()
	await flushPromises()
	return { ...mounted, lookalikesOf }
}

function pressLookalikes() {
	document.dispatchEvent(new KeyboardEvent('keydown', { key: 's' }))
}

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

	// spec: LOUPE-001.45
	it('asks for no lookalikes on a video', async () => {
		const { wrapper, lookalikesOf } = await mountLookup(1)
		pressLookalikes()

		expect(lookalikesOf).not.toHaveBeenCalled()
		expect(wrapper.find(CHIP).exists()).toBe(false)
		expect(wrapper.emitted('openLookalikes')).toBeUndefined()
		expect(menuItem(wrapper, MENU_ENTRY).exists()).toBe(false)
	})

	// spec: LOUPE-001.45
	it('asks for them on the photo beside it', async () => {
		const { wrapper, lookalikesOf } = await mountLookup(0)
		pressLookalikes()

		expect(lookalikesOf).toHaveBeenCalledExactlyOnceWith(1, expect.any(AbortSignal))
		expect(wrapper.find(CHIP).exists()).toBe(true)
		expect(wrapper.emitted('openLookalikes')).toEqual([[PICTURES[0]]])
		expect(menuItem(wrapper, MENU_ENTRY).exists()).toBe(true)
	})

	// spec: LOUPE-001.45
	it('takes the chip away when the user pages from a photo to a video', async () => {
		const { wrapper, lookalikesOf } = await mountLookup(0)
		await wrapper.setProps({ index: 1 })

		expect(wrapper.find(CHIP).exists()).toBe(false)
		expect(menuItem(wrapper, MENU_ENTRY).exists()).toBe(false)
		expect(lookalikesOf).toHaveBeenCalledTimes(1)
	})

	// spec: LOUPE-001.45
	it('asks for none with only videos in the list', async () => {
		const { lookalikesOf } = await mountLookup(0, picturesOf([listingEntry(2, '/P/clip.mp4', { mime: 'video/mp4' })]))

		expect(lookalikesOf).not.toHaveBeenCalled()
	})
})
