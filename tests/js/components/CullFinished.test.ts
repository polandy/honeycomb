// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import CullFinished from '../../../src/components/CullFinished.vue'
import { pageUrl } from '../../../src/folders/navigation-items.ts'
import { formatPercent } from '../../../src/shared/l10n.ts'
import { mountTooltip } from './mount-tooltip.ts'

const NUMBERS = {
	decided: 3,
	picked: 2,
	unflagged: 0,
	rejected: 1,
	undecided: 0,
	trashed: 1,
	deleted: 0,
	freedBytes: 1024,
	sidecarsCreated: 1,
	sidecarsUpdated: 0,
	before: { pictures: 3, bytes: 3072 },
	after: { pictures: 2, bytes: 2048 },
	activeMs: 0,
	perMinute: null,
}

enableAutoUnmount(afterEach)

describe('CullFinished', () => {
	// spec: APP-001.16
	it('closes on Escape like Close', () => {
		const wrapper = mount(CullFinished, { props: { numbers: NUMBERS }, attachTo: document.body })

		document.body.querySelector('button')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))

		expect(wrapper.emitted('close')).toEqual([[]])
		wrapper.unmount()
	})

	// spec: STATS-001.40
	it('opens the statistics page from Statistics', () => {
		const wrapper = mount(CullFinished, { props: { numbers: NUMBERS }, attachTo: document.body })

		const link = [...document.body.querySelectorAll('a')].find((each) => each.textContent?.trim() === 'Statistics')

		expect(link?.getAttribute('href')).toBe(pageUrl('statistics'))
		wrapper.unmount()
	})

	// spec: FOLDERS-008.8
	it('offers Mark folder done when the folder may be marked, and asks for it', async () => {
		const wrapper = mount(CullFinished, { props: { numbers: NUMBERS, markable: true }, attachTo: document.body })

		const button = [...document.body.querySelectorAll('button')].find((each) => each.textContent?.trim() === 'Mark folder done')
		button!.click()
		await wrapper.vm.$nextTick()

		expect(wrapper.emitted('markDone')).toHaveLength(1)
		expect(wrapper.emitted('close')).toHaveLength(1)
		wrapper.unmount()
	})

	// spec: FOLDERS-008.9
	it('offers no Mark folder done otherwise', () => {
		const wrapper = mount(CullFinished, { props: { numbers: NUMBERS }, attachTo: document.body })

		expect([...document.body.querySelectorAll('button')].map((each) => each.textContent?.trim())).not.toContain('Mark folder done')
		wrapper.unmount()
	})

	// spec: STATS-001.91
	it('makes Mark folder done the primary button when every photo is decided', () => {
		const wrapper = mount(CullFinished, { props: { numbers: NUMBERS, markable: true }, attachTo: document.body })

		const buttons = [...document.body.querySelectorAll('button')]
		expect(buttons.find((each) => each.textContent?.trim() === 'Mark folder done')?.className).toContain('button-vue--primary')
		expect(buttons.find((each) => each.textContent?.trim() === 'Close')?.className).not.toContain('button-vue--primary')
		wrapper.unmount()
	})

	// spec: STATS-001.91
	it('offers Close as the primary button and no Mark folder done while a photo is undecided', () => {
		const wrapper = mount(CullFinished, { props: { numbers: { ...NUMBERS, undecided: 2 }, markable: true }, attachTo: document.body })

		const buttons = [...document.body.querySelectorAll('button')]
		expect(buttons.map((each) => each.textContent?.trim())).not.toContain('Mark folder done')
		expect(buttons.find((each) => each.textContent?.trim() === 'Close')?.className).toContain('button-vue--primary')
		wrapper.unmount()
	})

	// spec: STATS-001.96
	it('shows rejected, unflagged and picked as one bar with what stays and the reject rate, and offers Review n rejects', async () => {
		const done = { ...NUMBERS, decided: 120, rejected: 40, unflagged: 78, picked: 2 }
		const wrapper = mount(CullFinished, { props: { numbers: done, rejects: 40 }, attachTo: document.body })

		const words = [...document.body.querySelectorAll('.flag-split__word')].map((each) => each.textContent?.trim())
		expect(words).toEqual(['40 rejected', '78 unflagged', '2 picked'])
		expect(document.body.querySelector('.flag-split__stay')?.textContent?.trim()).toBe(`80 of 120 photos stay · reject rate ${formatPercent(33)}`)
		expect(document.body.textContent).not.toContain('2 picked · 78 unflagged')
		const buttons = [...document.body.querySelectorAll('button')]
		const review = buttons.find((each) => each.textContent?.trim() === 'Review 40 rejects')
		expect(review?.className).toContain('button-vue--primary')
		expect(buttons.find((each) => each.textContent?.trim() === 'Close')?.className).not.toContain('button-vue--primary')
		review!.click()
		await wrapper.vm.$nextTick()

		expect(wrapper.emitted('reviewRejects')).toHaveLength(1)
		expect(wrapper.emitted('close')).toHaveLength(1)
		wrapper.unmount()
	})

	// spec: STATS-001.96, STATS-001.91
	it('offers no review without a rejected photo, and leaves Mark folder done the primary button', () => {
		const none = mount(CullFinished, { props: { numbers: NUMBERS, rejects: 0 }, attachTo: document.body })
		expect([...document.body.querySelectorAll('button')].map((each) => each.textContent?.trim()).filter((text) => text?.startsWith('Review'))).toEqual([])
		none.unmount()

		const markable = mount(CullFinished, { props: { numbers: NUMBERS, markable: true, rejects: 1 }, attachTo: document.body })
		const buttons = [...document.body.querySelectorAll('button')]
		expect(buttons.find((each) => each.textContent?.trim() === 'Review 1 reject')?.className).not.toContain('button-vue--primary')
		expect(buttons.find((each) => each.textContent?.trim() === 'Mark folder done')?.className).toContain('button-vue--primary')
		markable.unmount()
	})
	describe('RAW section', () => {
		const RAWS = { removable: [], photos: 2, files: 3, bytes: 3 * 1024 * 1024, kept: 1, rawOnly: 1, rejected: 2 }
		const buttons = () => [...document.body.querySelectorAll('button')]
		const primary = () => buttons().find((each) => each.className.includes('button-vue--primary'))
		const radios = () => [...document.body.querySelectorAll<HTMLInputElement>('input[type="radio"]')]
		const radio = (label: string) => radios().find((each) => each.closest('.checkbox-radio-switch')?.textContent?.trim() === label)

		// spec: FOLDERS-008.26
		it('counts the RAWs the run takes, what stays and the rejected photos still present', () => {
			const wrapper = mount(CullFinished, { props: { numbers: NUMBERS, markable: true, raws: RAWS, rejects: 2 }, attachTo: document.body })

			const text = document.body.textContent ?? ''
			expect(text).toContain('2 RAWs · 3 MB')
			expect(text).toContain('1 Keep RAW and 1 RAW only stay')
			expect(text).toContain('2 rejected photos still present')
			expect(buttons().map((each) => each.textContent?.trim())).toContain('Delete rejected…')
			wrapper.unmount()
		})

		// spec: FOLDERS-008.26
		it('offers three radios, none chosen, in the order Remove, Keep all, Decide later', () => {
			const wrapper = mount(CullFinished, { props: { numbers: NUMBERS, markable: true, raws: RAWS }, attachTo: document.body })

			expect(radios().map((each) => each.closest('.checkbox-radio-switch')?.textContent?.trim())).toEqual(['Remove RAWs', 'Keep all RAWs', 'Decide later'])
			expect(radios().every((each) => !each.checked)).toBe(true)
			wrapper.unmount()
		})

		// spec: FOLDERS-008.27
		it('holds the primary button until a choice is made and sends nothing without one', async () => {
			mountTooltip()
			const wrapper = mount(CullFinished, { props: { numbers: NUMBERS, markable: true, raws: RAWS }, attachTo: document.body })

			expect(primary()?.textContent?.trim()).toBe('Mark folder done')
			expect(primary()?.hasAttribute('aria-disabled')).toBe(true)
			primary()!.click()
			await wrapper.vm.$nextTick()

			expect(wrapper.emitted('markDone')).toBeUndefined()
			expect(wrapper.emitted('close')).toBeUndefined()
			wrapper.unmount()
		})

		// spec: FOLDERS-008.27
		it.each([
			['Remove RAWs', 'Mark done and remove RAWs', 'remove'],
			['Keep all RAWs', 'Mark done and keep RAWs', 'keep'],
			['Decide later', 'Mark folder done', 'later'],
		])('labels the primary button after the choice %s and sends it', async (choice, label, sent) => {
			const wrapper = mount(CullFinished, { props: { numbers: NUMBERS, markable: true, raws: RAWS }, attachTo: document.body })

			radio(choice)!.click()
			await wrapper.vm.$nextTick()

			expect(primary()?.textContent?.trim()).toBe(label)
			expect(primary()?.hasAttribute('aria-disabled')).toBe(false)
			primary()!.click()
			await wrapper.vm.$nextTick()
			expect(wrapper.emitted('markDone')).toEqual([[sent]])
			expect(wrapper.emitted('close')).toHaveLength(1)
			wrapper.unmount()
		})

		// spec: FOLDERS-008.31
		it('shows no section for a folder without a removable RAW, and marks without a choice', async () => {
			const wrapper = mount(CullFinished, { props: { numbers: NUMBERS, markable: true, raws: { ...RAWS, photos: 0, files: 0, bytes: 0 } }, attachTo: document.body })

			expect(radios()).toHaveLength(0)
			expect(document.body.textContent).not.toContain('RAWs ·')
			primary()!.click()
			await wrapper.vm.$nextTick()
			expect(wrapper.emitted('markDone')).toEqual([[null]])
			wrapper.unmount()
		})

		// spec: FOLDERS-008.31
		it('shows no section while Mark folder done is not offered', () => {
			const wrapper = mount(CullFinished, { props: { numbers: NUMBERS, raws: RAWS }, attachTo: document.body })

			expect(radios()).toHaveLength(0)
			wrapper.unmount()
		})

		// spec: FOLDERS-008.32
		it('shows one lock line and no choice with protected originals', async () => {
			const wrapper = mount(CullFinished, { props: { numbers: NUMBERS, markable: true, raws: RAWS, originalsProtected: true }, attachTo: document.body })

			expect(document.body.textContent).toContain('Originals are protected: RAWs stay.')
			expect(radios()).toHaveLength(0)
			expect(primary()?.hasAttribute('aria-disabled')).toBe(false)
			primary()!.click()
			await wrapper.vm.$nextTick()
			expect(wrapper.emitted('markDone')).toEqual([[null]])
			wrapper.unmount()
		})

		// spec: FOLDERS-008.33
		it('opens the review of the RAWs and keeps the card for the way back', async () => {
			const wrapper = mount(CullFinished, { props: { numbers: NUMBERS, markable: true, raws: RAWS }, attachTo: document.body })

			buttons().find((each) => each.textContent?.trim() === 'Review photos…')!.click()
			await wrapper.vm.$nextTick()

			expect(wrapper.emitted('reviewRaws')).toHaveLength(1)
			expect(wrapper.emitted('markDone')).toBeUndefined()
			wrapper.unmount()
		})
	})
})
