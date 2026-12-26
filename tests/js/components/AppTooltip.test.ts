// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import AppTooltip from '../../../src/components/AppTooltip.vue'
import { TIP_DELAY_MS, TIP_WARM_MS } from '../../../src/logic/tooltip.ts'
import { blockedTip, tip, TIP_ID } from '../../../src/shared/tooltip-flow.ts'
import { fakeScheduler } from '../fake-scheduler.ts'

/** A page with the tooltip, a control with a key, one without, a tile and a scrolling list. */
function mountPage() {
	const scheduler = fakeScheduler()
	const clicks: string[] = []
	const shown = ref(true)
	const tipsOff = ref(false)
	const Page = defineComponent({
		setup: () => () => h('div', { 'data-tips-off': tipsOff.value ? '' : undefined }, [
			h(AppTooltip, { schedule: scheduler.schedule, now: () => 0 }),
			h('div', { class: 'list' }, shown.value ? [h('button', { class: 'pick', ...tip('Pick', 'P'), onClick: () => clicks.push('pick') }, '✓')] : []),
			h('button', { class: 'more', ...tip('More') }, '…'),
			h('button', { class: 'reject', ...tip('Reject', 'X', true), onClick: () => clicks.push('reject') }, '✗'),
			h('button', { class: 'before', ...tip('Before', 'Y', true), onPointerdown: () => clicks.push('hold'), onPointerup: () => clicks.push('release') }, '◐'),
			h('div', { class: 'tile', 'data-tip-hover-only': '', onClick: () => clicks.push('tile') }, [h('span', { class: 'badge', ...tip('Series of 3') }, '⧉')]),
			h('span', { class: 'plain' }, 'text'),
			h('button', { class: 'paste', ...blockedTip('Paste settings', 'Copy settings first'), onClick: () => clicks.push('paste'), onKeydown: () => clicks.push('key') }, '⎘'),
			h('span', { class: 'checkbox-radio-switch' }, [h('input', { type: 'checkbox', class: 'switch', 'aria-describedby': 'hint', ...tip('Burst') }), h('span', { class: 'switch-text', onClick: () => clicks.push('switch') }, 'Burst')]),
			h('li', { class: 'entry', ...tip('Move') }, [h('button', { class: 'entry-button', 'aria-describedby': 'hint' }, 'Move')]),
			h('div', { role: 'dialog', class: 'panel' }, [h('button', { class: 'row', ...tip('Light') }, 'Light'), h('button', { class: 'open', ...tip('Choose the settings of Light') }, '›')]),
		]),
	})
	const wrapper = mount(Page, { attachTo: document.body })
	return { ...scheduler, clicks, shown, tipsOff, wrapper, control: (selector: string) => document.querySelector<HTMLElement>(selector)! }
}

const bubble = () => document.getElementById(TIP_ID)!
const isShown = () => bubble().style.display !== 'none'

let mouseX = 0

/** Dispatches a pointer event on the element, at a new place unless told, and lets Vue render. */
async function pointer(target: Element, type: string, init: PointerEventInit & { relatedTarget?: Element | null } = {}) {
	mouseX += 1
	target.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'mouse', isPrimary: true, clientX: mouseX, ...init }))
	await flushPromises()
}

/** Hovers the control until its tooltip shows. */
async function hover(page: ReturnType<typeof mountPage>, selector: string) {
	await pointer(page.control(selector), 'pointerover')
	page.fire()
	await flushPromises()
}

enableAutoUnmount(afterEach)

describe('blockedTip', () => {
	// spec: APP-002.14
	it('names the control and its reason, keeps it focusable and drops the key', () => {
		expect(blockedTip('Paste settings', 'Copy settings first', 'V')).toEqual({ 'aria-disabled': true, 'data-tip': 'Paste settings: Copy settings first', 'data-tip-reason': 'Copy settings first' })
	})

	// spec: APP-002.14
	it('is the plain tooltip without a reason', () => {
		expect(blockedTip('Paste settings', null, 'V')).toEqual({ 'data-tip': 'Paste settings', 'data-tip-key': 'V' })
	})
})

describe('AppTooltip on the browser\'s clock', () => {
	beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }))
	afterEach(() => {
		vi.useRealTimers()
		document.body.replaceChildren()
	})

	/** The tooltip as a page mounts it, without a clock of its own, beside two controls. */
	const mountBare = () => mount(() => [h(AppTooltip), h('button', { class: 'pick', ...tip('Pick') }), h('button', { class: 'more', ...tip('More') }), h('span', { class: 'plain' })], { attachTo: document.body })
	const control = (selector: string) => document.querySelector(selector)!

	// spec: APP-002.1, APP-002.3
	it('drops the pending tooltip on a press and shows it after the full delay', async () => {
		mountBare()

		await pointer(control('.pick'), 'pointerover')
		await pointer(control('.pick'), 'pointerdown')
		vi.advanceTimersByTime(TIP_DELAY_MS)
		await flushPromises()
		expect(isShown()).toBe(false)

		await pointer(control('.pick'), 'pointerover')
		vi.advanceTimersByTime(TIP_DELAY_MS - 1)
		await flushPromises()
		expect(isShown()).toBe(false)
		vi.advanceTimersByTime(1)
		await flushPromises()
		expect(isShown()).toBe(true)
	})

	// spec: APP-002.1
	it.each([
		['at once within the warm time', TIP_WARM_MS - 1, true],
		['after the delay once it is over', TIP_WARM_MS, false],
	])('shows the next tooltip %s', async (_when, pause, atOnce) => {
		mountBare()
		await pointer(control('.pick'), 'pointerover')
		vi.advanceTimersByTime(TIP_DELAY_MS)
		await pointer(control('.pick'), 'pointerout', { relatedTarget: control('.plain') })
		expect(isShown()).toBe(false)

		vi.advanceTimersByTime(pause)
		await pointer(control('.more'), 'pointerover')

		expect(isShown()).toBe(atOnce)
	})
})

describe('AppTooltip', () => {
	afterEach(() => document.body.replaceChildren())

	// spec: APP-002.1
	it('shows nothing on a control that came under the resting mouse, until the mouse moves', async () => {
		const page = mountPage()
		const place = { clientX: 5000, clientY: 20 }
		await pointer(page.control('.plain'), 'pointermove', place)

		await pointer(page.control('.pick'), 'pointerover', place)
		page.fire()
		await flushPromises()
		expect(isShown()).toBe(false)

		await pointer(page.control('.pick'), 'pointermove', { ...place, clientX: place.clientX + 1 })
		page.fire()
		await flushPromises()
		expect(isShown()).toBe(true)
		expect(bubble().textContent).toContain('Pick')
	})

	// spec: APP-002.1, APP-002.5
	it('leaves Escape to the page while a control only came under the resting mouse', async () => {
		const page = mountPage()
		const place = { clientX: 6000, clientY: 20 }
		await pointer(page.control('.plain'), 'pointermove', place)
		await pointer(page.control('.pick'), 'pointerover', place)
		page.fire()
		const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })

		page.control('.plain').dispatchEvent(escape)

		expect(escape.defaultPrevented).toBe(false)
	})

	// spec: APP-002.1, APP-002.7
	it('shows the label and key of the hovered control after the delay, described by the bubble', async () => {
		const page = mountPage()

		await pointer(page.control('.pick'), 'pointerover')
		expect(isShown()).toBe(false)
		page.fire()
		await flushPromises()

		expect(isShown()).toBe(true)
		expect(bubble().getAttribute('role')).toBe('tooltip')
		expect(bubble().querySelector('.app-tooltip__label')!.textContent).toBe('Pick')
		expect(bubble().querySelector('kbd')!.textContent).toBe('P')
		expect(page.control('.pick').getAttribute('aria-describedby')).toBe(TIP_ID)
		expect(bubble().contains(document.activeElement)).toBe(false)
	})

	// spec: APP-002.1, APP-002.7
	it('stays while the mouse moves onto the bubble and hides when it leaves for elsewhere', async () => {
		const page = mountPage()
		await hover(page, '.pick')

		await pointer(page.control('.pick'), 'pointerout', { relatedTarget: bubble() })
		expect(isShown()).toBe(true)
		await pointer(bubble(), 'pointerout', { relatedTarget: page.control('.plain') })

		expect(isShown()).toBe(false)
		expect(page.control('.pick').hasAttribute('aria-describedby')).toBe(false)
	})

	// spec: APP-002.1
	it('moves on at once to the next control', async () => {
		const page = mountPage()
		await hover(page, '.pick')

		await pointer(page.control('.pick'), 'pointerout', { relatedTarget: page.control('.more') })
		await pointer(page.control('.more'), 'pointerover')

		expect(bubble().querySelector('.app-tooltip__label')!.textContent).toBe('More')
		expect(bubble().querySelector('kbd')).toBeNull()
	})

	// spec: APP-002.2
	it.each([
		['?', false],
		['Enter', false],
		['Tab', true],
		['ArrowRight', true],
	])('after the key %s, a focus with its ring shows the tooltip: %s', async (key, shows) => {
		const page = mountPage()

		page.control('.pick').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
		page.control('.more').focus()
		await flushPromises()

		expect(isShown()).toBe(shows)
	})

	// spec: APP-002.2
	it('shows on keyboard focus and hides on blur', async () => {
		const page = mountPage()

		page.control('.more').focus()
		await flushPromises()
		expect(isShown()).toBe(true)
		page.control('.more').blur()
		await flushPromises()

		expect(isShown()).toBe(false)
	})

	// spec: APP-002.3, APP-002.12
	it('shows on a long-press, stays after the lift and swallows the one click that follows', async () => {
		const page = mountPage()

		await pointer(page.control('.pick'), 'pointerdown', { pointerType: 'touch' })
		page.fire()
		await flushPromises()
		expect(isShown()).toBe(true)
		await pointer(page.control('.pick'), 'pointerup', { pointerType: 'touch' })
		page.control('.pick').click()
		expect(isShown()).toBe(true)
		expect(page.clicks).toEqual([])
		page.fire()
		await flushPromises()
		page.control('.pick').click()

		expect(isShown()).toBe(false)
		expect(page.clicks).toEqual(['pick'])
	})

	// spec: APP-002.14
	it('says why a control cannot run and keeps a click, Enter and Space from it', async () => {
		const page = mountPage()
		const paste = page.control('.paste')

		paste.focus()
		await flushPromises()
		expect(document.activeElement).toBe(paste)
		const keys = ['Enter', ' '].map((key) => paste.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })))
		paste.click()

		expect(isShown()).toBe(true)
		expect(bubble().querySelector('.app-tooltip__label')!.textContent).toBe('Paste settings: Copy settings first')
		expect(keys).toEqual([false, false])
		expect(page.clicks).toEqual([])
		paste.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true }))
		expect(page.clicks).toEqual(['key'])
	})

	// spec: APP-002.12, APP-002.14
	it('says why a control cannot run on a long-press', async () => {
		const page = mountPage()

		await pointer(page.control('.paste'), 'pointerdown', { pointerType: 'touch' })
		page.fire()
		await pointer(page.control('.paste'), 'pointerup', { pointerType: 'touch' })
		page.control('.paste').click()
		page.control('.paste').click()

		expect(isShown()).toBe(true)
		expect(page.clicks).toEqual([])
	})

	// spec: APP-002.15
	it('shows the tooltip of a switch from its visible label and keeps the switch\'s own description', async () => {
		const page = mountPage()

		await hover(page, '.switch-text')
		expect(bubble().querySelector('.app-tooltip__label')!.textContent).toBe('Burst')
		expect(page.control('.switch').getAttribute('aria-describedby')).toBe(`hint ${TIP_ID}`)
		await pointer(page.control('.switch-text'), 'pointerout', { relatedTarget: page.control('.plain') })

		expect(isShown()).toBe(false)
		expect(page.control('.switch').getAttribute('aria-describedby')).toBe('hint')
	})

	// spec: APP-002.7, APP-002.15
	it('describes the button inside a menu entry, not the entry around it', async () => {
		const page = mountPage()

		await hover(page, '.entry-button')

		expect(page.control('.entry-button').getAttribute('aria-describedby')).toBe(`hint ${TIP_ID}`)
		expect(page.control('.entry').hasAttribute('aria-describedby')).toBe(false)
	})

	// spec: APP-002.3
	it('cancels the long-press when a second finger lands or the browser takes the pointer', async () => {
		const page = mountPage()

		await pointer(page.control('.pick'), 'pointerdown', { pointerType: 'touch' })
		await pointer(page.control('.pick'), 'pointerdown', { pointerType: 'touch', isPrimary: false })
		page.fire()
		await pointer(page.control('.pick'), 'pointerdown', { pointerType: 'touch' })
		await pointer(page.control('.pick'), 'pointercancel', { pointerType: 'touch' })
		page.fire()
		await flushPromises()

		expect(isShown()).toBe(false)
	})

	// spec: APP-002.3
	it('cancels the long-press when the finger moves away and keeps the browser menu off a control', async () => {
		const page = mountPage()
		const menu = (selector: string) => page.control(selector).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))

		await pointer(page.control('.pick'), 'pointerdown', { pointerType: 'touch', clientX: 10, clientY: 10 })
		await pointer(page.control('.pick'), 'pointermove', { pointerType: 'touch', clientX: 30, clientY: 10 })
		page.fire()
		await flushPromises()

		expect(isShown()).toBe(false)
		expect(menu('.pick')).toBe(false)
		expect(menu('.badge')).toBe(true)
	})

	// spec: APP-002.8
	it('leaves a tile its long-press and shows a badge on mouse hover only', async () => {
		const page = mountPage()

		await pointer(page.control('.badge'), 'pointerdown', { pointerType: 'touch' })
		expect(page.timers).toEqual([])
		page.control('.badge').click()
		expect(page.clicks).toEqual(['tile'])
		await hover(page, '.badge')

		expect(bubble().querySelector('.app-tooltip__label')!.textContent).toBe('Series of 3')
	})

	// spec: APP-002.10
	it('lets a slow press on a decision control act and shows its tooltip on mouse hover only', async () => {
		const page = mountPage()

		await pointer(page.control('.reject'), 'pointerdown', { pointerType: 'touch' })
		expect(page.timers).toEqual([])
		await pointer(page.control('.reject'), 'pointerup', { pointerType: 'touch' })
		page.control('.reject').click()
		await hover(page, '.reject')

		expect(page.clicks).toEqual(['reject'])
		expect(bubble().querySelector('kbd')!.textContent).toBe('X')
	})

	// spec: APP-002.13
	it('leaves a hold control its gesture on touch and shows its tooltip on hover and keyboard focus', async () => {
		const page = mountPage()

		await pointer(page.control('.before'), 'pointerdown', { pointerType: 'touch' })
		expect(page.timers).toEqual([])
		expect(isShown()).toBe(false)
		await pointer(page.control('.before'), 'pointerup', { pointerType: 'touch' })
		expect(page.clicks).toEqual(['hold', 'release'])
		await hover(page, '.before')
		expect(bubble().querySelector('.app-tooltip__label')!.textContent).toBe('Before')
		await pointer(page.control('.before'), 'pointerout')
		expect(isShown()).toBe(false)
		page.control('.before').focus()
		await flushPromises()

		expect(isShown()).toBe(true)
	})

	// spec: APP-002.4
	it('hides on a click elsewhere', async () => {
		const page = mountPage()
		await hover(page, '.pick')

		await pointer(page.control('.plain'), 'pointerdown')

		expect(isShown()).toBe(false)
	})

	// spec: APP-002.4
	it('hides when the control\'s container scrolls, not when another one does', async () => {
		const page = mountPage()
		await hover(page, '.pick')

		page.control('.tile').dispatchEvent(new Event('scroll'))
		await flushPromises()
		expect(isShown()).toBe(true)
		page.control('.list').dispatchEvent(new Event('scroll'))
		await flushPromises()

		expect(isShown()).toBe(false)
	})

	// spec: APP-002.4
	it('hides when the control leaves the page', async () => {
		const page = mountPage()
		await hover(page, '.pick')

		page.shown.value = false
		await flushPromises()

		expect(isShown()).toBe(false)
	})

	// spec: APP-002.4
	it('hides when the controls fade out and shows none while they are faded', async () => {
		const page = mountPage()
		await hover(page, '.pick')

		page.tipsOff.value = true
		await flushPromises()
		expect(isShown()).toBe(false)
		await hover(page, '.more')

		expect(isShown()).toBe(false)
	})

	// spec: APP-002.4
	it('keeps showing the tooltips of a dialog that opened over the faded controls', async () => {
		const page = mountPage()
		page.control('.row').focus()
		await flushPromises()

		page.tipsOff.value = true
		await flushPromises()
		expect(isShown()).toBe(true)
		expect(bubble().textContent).toBe('Light')
		page.control('.open').focus()
		await flushPromises()

		expect(isShown()).toBe(true)
		expect(bubble().textContent).toBe('Choose the settings of Light')
	})

	// spec: APP-002.4
	it('hides the tooltip of a faded control inside a dialog that faded itself', async () => {
		const page = mountPage()
		page.control('.row').focus()
		await flushPromises()

		page.control('.panel').setAttribute('data-tips-off', '')
		await flushPromises()

		expect(isShown()).toBe(false)
	})

	// spec: APP-002.4
	it('keeps the tooltip through the scroll that brings the focused control into view, and moves with it', async () => {
		const page = mountPage()
		const row = page.control('.row')
		const at = vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 700, 40, 20))
		row.focus()
		await flushPromises()
		const before = bubble().style.top

		at.mockReturnValue(new DOMRect(100, 300, 40, 20))
		page.control('.panel').dispatchEvent(new Event('scroll'))
		await flushPromises()

		expect(isShown()).toBe(true)
		expect(Number.parseFloat(before) - Number.parseFloat(bubble().style.top)).toBeGreaterThan(300)
	})

	// spec: APP-002.4
	it.each([
		['the wheel', () => new WheelEvent('wheel', { bubbles: true, deltaY: 40 })],
		['a key', () => new KeyboardEvent('keydown', { bubbles: true, key: 'PageDown' })],
	])('hides the tooltip of the focused control when the user scrolls with %s', async (_input, input) => {
		const page = mountPage()
		page.control('.row').focus()
		await flushPromises()
		page.control('.panel').dispatchEvent(new Event('scroll'))

		page.control('.row').dispatchEvent(input())
		await flushPromises()
		expect(isShown()).toBe(true)
		page.control('.panel').dispatchEvent(new Event('scroll'))
		await flushPromises()

		expect(isShown()).toBe(false)
	})

	// spec: APP-002.4
	it('hides the tooltip of a hovered control on a scroll while another control has the focus', async () => {
		const page = mountPage()
		page.control('.row').focus()
		await flushPromises()
		await hover(page, '.open')
		expect(bubble().textContent).toBe('Choose the settings of Light')

		page.control('.panel').dispatchEvent(new Event('scroll'))
		await flushPromises()

		expect(isShown()).toBe(false)
	})

	// spec: APP-002.5
	it('takes the first Escape to hide itself and lets the next one through', async () => {
		const page = mountPage()
		const escapes = vi.fn()
		document.addEventListener('keydown', escapes)
		await hover(page, '.pick')

		document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
		await flushPromises()
		expect(isShown()).toBe(false)
		expect(escapes).not.toHaveBeenCalled()
		document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))

		expect(escapes).toHaveBeenCalledOnce()
		document.removeEventListener('keydown', escapes)
	})

	// spec: APP-002.6
	it('places the bubble below a control near the top, its arrow at the control', async () => {
		const page = mountPage()
		vi.spyOn(page.control('.pick'), 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ x: 480, y: 100, width: 40, height: 40 }))

		await hover(page, '.pick')

		expect(bubble().dataset.side).toBe('bottom')
		expect(bubble().style.top).toBe('150px')
	})

	it('removes its listeners when unmounted', async () => {
		const page = mountPage()
		page.wrapper.unmount()
		const button = document.createElement('button')
		button.dataset.tip = 'More'
		document.body.append(button)

		await pointer(button, 'pointerover')

		expect(page.timers).toEqual([])
	})
})
