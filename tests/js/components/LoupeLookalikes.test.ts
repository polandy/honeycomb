// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { LookalikeAnswer, LookalikeChip } from '../../../src/logic/lookalikes.ts'

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import LoupeMoreMenu from '../../../src/components/LoupeMoreMenu.vue'
import LoupeTitleRow from '../../../src/components/LoupeTitleRow.vue'
import { DECISIONS_ONLY } from '../../../src/logic/opened-source.ts'
import { mountLoupe, PICTURES } from './mount-loupe.ts'
import { ActionsStub } from './stubs.ts'

enableAutoUnmount(afterEach)

const CHIP = '.loupe-title-row__lookalikes'

function mountRow(lookalikes: LookalikeChip | null) {
	return mount(LoupeTitleRow, {
		props: { name: 'IMG_7', index: 6, count: 120, zoom: null, infoOpen: false, filmstripOpen: true, navigationShown: false, flagButtonsShown: true, lookalikes },
	})
}

describe('LoupeTitleRow: the copies and similar chip', () => {
	// spec: LOUPE-001.44
	it('shows no slot where the source does not look up', () => {
		expect(mountRow(null).find(CHIP).exists()).toBe(false)
	})

	// spec: LOUPE-001.44
	it('keeps an empty, hidden slot while the dwell runs', () => {
		const slot = mountRow({ kind: 'waiting' }).find(CHIP)

		expect(slot.exists()).toBe(true)
		expect(slot.attributes('aria-hidden')).toBe('true')
		expect(slot.text()).toBe('')
	})

	// spec: LOUPE-001.44
	it('says Checking… and is busy while the request is under way', () => {
		const chip = mountRow({ kind: 'checking' }).find(CHIP)

		expect(chip.text()).toBe('Checking…')
		expect(chip.attributes('aria-busy')).toBe('true')
		expect(chip.attributes('aria-label')).toBe('Copies and similar: checking')
	})

	// spec: LOUPE-001.44
	it.each([
		[{ copies: 3, similar: 6 }, '3 copies · 6 similar', 'Copies and similar: 3 copies, 6 similar photos'],
		[{ copies: 1, similar: 0 }, '1 copy', 'Copies and similar: 1 copy'],
		[{ copies: 0, similar: 6 }, '6 similar', 'Copies and similar: 6 similar photos'],
		[{ copies: 0, similar: 1 }, '1 similar', 'Copies and similar: 1 similar photo'],
	])('shows the counts %j as %j, named for a screen reader', (counts, text, name) => {
		const chip = mountRow({ kind: 'counts', ...counts }).find(CHIP)

		expect(chip.find('.loupe-title-row__lookalikes-word').text()).toBe(text)
		expect(chip.attributes('aria-label')).toBe(name)
		expect(chip.attributes('aria-busy')).toBeUndefined()
	})

	// spec: LOUPE-001.44
	it('shows a quiet icon with its name where nothing was found', () => {
		const chip = mountRow({ kind: 'none' }).find(CHIP)

		expect(chip.attributes('aria-label')).toBe('No copies or similar photos')
		expect(chip.find('.loupe-title-row__lookalikes-word').exists()).toBe(false)
	})

	// spec: LOUPE-001.44
	it('opens the group on a tap, except where the check failed', async () => {
		const wrapper = mountRow({ kind: 'counts', copies: 1, similar: 1 })
		await wrapper.find(CHIP).trigger('click')

		expect(wrapper.emitted('openLookalikes')).toHaveLength(1)
		expect(wrapper.emitted('retryLookalikes')).toBeUndefined()
	})

	// spec: LOUPE-001.44
	it('says Check failed and a tap tries again', async () => {
		const wrapper = mountRow({ kind: 'failed' })
		const chip = wrapper.find(CHIP)
		await chip.trigger('click')

		expect(chip.text()).toBe('Check failed')
		expect(chip.attributes('aria-label')).toBe('Copies and similar: check failed, try again')
		expect(wrapper.emitted('retryLookalikes')).toHaveLength(1)
		expect(wrapper.emitted('openLookalikes')).toBeUndefined()
	})

	// spec: LOUPE-001.44
	it('speaks the result once, in a status region, and nothing while it checks', async () => {
		const wrapper = mountRow({ kind: 'checking' })
		const region = () => wrapper.find(`${CHIP}-status`)
		expect(region().attributes('role')).toBe('status')
		expect(region().text()).toBe('')

		await wrapper.setProps({ lookalikes: { kind: 'counts', copies: 3, similar: 6 } })
		expect(region().text()).toBe('3 copies, 6 similar photos')

		await wrapper.setProps({ lookalikes: { kind: 'failed' } })
		expect(region().text()).toBe('Check failed')
	})
})

describe('LoupeMoreMenu: Copies and similar…', () => {
	const mountMenu = (lookalikes: boolean) => mount(LoupeMoreMenu, {
		props: { movable: true, downloadable: true, filmstripOpen: true, flagButtonsShown: false, lookalikes },
		global: { stubs: { NcActions: ActionsStub } },
	})

	// spec: LOUPE-001.44
	it('offers the group first and emits it', async () => {
		const wrapper = mountMenu(true)

		expect(wrapper.findAll('li')[0]!.text()).toBe('Copies and similar…')
		await wrapper.find('li button').trigger('click')
		expect(wrapper.emitted('lookalikes')).toHaveLength(1)
	})

	// spec: LOUPE-001.44
	it('leaves the entry out where the source does not look up', () => {
		expect(mountMenu(false).text()).not.toContain('Copies and similar')
	})
})

describe('PhotoLoupe: the look-up of the shown photo', () => {
	const answer: LookalikeAnswer = { copies: { copies: [{}, {}, {}, {}] }, similar: [{ fileId: 11 }, { fileId: 12 }] }

	// spec: LOUPE-001.44
	it('asks after the dwell for the shown photo, then shows the counts and opens the group on S and on the chip', async () => {
		const lookalikesOf = vi.fn(async () => answer)
		const { wrapper, scheduler } = await mountLoupe(4, {}, false, { lookalikesOf })
		expect(wrapper.find(CHIP).attributes('aria-hidden')).toBe('true')
		expect(lookalikesOf).not.toHaveBeenCalled()

		scheduler.fire()
		await flushPromises()

		expect(lookalikesOf).toHaveBeenCalledWith(PICTURES[4]!.rendered!.fileId)
		expect(wrapper.find(CHIP).text()).toBe('3 copies · 2 similar')
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 's' }))
		await wrapper.find(CHIP).trigger('click')
		expect(wrapper.emitted('openLookalikes')).toHaveLength(2)
		expect(wrapper.emitted('openLookalikes')![0]).toEqual([PICTURES[4]])
	})

	// spec: LOUPE-001.44
	it('retries a failed check on a tap', async () => {
		const lookalikesOf = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue(answer)
		const { wrapper, scheduler } = await mountLoupe(4, {}, false, { lookalikesOf })
		scheduler.fire()
		await flushPromises()
		expect(wrapper.find(CHIP).text()).toBe('Check failed')

		await wrapper.find(CHIP).trigger('click')
		await flushPromises()

		expect(lookalikesOf).toHaveBeenCalledTimes(2)
		expect(wrapper.find(CHIP).text()).toBe('3 copies · 2 similar')
	})

	// spec: LOUPE-005.28
	it('keeps the bound of two open requests over closing and opening the loupe', async () => {
		const answers: ((given: LookalikeAnswer) => void)[] = []
		const lookalikesOf = vi.fn(() => new Promise<LookalikeAnswer>((resolve) => {
			answers.push(resolve)
		}))
		for (const index of [1, 2, 4]) {
			const { wrapper, scheduler } = await mountLoupe(index, {}, false, { lookalikesOf })
			scheduler.fire()
			await flushPromises()
			if (index !== 4) {
				wrapper.unmount()
			}
		}
		expect(lookalikesOf).toHaveBeenCalledTimes(2)

		answers[0]!(answer)
		await flushPromises()

		expect(lookalikesOf).toHaveBeenCalledTimes(3)
		expect(lookalikesOf).toHaveBeenLastCalledWith(PICTURES[4]!.rendered!.fileId)
		for (const resolve of answers) {
			resolve(answer)
		}
		await flushPromises()
	})

	// spec: LOUPE-001.44
	it('looks nothing up and shows no chip in a source without similarity', async () => {
		const lookalikesOf = vi.fn(async () => answer)
		const { wrapper, scheduler } = await mountLoupe(4, {}, false, { lookalikesOf, capabilities: DECISIONS_ONLY })
		scheduler.fire()
		await flushPromises()

		expect(lookalikesOf).not.toHaveBeenCalled()
		expect(wrapper.find(CHIP).exists()).toBe(false)
	})
})
