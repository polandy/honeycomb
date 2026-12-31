// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ContextSegment } from '../../../src/logic/context-line.ts'

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import LoupeContextLine from '../../../src/components/LoupeContextLine.vue'
import { folderSegments } from '../../../src/logic/context-line.ts'

enableAutoUnmount(afterEach)
afterEach(() => {
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
})

const LONG = '2026-07-18_Dolomiten-Hochtour-Tag-3-Rifugio-Lavaredo'
const PATH = folderSegments(`/Photos/2026/${LONG}`)

/** The breadcrumb at a phone's width when `phone`, else wide, with its sheet open when `sheetOpen`. */
function mountLine(segments: readonly ContextSegment[], state: 'open' | 'done' | null, phone = false, sheetOpen = false) {
	vi.stubGlobal('matchMedia', () => ({ matches: phone, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
	return mount(LoupeContextLine, { props: { segments, state, sheetOpen } })
}
const shown = (wrapper: ReturnType<typeof mountLine>) => wrapper.findAll('.loupe-context__segment').map((segment) => segment.text())

describe('LoupeContextLine', () => {
	// spec: LOUPE-001.41
	it('shows every segment and the folder state on a wide screen, the last cut in the middle, and no "…"', () => {
		const wrapper = mountLine(PATH, 'open')

		expect(shown(wrapper)).toEqual(['Photos', '2026', LONG])
		expect(wrapper.find('.loupe-context__segment--last .loupe-context__tail').text()).toBe('fugio-Lavaredo')
		expect(wrapper.findAll('.loupe-context__separator')).toHaveLength(2)
		expect(wrapper.find('.loupe-context__state').text()).toBe('Open')
		expect(wrapper.find('.loupe-context__more').exists()).toBe(false)
		expect(wrapper.find('.loupe-context__sheet').exists()).toBe(false)
	})

	// spec: LOUPE-001.41
	it('reads Done for a done folder and shows no state where the source has none', () => {
		expect(mountLine(PATH, 'done').find('.loupe-context__state').text()).toBe('✓ Done')
		expect(mountLine(PATH, null).find('.loupe-context__state').exists()).toBe(false)
	})

	// spec: LOUPE-001.41
	it('renders nothing on a phone until the name opens the sheet, then lists every level and the state', async () => {
		expect(mountLine(PATH, 'done', true).html()).not.toContain('loupe-context')

		const wrapper = mountLine(PATH, 'done', true, true)
		expect(shown(wrapper)).toEqual([])
		expect(wrapper.findAll('.loupe-context__level').map((level) => level.text())).toEqual(['Photos', '2026', LONG])
		expect(wrapper.find('.loupe-context__sheet-state').text()).toBe('Folder ✓ Done')
		await wrapper.findAll('.loupe-context__level')[1]!.trigger('click')
		expect(wrapper.emitted('open')).toEqual([[{ kind: 'folder', path: '/Photos/2026' }]])
		expect(wrapper.emitted('update:sheetOpen')).toEqual([[false]])
	})

	// spec: LOUPE-001.41
	it('lists a level without a place as text in the sheet, and its sheet names no state without one', () => {
		const wrapper = mountLine([{ label: 'Immich', to: { kind: 'library' } }, { label: 'Albums', to: null }], null, true, true)

		expect(wrapper.findAll('.loupe-context__level').map((level) => level.element.tagName)).toEqual(['BUTTON', 'SPAN'])
		expect(wrapper.find('.loupe-context__sheet-state').exists()).toBe(false)
	})

	// spec: LOUPE-001.41
	it('leads a tapped segment to its level, and a segment without a level is no button', async () => {
		const wrapper = mountLine([{ label: 'Immich', to: { kind: 'library' } }, { label: 'Albums', to: null }, { label: 'Tegernsee', to: { kind: 'grid' } }], null)

		const segments = wrapper.findAll('.loupe-context__segment')
		expect(segments.map((segment) => segment.element.tagName)).toEqual(['BUTTON', 'SPAN', 'BUTTON'])
		await segments[0]!.trigger('click')
		await segments[1]!.trigger('click')
		await segments[2]!.trigger('click')
		expect(wrapper.emitted('open')).toEqual([[{ kind: 'library' }], [{ kind: 'grid' }]])
	})

	// spec: LOUPE-001.41
	it('asks to close the sheet when the photo\'s path changes', async () => {
		const wrapper = mountLine(PATH, null, true, true)

		await wrapper.setProps({ segments: folderSegments('/Photos/2025/Lake') })
		expect(wrapper.emitted('update:sheetOpen')).toEqual([[false]])
	})

	// spec: LOUPE-001.41
	it('keeps the sheet open and the "…" in place when the same path comes again as a new list, so the next tap closes it', async () => {
		const box = stubWidths(250)
		const wrapper = mountWide(box)
		await flushPromises()
		await wrapper.find('.loupe-context__more').trigger('click')
		await wrapper.setProps({ sheetOpen: true })

		await wrapper.setProps({ segments: folderSegments(`/Photos/2026/${LONG}`) })
		await flushPromises()
		expect(wrapper.emitted('update:sheetOpen')).toEqual([[true]])
		const more = wrapper.find('.loupe-context__more')
		expect(more.attributes('aria-expanded')).toBe('true')
		expect(shown(wrapper)).toEqual([LONG])
		await more.trigger('click')
		expect(wrapper.emitted('update:sheetOpen')).toEqual([[true], [false]])
	})

	// spec: LOUPE-001.41
	it('lets the earliest levels leave whole until the rest fits, a "…" opening the sheet in their place', async () => {
		const box = stubWidths(250)
		const wrapper = mountWide(box)
		await flushPromises()

		expect(shown(wrapper)).toEqual([LONG])
		const more = wrapper.find('.loupe-context__more')
		expect(more.attributes('aria-label')).toBe('Show the whole path')
		expect(more.attributes('aria-expanded')).toBe('false')
		expect(wrapper.find('.loupe-context__state').text()).toBe('Open')
		await more.trigger('click')
		expect(wrapper.emitted('update:sheetOpen')).toEqual([[true]])
		await wrapper.setProps({ sheetOpen: true })
		expect(wrapper.findAll('.loupe-context__level').map((level) => level.text())).toEqual(['Photos', '2026', LONG])
	})

	// spec: LOUPE-001.41
	it('fits again when the name beside it grows or a chip joins it, though the row keeps its width, and not for its own sheet', async () => {
		const box = stubWidths(1000)
		const wrapper = mountWide(box)
		const name = document.createElement('h2')
		name.textContent = 'IMG_1'
		wrapper.get('nav').element.before(name)
		await flushPromises()
		expect(shown(wrapper)).toEqual(['Photos', '2026', LONG])

		box.width = 250
		name.firstChild!.textContent = 'IMG_2 in the mountains'
		await flushPromises()
		expect(shown(wrapper)).toEqual([LONG])

		box.width = 1000
		name.firstChild!.textContent = 'IMG_1'
		await flushPromises()
		expect(shown(wrapper)).toEqual(['Photos', '2026', LONG])

		box.width = 250
		const chip = document.createElement('span')
		chip.textContent = 'Edited'
		name.after(chip)
		await flushPromises()
		expect(shown(wrapper)).toEqual([LONG])

		const more = wrapper.find('.loupe-context__more').element
		await wrapper.setProps({ sheetOpen: true })
		await flushPromises()
		expect(wrapper.find('.loupe-context__more').element).toBe(more)
	})

	// spec: LOUPE-001.41
	it('does not fit again for what the row itself changes when it is crowded, which would never settle', async () => {
		const box = stubWidths(1000)
		const wrapper = mountWide(box)
		const name = document.createElement('h2')
		name.textContent = 'IMG_1'
		const dot = document.createElement('span')
		dot.setAttribute('aria-hidden', 'true')
		dot.textContent = '·'
		wrapper.get('nav').element.before(name, dot)
		await flushPromises()
		const fits = wrapper.emitted('crowded')!.length

		dot.remove()
		const button = document.createElement('button')
		button.textContent = 'IMG_1'
		name.replaceChildren(button)
		await flushPromises()
		expect(wrapper.emitted('crowded')).toHaveLength(fits)
	})

	// spec: LOUPE-001.41
	it('brings the levels back when the row grows, and keeps only the "…" when not even the last level fits', async () => {
		const box = stubWidths(250)
		const wrapper = mountWide(box)
		await flushPromises()
		expect(shown(wrapper)).toEqual([LONG])

		box.width = 1000
		box.report(1000)
		await flushPromises()
		expect(shown(wrapper)).toEqual(['Photos', '2026', LONG])
		expect(wrapper.find('.loupe-context__more').exists()).toBe(false)

		box.width = 150
		box.report(150)
		await flushPromises()
		expect(shown(wrapper)).toEqual([])
		expect(wrapper.find('.loupe-context__more').exists()).toBe(true)
		expect(wrapper.find('.loupe-context__state').exists()).toBe(false)
		expect(wrapper.emitted('crowded')!.at(-1)).toEqual([false])
	})

	// spec: LOUPE-001.41
	it('says it is crowded and shows nothing when not even the "…" fits, and recovers when the row grows', async () => {
		const box = stubWidths(50)
		const wrapper = mountWide(box)
		await flushPromises()

		expect(wrapper.find('nav.loupe-context').element.children).toHaveLength(0)
		expect(wrapper.find('nav.loupe-context').classes()).toContain('loupe-context--crowded')
		expect(wrapper.emitted('crowded')!.at(-1)).toEqual([true])
		box.width = 1000
		box.report(1000)
		await flushPromises()
		expect(shown(wrapper)).toEqual(['Photos', '2026', LONG])
		expect(wrapper.find('nav.loupe-context').classes()).not.toContain('loupe-context--crowded')
		expect(wrapper.emitted('crowded')!.at(-1)).toEqual([false])
	})

	// spec: LOUPE-001.41
	it('lets levels leave while the last one is narrower than its own end, though the line itself does not overflow', async () => {
		const box = stubWidths(1000)
		vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function(this: HTMLElement) {
			return this.classList.contains('loupe-context__segment--last') ? 98 : 0
		})
		const wrapper = mountWide(box)
		await flushPromises()

		expect(shown(wrapper)).toEqual([])
		expect(wrapper.find('.loupe-context__more').exists()).toBe(true)
		expect(wrapper.find('.loupe-context__state').exists()).toBe(false)
		expect(wrapper.emitted('crowded')!.at(-1)).toEqual([false])
	})

	// spec: LOUPE-001.41
	it('stays crowded where the "…" fits only without the "·" that joins the row with it', async () => {
		const box = stubWidths(50)
		const wrapper = mountWide(box)
		await wrapper.setProps({ onCrowded: (crowded: boolean) => void (box.width = crowded ? 100 : 90) })
		box.report(60)
		await flushPromises()
		expect(wrapper.emitted('crowded')!.at(-1)).toEqual([true])

		box.report(100)
		await flushPromises()

		expect(wrapper.emitted('crowded')!.at(-1)).toEqual([true])
		expect(wrapper.find('nav.loupe-context').classes()).toContain('loupe-context--crowded')
	})

	// spec: LOUPE-001.41
	it('fits the path when a phone that opened the loupe turns to landscape', async () => {
		const box = stubWidths(250)
		const media = Object.assign(new EventTarget(), { matches: true })
		const wrapper = mountWide(box, media)
		await flushPromises()
		expect(wrapper.find('nav').exists()).toBe(false)

		media.matches = false
		media.dispatchEvent(Object.assign(new Event('change'), { matches: false }))
		await flushPromises()

		expect(shown(wrapper)).toEqual([LONG])
		expect(wrapper.find('nav').attributes('data-fitted')).toBe('true')
	})
})

/** The row's width as the size observer reports it; each shown level and the "…" take 100 px. */
function stubWidths(width: number) {
	const box = { width, report: (_width: number) => {} }
	vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function(this: HTMLElement) {
		return this.classList.contains('loupe-context') ? box.width : 0
	})
	vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function(this: HTMLElement) {
		return this.classList.contains('loupe-context') ? this.querySelectorAll('.loupe-context__segment, .loupe-context__more').length * 100 : 0
	})
	return box
}

/** The breadcrumb on a wide screen, or as `media` says, whose size observer reports through `box`. */
function mountWide(box: ReturnType<typeof stubWidths>, media: object = { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) {
	vi.stubGlobal('matchMedia', () => media)
	const observeSize = (_element: Element, onSize: (width: number, height: number) => void) => {
		box.report = (width) => onSize(width, 44)
		onSize(box.width, 44)
		return () => {}
	}
	return mount(LoupeContextLine, { props: { segments: PATH, state: 'open', observeSize } })
}
