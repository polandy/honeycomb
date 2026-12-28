// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'
import type { SidecarFailure } from '../../../src/logic/sidecar-sync.ts'
import type { ToastAction } from '../../../src/shared/toast.ts'
import type { Faults } from './fake-webgl.ts'

import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import LoupeFilmstrip from '../../../src/components/LoupeFilmstrip.vue'
import EditScreen from '../../../src/edit/EditScreen.vue'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { logger } from '../../../src/shared/logger.ts'
import { pointer } from '../components/loupe-pointer.ts'
import { useCanvas2d } from '../fake-canvas-2d.ts'
import { fakeScheduler } from '../fake-scheduler.ts'
import { deferred, exposed, failureOf, fakeEditContext, photo, sourceNamed, writeOf } from './edit-fakes.ts'
import { fakeStageSize, mountWithEdit, runFrames, useWebGl, withFrames } from './mount-edit.ts'

withFrames()
beforeEach(() => {
	vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
	vi.spyOn(logger, 'error').mockImplementation(() => undefined)
})

interface Setup {
	fake?: Parameters<typeof fakeEditContext>[0]
	pictures?: Picture<ListingEntry>[]
	index?: number
	wide?: boolean
	webgl?: Faults | null
}

/** The edit screen over fakes, with its toasts recorded; `ready` is how it is once the photo shows. */
function mountScreen({ fake = {}, pictures = [photo(1), photo(2), photo(3)], index = 0, wide = true, webgl = {} }: Setup = {}) {
	const gl = useWebGl(webgl)
	vi.stubGlobal('matchMedia', () => ({ matches: wide, addEventListener: () => undefined, removeEventListener: () => undefined }))
	const { context, calls } = fakeEditContext(fake)
	const toasts: { kind: 'say' | 'error', text: string, action: ToastAction | null }[] = []
	const record = (kind: 'say' | 'error') => (text: string, action: ToastAction | null = null) => {
		const toast = { kind, text, action }
		toasts.push(toast)
		return () => void toasts.splice(toasts.indexOf(toast), toasts.includes(toast) ? 1 : 0)
	}
	const scheduler = fakeScheduler()
	const mounted = mountWithEdit(EditScreen, {
		context,
		pictures,
		index,
		decisionOf: () => UNDECIDED,
		seriesOf: new Map(),
		imageUrl: (fileId: number, size: number) => `/${fileId}/${size}`,
		say: record('say'),
		sayError: record('error'),
		schedule: scheduler.schedule,
		observeSize: fakeStageSize().observeSize,
	}, { context })
	const { wrapper } = mounted
	const root = wrapper.get<HTMLElement>('.edit-screen')
	const button = (name: string) => wrapper.findAll<HTMLElement>('button, [role=button]').find((each) => each.attributes('aria-label') === name || each.text() === name)!
	const exposure = () => wrapper.findAll<HTMLInputElement>('input[type=range]')[0]!
	const settle = async () => {
		await flushPromises()
		runFrames()
		await flushPromises()
	}
	/** Moves Exposure to +1.00, which is 20 steps above the slider's middle. */
	const change = async () => {
		await exposure().setValue('120')
		await exposure().trigger('change')
	}
	const press = async (key: string, fields: KeyboardEventInit = {}, target: Element = document.body) => {
		const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...fields })
		target.dispatchEvent(event)
		await flushPromises()
		return event
	}
	return { ...mounted, gl, context, calls, toasts, scheduler, pictures, root, button, exposure, settle, change, press }
}

describe('opening Edit', () => {
	// spec: EDIT-004.1
	it('shows the photo with its saved edit on the sliders and takes the focus to the first group', async () => {
		const { root, exposure, settle, context } = mountScreen({ fake: { stored: new Map([[1, exposed(0.5)]]) } })
		await settle()

		expect(root.attributes()).toMatchObject({ role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Edit IMG_1', 'data-settled': 'true' })
		expect(exposure().attributes('aria-valuetext')).toBe('+0.50')
		expect(document.activeElement?.textContent).toContain('Light')
		expect(context.open.value).not.toBeNull()
	})

	it('shows a preview, blocks the sliders and draws a progress line once the photo takes longer than an instant', async () => {
		const loading = deferred<ReturnType<typeof sourceNamed>>()
		const { wrapper, root, exposure, scheduler, settle } = mountScreen({ fake: { load: () => loading.promise } })
		await flushPromises()

		expect(wrapper.get('.edit-preview').attributes('src')).toContain('/1/')
		expect(root.attributes('data-settled')).toBe('false')
		expect(exposure().attributes('aria-disabled')).toBe('true')
		expect(wrapper.find('[role=progressbar]').exists()).toBe(false)
		scheduler.fire()
		await nextTick()
		expect(wrapper.find('[role=progressbar]').exists()).toBe(true)

		loading.resolve(sourceNamed('late'))
		await settle()
		expect(wrapper.find('[role=progressbar]').exists()).toBe(false)
		expect(exposure().attributes('aria-disabled')).toBeUndefined()
		expect(wrapper.find('.edit-preview').exists()).toBe(false)
	})

	// spec: EDIT-004.3
	it.each([[true, 1, 0], [false, 0, 1]])('shows the side panel with the rail and the filmstrip on a wide screen (%s), else the sheet', async (wide, panels, sheets) => {
		const { wrapper, settle } = mountScreen({ wide })
		await settle()

		expect(wrapper.findAll('.edit-panel--panel')).toHaveLength(panels)
		expect(wrapper.findAll('.edit-rail')).toHaveLength(panels)
		expect(wrapper.findAll('.loupe-filmstrip')).toHaveLength(panels)
		expect(wrapper.findAll('.edit-panel--sheet')).toHaveLength(sheets)
		expect(wrapper.findAll('[data-actions="More"]')).toHaveLength(sheets)
	})
})

describe('settings from another program', () => {
	const read = async () => ({ edit: writeOf(exposed(0.5)), foreign: ['crs:ToneCurvePV2012'] })

	// spec: EDIT-004.19
	it.each([true, false])('names them in the title row beside an enabled Done (wide %s)', async (wide) => {
		const { wrapper, button, settle } = mountScreen({ wide, fake: { read } })
		await settle()

		expect(wrapper.findAll('.edit-title-row .edit-chip').map((chip) => chip.text())).toEqual(['Edited elsewhere'])
		expect(button('Done').attributes('aria-disabled')).toBeUndefined()
	})

	// spec: EDIT-004.19
	it('lists them in What is saved', async () => {
		const { wrapper, button, settle } = mountScreen({ fake: { read } })
		await settle()
		await button('What is saved').trigger('click')
		await flushPromises()

		expect(wrapper.text()).toContain('Kept as they are')
		expect(wrapper.text()).toContain('crs:ToneCurvePV2012')
	})
})

describe('leaving Edit', () => {
	// spec: EDIT-004.9
	it.each(['Done', 'Enter', 'Escape'])('saves once by %s and closes after the answer', async (way) => {
		const answer = deferred<SidecarFailure[]>()
		const { wrapper, button, change, press, settle, calls, exposure } = mountScreen({ fake: { write: () => answer.promise } })
		await settle()
		await change()
		const act = () => (way === 'Done' ? button('Done').trigger('click') : press(way))

		await act()
		await press('Escape')
		expect(calls.writes).toEqual([[{ name: 'IMG_1', settings: exposed(1) }]])
		expect(wrapper.emitted('leave')).toBeUndefined()
		expect(wrapper.get('.edit-title-row__done').attributes()).toMatchObject({ 'aria-busy': 'true', 'aria-disabled': 'true' })
		expect(wrapper.get('.edit-title-row__done').text()).toBe('Saving…')
		expect(exposure().attributes('aria-disabled')).toBe('true')

		answer.resolve([])
		await flushPromises()
		expect(calls.writes).toHaveLength(1)
		expect(wrapper.emitted('leave')?.length).toBeGreaterThan(0)
		expect(wrapper.emitted('savedEdit')).toHaveLength(1)
		expect(wrapper.emitted('savedEdit')![0]![1]).toBe(false)
	})

	it('closes without a write when nothing changed', async () => {
		const { wrapper, button, settle, calls } = mountScreen()
		await settle()
		await button('Done').trigger('click')
		await flushPromises()

		expect(wrapper.emitted('leave')).toHaveLength(1)
		expect(wrapper.emitted('savedEdit')).toBeUndefined()
		expect(calls.writes).toEqual([])
	})

	// spec: EDIT-004.10
	it('writes nothing on Cancel', async () => {
		const { wrapper, button, change, settle, calls } = mountScreen()
		await settle()
		await change()
		await button('Cancel').trigger('click')

		expect(wrapper.emitted('leave')).toHaveLength(1)
		expect(calls.writes).toEqual([])
	})

	// spec: EDIT-004.12
	it('stays open with the change after a failed save and saves by the next Done', async () => {
		const picture = photo(1)
		let failed: SidecarFailure[] = [failureOf(picture, 'locked')]
		const { wrapper, button, change, settle, toasts, exposure } = mountScreen({ pictures: [picture], fake: { write: async () => failed } })
		await settle()
		await change()
		await button('Done').trigger('click')
		await flushPromises()

		expect(wrapper.emitted('leave')).toBeUndefined()
		expect(toasts.map(({ kind, text }) => [kind, text])).toEqual([['error', 'Could not save the edit. The sidecar is locked (another process is writing to it)']])
		expect(exposure().attributes('aria-valuetext')).toBe('+1.00')

		failed = []
		await button('Done').trigger('click')
		await flushPromises()
		expect(wrapper.emitted('leave')).toHaveLength(1)
		expect(toasts).toEqual([])
	})

	// spec: EDIT-004.11
	it('asks before the page closes only while a change is unsaved, and saves when the app navigates', async () => {
		const { wrapper, change, settle, context, calls } = mountScreen()
		const closes = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
		await settle()
		expect(closes()).toBe(false)
		await change()
		expect(closes()).toBe(true)

		expect(await context.open.value!.finish()).toBe(true)
		expect(calls.writes).toHaveLength(1)
		expect(closes()).toBe(false)
		expect(wrapper.emitted('leave')).toHaveLength(1)
	})

	it('takes its keys, its delay and its place in the app back when it closes', async () => {
		const { close, press, context, scheduler, calls, change, settle } = mountScreen()
		await settle()
		await change()
		close()

		expect(context.open.value).toBeNull()
		expect((await press('Enter')).defaultPrevented).toBe(false)
		expect(calls.writes).toEqual([])
		expect(scheduler.timers.every(({ cancelled }) => cancelled)).toBe(true)
	})
})

describe('stepping in Edit', () => {
	// spec: EDIT-004.11
	it('saves, goes to the next photo and shows that one\'s edit', async () => {
		const { wrapper, live, change, press, settle, calls, exposure, root } = mountScreen({ fake: { stored: new Map([[2, exposed(-0.5)]]) } })
		await settle()
		await change()
		await press('ArrowRight')

		expect(calls.writes).toEqual([[{ name: 'IMG_1', settings: exposed(1) }]])
		expect(wrapper.emitted('savedEdit')![0]![1]).toBe(true)
		expect(wrapper.emitted('goTo')).toEqual([[1]])
		live.index = 1
		await settle()
		expect(root.attributes('aria-label')).toBe('Edit IMG_2')
		expect(exposure().attributes('aria-valuetext')).toBe('−0.50')

		await press('ArrowLeft')
		expect(wrapper.emitted('goTo')).toEqual([[1], [0]])
	})

	it('steps by the filmstrip, stops at the ends, and leaves the arrows to a focused slider', async () => {
		const { wrapper, press, settle, exposure } = mountScreen()
		await settle()
		await press('ArrowLeft')
		await press('ArrowRight', {}, exposure().element)
		expect(exposure().attributes('aria-valuetext')).toBe('+0.05')
		expect(wrapper.emitted('goTo')).toBeUndefined()

		wrapper.getComponent(LoupeFilmstrip).vm.$emit('select', 2)
		await flushPromises()
		expect(wrapper.emitted('goTo')).toEqual([[2]])
	})
})

describe('changing the edit', () => {
	// spec: EDIT-003.1
	it('runs Auto by A as one step that its toast takes back', async () => {
		const { press, settle, toasts, exposure } = mountScreen()
		await settle()
		await press('a')
		expect(exposure().attributes('aria-valuetext')).not.toBe('0')
		expect(toasts.map(({ text, action }) => [text, action?.label])).toEqual([['Auto set the Light and Colour sliders', 'Undo']])

		toasts[0]!.action!.run()
		await nextTick()
		expect(exposure().attributes('aria-valuetext')).toBe('0')
	})

	// spec: EDIT-004.14
	it('resets every slider as one step, which undo takes back', async () => {
		const { button, change, press, settle, exposure } = mountScreen()
		await settle()
		await change()
		await button('Reset edit').trigger('click')
		expect(exposure().attributes('aria-valuetext')).toBe('0')

		await press('z', { ctrlKey: true })
		expect(exposure().attributes('aria-valuetext')).toBe('+1.00')
		await press('z', { ctrlKey: true, shiftKey: true })
		expect(exposure().attributes('aria-valuetext')).toBe('0')
	})

	it('zooms by Z and goes to the panel by Adjust', async () => {
		const { wrapper, button, press, settle } = mountScreen()
		await settle()
		const fit = wrapper.get('canvas.edit-stage__photo').attributes('style')
		await press('z')
		expect(wrapper.get('canvas.edit-stage__photo').attributes('style')).not.toBe(fit)

		button('Done').element.focus()
		await button('Adjust').trigger('click')
		expect(document.activeElement?.textContent).toContain('Light')
	})

	// spec: EDIT-004.17
	it('lists the lines the open edit would write, and none for a neutral one', async () => {
		const { wrapper, button, change, press, settle } = mountScreen()
		await settle()
		await button('What is saved').trigger('click')
		expect(wrapper.get('[name="What is saved"]').text()).toContain('Nothing: this photo has no edit.')
		await wrapper.get('[name="What is saved"]').findAll('button').at(-1)!.trigger('click')
		expect(wrapper.find('[name="What is saved"]').exists()).toBe(false)

		await change()
		await button('What is saved').trigger('click')
		const lines = wrapper.findAll('.saved-lines li').map((line) => line.text())
		expect(lines).toContain('crs:Exposure2012="+1.00"')
		expect(lines.every((line) => line.startsWith('crs:'))).toBe(true)
		wrapper.get('[name="What is saved"]').element.setAttribute('aria-modal', 'true')
		await press('Escape')
		expect(wrapper.emitted('leave')).toBeUndefined()
	})
})

describe('the crop tools', () => {
	const CROP = { cx: 0, cy: 0, w: 300, h: 200, angle: 0 }
	const cropped = { stored: new Map([[1, { ...exposed(0), crop: CROP }]]) }

	it('open by the rail and give the sliders of the group before back by Adjust', async () => {
		const { wrapper, button, settle } = mountScreen()
		await settle()
		await wrapper.findAll('.edit-group__header')[2]!.trigger('click')

		await button('Crop and straighten').trigger('click')
		expect(wrapper.get('.edit-panel__title').text()).toBe('Crop')
		expect([button('Adjust').attributes('aria-pressed'), button('Crop and straighten').attributes('aria-pressed')]).toEqual(['false', 'true'])
		expect(wrapper.findAll('.crop-overlay [role=button]')).toHaveLength(8)
		expect(wrapper.find('.edit-group').exists()).toBe(false)

		await button('Adjust').trigger('click')
		expect(wrapper.find('.crop-overlay').exists()).toBe(false)
		expect(wrapper.findAll('.edit-group__header').map((header) => header.attributes('aria-expanded'))).toEqual(['true', 'false', 'true', 'false'])
	})

	// spec: EDIT-005.3, EDIT-005.8
	it('change the frame, which one Ctrl+Z gives back, and an arrow key on a handle leaves the photo where it is', async () => {
		const { wrapper, button, press, settle } = mountScreen({ wide: false })
		await settle()
		await wrapper.findAll('[role=tab]').at(-1)!.trigger('click')
		const width = () => parseFloat(wrapper.get<HTMLElement>('.crop-overlay__frame').element.style.width)
		const whole = width()

		await button('1:1').trigger('click')
		expect(width()).toBeCloseTo(whole * 2 / 3, 3)
		expect(button('1:1').attributes('aria-checked')).toBe('true')
		await button('Left edge').trigger('keydown', { key: 'ArrowRight' })
		expect(width()).toBeCloseTo(whole * 2 / 3 - whole * 0.01, 3)
		expect(wrapper.emitted('goTo')).toBeUndefined()
		await press('z', { ctrlKey: true })
		await press('z', { ctrlKey: true })

		expect(width()).toBeCloseTo(whole, 3)
		expect(button('Free').attributes('aria-checked')).toBe('true')
	})

	// spec: EDIT-005.6, EDIT-001.12
	it('write the crop and the turn on Done, list both before, and keep both open after a failed save', async () => {
		const picture = photo(1)
		let failed = [failureOf(picture, 'locked')]
		const { wrapper, button, calls, settle, toasts } = mountScreen({ pictures: [picture], fake: { ...cropped, write: async () => failed } })
		await settle()
		await button('Crop and straighten').trigger('click')
		await button('Right').trigger('click')
		await button('What is saved').trigger('click')
		const lines = wrapper.findAll('.saved-lines li').map((line) => line.text())
		expect(lines).toEqual(expect.arrayContaining(['crs:HasCrop="True"', 'crs:CropLeft="0.25"', 'tiff:Orientation="6"']))
		await wrapper.get('[name="What is saved"]').findAll('button').at(-1)!.trigger('click')

		await button('Done').trigger('click')
		await settle()
		expect(toasts.map(({ kind }) => kind)).toEqual(['error'])
		expect(wrapper.emitted('leave')).toBeUndefined()
		failed = []
		await button('Done').trigger('click')
		await settle()

		const written = [{ name: 'IMG_1', settings: { ...exposed(0), crop: { cx: 0, cy: 0, w: 200, h: 300, angle: 0 } }, orientation: 6 }]
		expect(calls.writes).toEqual([written, written])
		expect(wrapper.emitted('leave')).toHaveLength(1)
	})

	it('are blocked while a save runs, and say so', async () => {
		const answer = deferred<readonly SidecarFailure[]>()
		const { wrapper, button, settle } = mountScreen({ fake: { ...cropped, write: () => answer.promise } })
		await settle()
		await button('Crop and straighten').trigger('click')
		await button('Flip').trigger('click')
		await button('Done').trigger('click')
		await flushPromises()
		const frame = wrapper.get('.crop-overlay__frame').attributes('style')

		expect(button('Left').attributes()).toMatchObject({ 'aria-disabled': 'true', 'data-tip': 'Saving…' })
		await button('Left').trigger('click')
		await button('Bottom edge').trigger('keydown', { key: 'ArrowUp' })
		expect(wrapper.get('.crop-overlay__frame').attributes('style')).toBe(frame)

		answer.resolve([])
		await settle()
		expect(wrapper.emitted('leave')).toHaveLength(1)
	})

	it('start with a free frame on the next photo', async () => {
		const { live, button, settle } = mountScreen()
		await settle()
		await button('Crop and straighten').trigger('click')
		await button('Original').trigger('click')
		expect(button('Original').attributes('aria-checked')).toBe('true')

		// The next photo's whole frame has its own shape, so a kept chip would still show as picked.
		live.index = 1
		await settle()

		expect(button('Free').attributes('aria-checked')).toBe('true')
	})
})

describe('a photo that cannot be edited now', () => {
	it('says that it did not load, tries again, and keeps Cancel', async () => {
		let isBroken = true
		const { wrapper, button, settle } = mountScreen({ fake: { load: async (_picture, url) => {
			if (isBroken) {
				throw new Error('no pixels')
			}
			return sourceNamed(url)
		} } })
		await settle()
		expect(wrapper.get('[role=alert]').text()).toContain('This photo could not be loaded.')
		expect(button('Cancel')).toBeDefined()
		expect(button('Done')).toBeUndefined()
		expect(wrapper.find('.edit-panel').exists()).toBe(false)

		isBroken = false
		await button('Try again').trigger('click')
		await settle()
		expect(wrapper.find('[role=alert]').exists()).toBe(false)
		expect(button('Done')).toBeDefined()
	})

	// spec: EDIT-002.12
	it('says that editing is not available without WebGL2 and offers only Cancel', async () => {
		const { wrapper, button, settle } = mountScreen({ webgl: null })
		await settle()

		expect(wrapper.get('[role=alert]').text()).toBe('Editing is not available in this browser.')
		expect(button('Try again')).toBeUndefined()
		expect(button('Done')).toBeUndefined()
		await button('Cancel').trigger('click')
		expect(wrapper.emitted('leave')).toHaveLength(1)
	})
})

describe('the tooltips of Edit', () => {
	// spec: EDIT-004.21
	it.each([true, false])('name every button without a native title, and why one cannot run (wide: %s)', async (wide) => {
		const { wrapper, button, settle } = mountScreen({ wide })
		await settle()

		expect(wrapper.findAll('[title]:not([title=""])')).toEqual([])
		const own = [...wrapper.findAll('.edit-title-row > button, .edit-rail > button')]
		expect(own.length).toBeGreaterThanOrEqual(wide ? 7 : 4)
		expect(own.filter((each) => !each.attributes('data-tip'))).toEqual([])
		expect(button('Undo').attributes()).toMatchObject({ 'aria-disabled': 'true', 'data-tip': 'Nothing to undo' })
		expect(button('Redo').attributes()).toMatchObject({ 'aria-disabled': 'true', 'data-tip': 'Nothing to redo' })
		expect(button('Done').attributes('data-tip-key')).toBe('Enter')
	})
})

describe('before and after', () => {
	const exposureDrawn = (gl: { draws: readonly ReadonlyMap<string, readonly number[]>[] }) => gl.draws.at(-1)?.get('u_exposure')
	const divider = (wrapper: ReturnType<typeof mountScreen>['wrapper']) => wrapper.find('[role=slider][aria-label="Before and after divider"]')

	// spec: EDIT-004.15
	it('shows the unedited photo while Y is held, once for a repeating key, and changes nothing', async () => {
		const { press, settle, gl, calls, button, root } = mountScreen({ fake: { stored: new Map([[1, exposed(1)]]) } })
		await settle()
		expect(exposureDrawn(gl)).toEqual([1])
		const draws = gl.draws.length

		await press('y')
		await press('y', { repeat: true })
		await settle()
		expect(exposureDrawn(gl)).toEqual([0])
		expect(gl.draws).toHaveLength(draws + 1)

		document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Y', shiftKey: true }))
		await settle()

		expect(exposureDrawn(gl)).toEqual([1])
		expect(root.attributes('data-settled')).toBe('true')
		expect(button('Undo').attributes('aria-disabled')).toBe('true')
		expect(calls.writes).toEqual([])
	})

	it.each([[true, '.edit-rail'], [false, '.edit-screen__photo']])('offers Before and Split view on a wide screen (%s) in %s', async (wide, place) => {
		const { wrapper, settle } = mountScreen({ wide })
		await settle()

		expect(wrapper.get(place).findAll('button').map((each) => each.attributes('aria-label'))).toEqual(expect.arrayContaining(['Before', 'Split view']))
		expect(wrapper.findAll('button[aria-label="Before"]')).toHaveLength(1)
	})

	// spec: EDIT-004.16
	it('splits at the middle, shows all unedited while held and splits again after, keeping the edit', async () => {
		const { wrapper, button, settle, gl, calls, press } = mountScreen({ fake: { stored: new Map([[1, exposed(1)]]) } })
		await settle()
		expect(divider(wrapper).exists()).toBe(false)

		await button('Split view').trigger('click')
		await settle()
		expect(divider(wrapper).attributes('aria-valuenow')).toBe('50')
		expect(gl.scissors.at(-1)).not.toBeNull()

		await press('y')
		await settle()
		expect(wrapper.get('.split-handle').classes()).toContain('split-handle--away')
		expect(gl.scissors.at(-1)).toBeNull()
		expect(exposureDrawn(gl)).toEqual([0])
		document.dispatchEvent(new KeyboardEvent('keyup', { key: 'y' }))
		await settle()
		expect(wrapper.get('.split-handle').classes()).not.toContain('split-handle--away')

		await button('Split view').trigger('click')
		await settle()
		expect(divider(wrapper).exists()).toBe(false)
		expect(exposureDrawn(gl)).toEqual([1])
		expect(calls.writes).toEqual([])
		expect(button('Undo').attributes('aria-disabled')).toBe('true')
	})

	// spec: EDIT-004.15, EDIT-004.16
	it('offers neither in the crop tool, and gives the split back where it was after it', async () => {
		const { wrapper, button, press, settle, gl } = mountScreen({ fake: { stored: new Map([[1, exposed(1)]]) } })
		await settle()
		const compare = () => wrapper.get('.edit-rail .compare-buttons').classes('edit-rail__compare--away')
		await button('Split view').trigger('click')
		await settle()
		await divider(wrapper).trigger('keydown', { key: 'ArrowRight' })
		expect(compare()).toBe(false)
		await press('y')

		await button('Crop and straighten').trigger('click')
		await settle()
		expect(compare()).toBe(true)
		expect(divider(wrapper).exists()).toBe(false)
		expect(exposureDrawn(gl)).toEqual([1])
		const { length } = gl.draws
		await press('y')
		await settle()
		expect(gl.draws).toHaveLength(length)

		await button('Adjust').trigger('click')
		await settle()
		expect(compare()).toBe(false)
		expect(divider(wrapper).attributes('aria-valuenow')).toBe('52')
	})

	it('has no buttons on the photo in the crop tool of a narrow screen', async () => {
		const { wrapper, button, settle } = mountScreen({ wide: false })
		await settle()
		expect(button('Before')).toBeDefined()

		await wrapper.findAll('[role=tab]').at(-1)!.trigger('click')

		expect(wrapper.find('.crop-overlay').exists()).toBe(true)
		expect(wrapper.find('.compare-buttons').exists()).toBe(false)
	})

	it('keeps both buttons usable on an edit that changes nothing', async () => {
		const { button, settle } = mountScreen()
		await settle()

		expect(button('Before').attributes('aria-disabled')).toBeUndefined()
		expect(button('Split view').attributes('aria-disabled')).toBeUndefined()
	})

	it('has both aria-disabled while the photo loads, and Y does nothing', async () => {
		const loading = deferred<ReturnType<typeof sourceNamed>>()
		const { button, press, settle, gl } = mountScreen({ fake: { load: () => loading.promise } })
		await settle()
		await press('y')

		expect(button('Before').attributes('aria-disabled')).toBe('true')
		expect(button('Split view').attributes('aria-disabled')).toBe('true')
		expect(gl.draws).toEqual([])
	})

	it('holds by a long press with the browser\'s timer where the screen gets none', async () => {
		const { wrapper, live, settle, gl } = mountScreen({ fake: { stored: new Map([[1, exposed(1)]]) } })
		live.schedule = undefined
		await settle()
		vi.useFakeTimers()
		await pointer(wrapper.find('.edit-stage'), 'pointerdown', { x: 100, y: 150, time: 0 })
		vi.advanceTimersByTime(500)
		vi.useRealTimers()
		await settle()

		expect(exposureDrawn(gl)).toEqual([0])
	})

	it('lets go of the hold when the user steps to another photo, and keeps the split', async () => {
		const { wrapper, live, button, press, settle } = mountScreen()
		await settle()
		await button('Split view').trigger('click')
		await press('y')
		live.index = 1
		await settle()

		expect(divider(wrapper).exists()).toBe(true)
	})
})

describe('the info overlay', () => {
	/** The screen with the stored state, its writes recorded; a 2D canvas for the histogram. */
	async function mountInfo(state: string, setup: Setup = {}) {
		const saved: unknown[] = []
		const mounted = mountScreen({ ...setup, fake: { ...setup.fake, viewState: { info_overlay: state }, saveViewState: async (patch) => void saved.push(patch) } })
		useCanvas2d()
		await mounted.settle()
		return { ...mounted, saved, overlay: () => mounted.wrapper.find('.info-overlay') }
	}

	// spec: EDIT-009.2, EDIT-009.7
	it.each([[true, 'the button in the title row'], [false, 'the entry in the More menu']])('steps by Shift+I and, on a wide screen (%s), by %s, as one state', async (wide) => {
		const { button, press, overlay, saved, wrapper } = await mountInfo('off', { wide })
		const focused = document.activeElement
		await press('I', { shiftKey: true })
		expect(overlay().attributes('data-state')).toBe('histogram')
		expect(document.activeElement).toBe(focused)

		const control = button('Photo info overlay')
		expect(control.attributes('aria-pressed')).toBe(wide ? 'true' : undefined)
		expect(control.element.closest('[data-actions="More"]') === null).toBe(wide)
		await control.trigger('click')
		expect(overlay().attributes('data-state')).toBe('details')
		await button('Photo info overlay').trigger('click')
		expect(overlay().exists()).toBe(false)
		expect(saved).toEqual([{ info_overlay: 'histogram' }, { info_overlay: 'details' }, { info_overlay: 'off' }])
		expect(wrapper.findAll('button[aria-label="Photo info overlay"]')).toHaveLength(wide ? 1 : 0)
	})

	// spec: EDIT-009.6, EDIT-009.7
	it('reads the open edit as Edited once it changes the look, and the next photo on its own', async () => {
		const { overlay, change, live, settle, button } = await mountInfo('details', { fake: { stored: new Map([[2, exposed(0.5)]]) } })
		expect(overlay().text()).toContain('1 of 3 | Original')
		await change()
		expect(overlay().text()).toContain('1 of 3 | Edited')
		await button('Undo').trigger('click')
		expect(overlay().text()).toContain('1 of 3 | Original')

		live.index = 1
		await settle()
		expect(overlay().text()).toContain('2 of 3 | Edited')
		expect(overlay().text()).toContain('IMG_2')
	})

	// spec: EDIT-009.3
	it('steps by a two-finger tap on the photo', async () => {
		const { overlay, wrapper } = await mountInfo('histogram')
		const stage = wrapper.find('.edit-stage')
		await pointer(stage, 'pointerdown', { id: 1, x: 100, time: 0 })
		await pointer(stage, 'pointerdown', { id: 2, x: 200, time: 10 })
		await pointer(stage, 'pointerup', { id: 1, x: 100, time: 90 })
		await pointer(stage, 'pointerup', { id: 2, x: 200, time: 100 })

		expect(overlay().attributes('data-state')).toBe('details')
	})
})
