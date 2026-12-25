// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h } from 'vue'
import AppTooltip from '../../../src/components/AppTooltip.vue'
import FileKindChip from '../../../src/components/FileKindChip.vue'
import { fileKind } from '../../../src/logic/pair-badge.ts'
import { TIP_ID } from '../../../src/shared/tooltip-flow.ts'
import { fakeScheduler } from '../fake-scheduler.ts'
import { listingEntry, pictureOf } from '../logic/listing-entries.ts'

const kindOf = (paths: string[], keepRaw = false) => fileKind(pictureOf(...paths.map((path, index) => listingEntry(index + 1, path))), keepRaw)
const PAIR = ['/A/IMG_1.CR3', '/A/IMG_1.JPG']

/** Two tiles with a chip each, which a click on the tile "opens", and text outside. */
function mountPage() {
	const scheduler = fakeScheduler()
	const opened: string[] = []
	const tile = (name: string, paths: string[], keepRaw: boolean) => h('div', {
		class: `tile tile-${name}`,
		tabindex: 0,
		role: 'gridcell',
		'data-tip-hover-only': '',
		onClick: () => opened.push(name),
	}, [h(FileKindChip, { kind: kindOf(paths, keepRaw) })])
	const Page = defineComponent({
		setup: () => () => h('div', [
			h(AppTooltip, { schedule: scheduler.schedule, now: () => 0 }),
			tile('pair', PAIR, false),
			tile('keep', PAIR, true),
			tile('jpg', ['/A/IMG_2.JPG'], false),
			h('span', { class: 'plain' }, 'text'),
		]),
	})
	mount(Page, { attachTo: document.body })
	return { ...scheduler, opened, element: (selector: string) => document.querySelector<HTMLElement>(selector)! }
}

const bubble = () => document.getElementById(TIP_ID)!
const isShown = () => bubble().style.display !== 'none'
const bold = () => [...bubble().querySelectorAll('.app-tooltip__legend .app-tooltip__current')].map((row) => row.textContent)

async function pointer(target: Element, type: string, pointerType = 'mouse', init: PointerEventInit = {}) {
	target.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType, isPrimary: true, ...init }))
	await flushPromises()
}

/** A finger tap: down, up, then the click the browser sends. */
async function tap(target: HTMLElement) {
	await pointer(target, 'pointerdown', 'touch')
	await pointer(target, 'pointerup', 'touch')
	target.click()
	await flushPromises()
}

enableAutoUnmount(afterEach)

describe('the file marker bubble', () => {
	afterEach(() => document.body.replaceChildren())

	// spec: GRID-001.37, GRID-001.38, APP-002.11
	it('shows the title, the sentence and the legend with the current state in bold after the hover delay', async () => {
		const page = mountPage()
		const chip = page.element('.tile-keep .file-kind-chip')

		await pointer(chip, 'pointerover')
		expect(isShown()).toBe(false)
		page.fire()
		await flushPromises()

		expect(isShown()).toBe(true)
		expect(bubble().querySelector('.app-tooltip__label')!.textContent).toBe('Keep RAW')
		expect(bubble().querySelector('.app-tooltip__sentence')!.textContent).toBe('Remove RAWs skips this RAW.')
		expect(bubble().querySelectorAll('.app-tooltip__legend li')).toHaveLength(5)
		expect(bold()).toEqual([expect.stringContaining('Keep RAW')])
		expect(bubble().querySelector('.app-tooltip__got')).toBeNull()
	})

	// spec: GRID-001.38
	it('moves on at once from one marker to the next and swaps the bold legend row', async () => {
		const page = mountPage()
		await pointer(page.element('.tile-pair .file-kind-chip'), 'pointerover')
		page.fire()
		await flushPromises()

		await pointer(page.element('.tile-jpg .file-kind-chip'), 'pointerover', 'mouse', { clientX: 80 })

		expect(bubble().querySelector('.app-tooltip__label')!.textContent).toBe('JPEG only')
		expect(bold()).toEqual([expect.stringContaining('JPEG only')])
	})

	// spec: GRID-001.38
	it('shows on the keyboard focus of the tile with its ring and hides on blur', async () => {
		const page = mountPage()
		const tile = page.element('.tile-jpg')

		tile.focus()
		await flushPromises()
		expect(isShown()).toBe(true)
		expect(bubble().querySelector('.app-tooltip__label')!.textContent).toBe('JPEG only')
		expect(page.element('.tile-jpg .file-kind-chip').getAttribute('aria-describedby')).toBe(TIP_ID)
		tile.blur()
		await flushPromises()

		expect(isShown()).toBe(false)
	})

	// spec: GRID-001.39
	it('opens the bubble on a tap of the marker and neither opens nor selects the photo', async () => {
		const page = mountPage()

		await tap(page.element('.tile-pair .file-kind-chip'))

		expect(isShown()).toBe(true)
		expect(bubble().querySelector('.app-tooltip__label')!.textContent).toBe('JPEG + RAW pair')
		expect(bubble().querySelector('.app-tooltip__got')).not.toBeNull()
		expect(page.opened).toEqual([])
		expect(page.timers).toEqual([])
	})

	// spec: GRID-001.39
	it('closes on a second tap of the marker, without opening the photo', async () => {
		const page = mountPage()
		await tap(page.element('.tile-pair .file-kind-chip'))

		await tap(page.element('.tile-pair .file-kind-chip'))

		expect(isShown()).toBe(false)
		expect(page.opened).toEqual([])
	})

	// spec: GRID-001.39
	it('closes on a tap elsewhere and that tap does not open the photo under it', async () => {
		const page = mountPage()
		await tap(page.element('.tile-pair .file-kind-chip'))

		await tap(page.element('.tile-jpg'))
		expect(isShown()).toBe(false)
		expect(page.opened).toEqual([])
		await tap(page.element('.tile-jpg'))

		expect(page.opened).toEqual(['jpg'])
	})

	// spec: GRID-001.39
	it('closes the first bubble when another marker is tapped', async () => {
		const page = mountPage()
		await tap(page.element('.tile-pair .file-kind-chip'))

		await tap(page.element('.tile-keep .file-kind-chip'))

		expect(isShown()).toBe(true)
		expect(bubble().querySelector('.app-tooltip__label')!.textContent).toBe('Keep RAW')
		expect(page.element('.tile-pair .file-kind-chip').hasAttribute('aria-describedby')).toBe(false)
		expect(page.opened).toEqual([])
	})

	// spec: GRID-001.39
	it('closes on Escape, on scroll and on the Got it button', async () => {
		const page = mountPage()
		await tap(page.element('.tile-pair .file-kind-chip'))
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
		await flushPromises()
		expect(isShown()).toBe(false)

		await tap(page.element('.tile-pair .file-kind-chip'))
		document.dispatchEvent(new Event('scroll'))
		await flushPromises()
		expect(isShown()).toBe(false)

		await tap(page.element('.tile-pair .file-kind-chip'))
		await tap(bubble().querySelector<HTMLElement>('.app-tooltip__got')!)
		expect(isShown()).toBe(false)
		expect(page.opened).toEqual([])
	})

	// spec: GRID-001.39
	it('keeps a mouse click on the marker from opening the photo and closes the bubble', async () => {
		const page = mountPage()
		const chip = page.element('.tile-pair .file-kind-chip')
		await pointer(chip, 'pointerover')
		page.fire()
		await flushPromises()

		await pointer(chip, 'pointerdown')
		chip.click()
		await flushPromises()

		expect(isShown()).toBe(false)
		expect(page.opened).toEqual([])
	})
})
