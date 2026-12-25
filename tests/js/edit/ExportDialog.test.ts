// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { useExport } from '../../../src/edit/use-export.ts'

import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, reactive, ref, shallowRef } from 'vue'
import ExportDialog from '../../../src/edit/ExportDialog.vue'
import { offeredSizes } from '../../../src/logic/edit/export-size.ts'
import { DialogStub } from '../components/stubs.ts'
import { photo } from './edit-fakes.ts'
import { mountWithEdit, withFrames } from './mount-edit.ts'

type Exporting = ReturnType<typeof useExport>
type State = Exporting['state']['value']

withFrames()
afterEach(() => vi.unstubAllGlobals())

const LARGE = { width: 6000, height: 4000 }

/** The stub of a dialog with Nextcloud's heading. */
const HeadedDialog = defineComponent({ name: 'HeadedDialog', setup: (_, { slots, attrs }) => () => h(DialogStub, attrs as { name: string }, { default: () => [h('h2', 'Export'), slots.default?.()], actions: slots.actions }) })

/** The dialog over an export whose parts the test sets; what it asks for is recorded. */
function mountDialog({ state = 'ready', size = LARGE, bytes = 1_258_291, problem = null, nameProblem = null, isSlow = false, progress = null, hasEdit = true, unavailable = null, touch = false, name = 'IMG_1-edited' }: { state?: State, size?: typeof LARGE | null, bytes?: number | null, problem?: string | null, nameProblem?: string | null, isSlow?: boolean, progress?: { loaded: number, total: number } | null, hasEdit?: boolean, unavailable?: string | null, touch?: boolean, name?: string } = {}) {
	const asked: string[] = []
	const live = { state: ref<State>(state), problem: ref(problem), isSlow: ref(isSlow), progress: shallowRef(progress) }
	const options = reactive<Exporting['options']>({ name, size: 'original', quality: 'high', removeLocation: false })
	const exporting: Exporting = {
		...live,
		nameProblem: computed(() => nameProblem),
		summary: computed(() => ({ size, bytes })),
		picture: shallowRef<Exporting['picture']['value']>(photo(1)),
		hasEdit: computed(() => hasEdit),
		options,
		sizes: computed(() => offeredSizes(size ?? { width: 1000, height: 1000 }, null, 16384)),
		unavailable: computed(() => unavailable),
		open: () => void asked.push('open'),
		close: () => void asked.push('close'),
		retry: () => void asked.push('retry'),
		run: () => void asked.push('run'),
		set: (change) => {
			asked.push(JSON.stringify(change))
			Object.assign(options, change)
		},
	}
	const { wrapper } = mountWithEdit(ExportDialog, { exporting, container: '.photo-loupe', touch: () => touch }, { stubs: { NcDialog: HeadedDialog } })
	const button = (label: string) => wrapper.findAll<HTMLButtonElement>('button:not([role=radio])').find((each) => each.text() === label)!
	const group = (label: string) => wrapper.get(`[role=radiogroup][aria-label="${label}"]`)
	const radios = (label: string) => group(label).findAll<HTMLElement>('[role=radio]').map((each) => `${each.text()} ${each.attributes('aria-checked')} ${each.attributes('tabindex')}`)
	const field = () => wrapper.get<HTMLInputElement>('input[type=text]')
	const summary = () => wrapper.get('.export-dialog__summary')
	return { wrapper, live, options, asked, button, group, radios, field, summary }
}

describe('the export dialog', () => {
	// spec: EDIT-008.1, EDIT-008.3
	it('opens in the loupe with one row per decision and the defaults', () => {
		const { wrapper, radios, field, summary, button } = mountDialog()

		expect(wrapper.get('[role=dialog]').attributes()).toMatchObject({ name: 'Export', 'data-container': '.photo-loupe' })
		expect(wrapper.text()).toContain('A new JPEG of IMG_1 with the edit applied. The original and its sidecar stay as they are.')
		expect(radios('Save to')).toEqual(['Download true 0'])
		expect(radios('Size')).toEqual(['Original true 0', '2560 px false -1', '1600 px false -1'])
		expect(radios('Quality')).toEqual(['Best false -1', 'High true 0', 'Small false -1'])
		expect(field().element.value).toBe('IMG_1-edited')
		expect(wrapper.text()).toContain('.jpg')
		expect(wrapper.get<HTMLInputElement>('input[type=checkbox]').element.checked).toBe(false)
		expect(summary().text()).toBe('JPEG · 6000 × 4000 px · 1.2 MB')
		expect(button('Download').attributes('aria-disabled')).toBeUndefined()
	})

	it('does not speak of an edit where there is none', () => {
		expect(mountDialog({ hasEdit: false }).wrapper.text()).toContain('A new JPEG of IMG_1. The original and its sidecar stay as they are.')
	})

	it('hands each choice on', async () => {
		const { asked, wrapper, group, field } = mountDialog()
		await field().setValue('harbour')
		await group('Size').findAll('[role=radio]')[1]!.trigger('click')
		await group('Quality').findAll('[role=radio]')[0]!.trigger('click')
		await wrapper.get('input[type=checkbox]').setValue(true)

		expect(asked).toEqual(['{"name":"harbour"}', '{"size":"2560"}', '{"quality":"best"}', '{"removeLocation":true}'])
	})

	it.each([['ArrowRight', '{"size":"2560"}', 1], ['ArrowDown', '{"size":"2560"}', 1], ['End', '{"size":"1600"}', 2]])('picks the next size by %s and moves the focus there', async (key, change, index) => {
		const { asked, group } = mountDialog()
		const radios = group('Size').findAll<HTMLElement>('[role=radio]')
		radios[0]!.element.focus()
		await radios[0]!.trigger('keydown', { key })

		expect(asked).toEqual([change])
		expect(document.activeElement).toBe(radios[index]!.element)
	})

	it('leaves other keys and the end of the row alone', async () => {
		const { asked, group } = mountDialog()
		const [first] = group('Size').findAll('[role=radio]')
		await first!.trigger('keydown', { key: 'ArrowLeft' })
		await first!.trigger('keydown', { key: 'x' })

		expect(asked).toEqual([])
	})

	it('says under the sizes why one is missing', () => {
		expect(mountDialog({ unavailable: 'Full size needs a larger device' }).wrapper.text()).toContain('Full size needs a larger device')
	})
})

describe('the summary line', () => {
	// spec: EDIT-008.3
	it('names the size at once and is busy while the copy renders, with Download aria-disabled', async () => {
		const { summary, button, live, asked } = mountDialog({ state: 'rendering', bytes: null })
		expect(summary().text()).toBe('JPEG · 6000 × 4000 px')
		expect(summary().attributes('aria-busy')).toBe('true')
		expect(button('Download').attributes()).toMatchObject({ 'aria-disabled': 'true', 'data-tip': 'The copy is not ready yet' })
		live.isSlow.value = true
		await flushPromises()
		expect(summary().text()).toContain('Rendering…')
		await button('Download').trigger('click')

		expect(asked).toEqual([])
	})

	it('shows how much of the original has come', async () => {
		const { summary, live } = mountDialog({ state: 'loading', bytes: null })
		expect(summary().find('[role=progressbar]').exists()).toBe(false)
		live.isSlow.value = true
		await flushPromises()
		const bar = summary().get('[role=progressbar]')
		expect(bar.attributes('aria-label')).toBe('Loading the original…')
		expect(bar.attributes('aria-valuenow')).toBeUndefined()
		live.progress.value = { loaded: 5, total: 20 }
		await flushPromises()

		expect(summary().get('[role=progressbar]').attributes()).toMatchObject({ 'aria-valuenow': '5', 'aria-valuemax': '20' })
	})

	it('names only the kind of file while no size is known', () => {
		expect(mountDialog({ state: 'loading', size: null, bytes: null }).summary().text()).toBe('JPEG')
	})

	it('says why it failed, and Try again starts over', async () => {
		const { wrapper, button, asked } = mountDialog({ state: 'failed', bytes: null, problem: 'No connection. Nothing was exported.' })

		expect(wrapper.get('[role=alert]').text()).toBe('No connection. Nothing was exported.')
		expect(wrapper.get('[data-state]').attributes('data-state')).toBe('failed')
		expect(button('Try again').attributes('aria-disabled')).toBeUndefined()
		await button('Try again').trigger('click')
		expect(asked).toEqual(['retry'])
	})
})

describe('the file name', () => {
	it('stays selected when the read of the edit corrects it, and not once the person placed the caret', async () => {
		const { options, field } = mountDialog({ name: 'IMG_1-export' })
		const { element } = field()
		element.select()
		options.name = 'IMG_1-edited'
		await flushPromises()
		expect([element.value, element.selectionStart, element.selectionEnd]).toEqual(['IMG_1-edited', 0, 12])

		element.setSelectionRange(3, 3)
		options.name = 'IMG_1-export'
		await flushPromises()
		expect(element.value).toBe('IMG_1-export')
		expect(element.selectionStart).toBe(element.selectionEnd)
	})

	// spec: EDIT-008.6
	it('shows what is wrong with it and disables Download with the reason', async () => {
		const { wrapper, field, button, asked } = mountDialog({ name: '', nameProblem: 'Enter a name.' })
		const hint = wrapper.get(`#${field().attributes('aria-describedby')}`)

		expect(hint.text()).toBe('Enter a name.')
		expect(field().attributes('aria-invalid')).toBe('true')
		expect(button('Download').attributes()).toMatchObject({ 'aria-disabled': 'true', 'data-tip': 'Enter a name.' })
		await button('Download').trigger('click')
		await field().trigger('keydown', { key: 'Enter' })
		expect(asked).toEqual([])
	})

	it('exports by Enter when the copy is ready, not before and not while characters are composed', async () => {
		const { field, live, asked } = mountDialog({ state: 'rendering' })
		await field().trigger('keydown', { key: 'Enter' })
		expect(asked).toEqual([])
		live.state.value = 'ready'
		await flushPromises()
		await field().trigger('keydown', { key: 'Enter', isComposing: true })
		expect(asked).toEqual([])
		await field().trigger('keydown', { key: 'Enter' })

		expect(asked).toEqual(['run'])
	})

	it('closes the dialog by Escape, which goes no further, but not while characters are composed', async () => {
		const { field, asked } = mountDialog()
		await field().trigger('keydown', { key: 'Escape', isComposing: true })
		expect(asked).toEqual([])
		const press = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
		field().element.dispatchEvent(press)

		expect(asked).toEqual(['close'])
		expect(press.defaultPrevented).toBe(true)
	})
})

describe('the focus', () => {
	it('starts on the selected name with a mouse and stays there until the dialog is used', async () => {
		const { field, button } = mountDialog()
		const { element } = field()
		expect(document.activeElement).toBe(element)
		expect([element.selectionStart, element.selectionEnd]).toEqual([0, 'IMG_1-edited'.length])
		button('Cancel').element.focus()
		await button('Cancel').trigger('focusin')
		expect(document.activeElement).toBe(element)
		await field().trigger('keydown', { key: 'Tab' })
		button('Cancel').element.focus()
		await button('Cancel').trigger('focusin')

		expect(document.activeElement).toBe(button('Cancel').element)
	})

	it('starts on the heading of a touch screen, which opens no keyboard', () => {
		const { wrapper } = mountDialog({ touch: true })

		expect(document.activeElement).toBe(wrapper.get('h2').element)
	})
})

describe('Cancel and Download', () => {
	it('close and export', async () => {
		const { button, asked } = mountDialog()
		expect(button('Download').attributes()).toMatchObject({ 'data-tip': 'Export the copy', 'data-tip-key': 'Enter' })
		await button('Cancel').trigger('click')
		await button('Download').trigger('click')

		expect(asked).toEqual(['close', 'run'])
	})
})
