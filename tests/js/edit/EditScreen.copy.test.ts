// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { EditStep } from '../../../src/logic/undo.ts'
import type { ToastAction } from '../../../src/shared/toast.ts'

import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CopySettingsDialog from '../../../src/edit/CopySettingsDialog.vue'
import EditScreen from '../../../src/edit/EditScreen.vue'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { logger } from '../../../src/shared/logger.ts'
import { fakeScheduler } from '../fake-scheduler.ts'
import { deferred, exposed, failureOf, fakeEditContext, NO_CHANGE, pairOf, photo, writeOf } from './edit-fakes.ts'
import { fakeStageSize, mountWithEdit, runFrames, useWebGl, withFrames } from './mount-edit.ts'

withFrames()
beforeEach(() => {
	vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
	vi.spyOn(logger, 'error').mockImplementation(() => undefined)
})

/** Edit on the first of the pictures, following each step; the toast shown last is the last of `toasts`. */
async function openEdit({ fake = {}, pictures = [photo(1), photo(2), photo(3)], index = 0, wide = true, mayEdit = () => true }: { fake?: Parameters<typeof fakeEditContext>[0], pictures?: ReturnType<typeof photo>[], index?: number, wide?: boolean, mayEdit?: (picture: { baseName: string }) => boolean } = {}) {
	useWebGl({})
	vi.stubGlobal('matchMedia', () => ({ matches: wide, addEventListener: () => undefined, removeEventListener: () => undefined }))
	const { context, calls } = fakeEditContext(fake)
	const toasts: { text: string, action: ToastAction | null }[] = []
	const record = (text: string, action: ToastAction | null = null) => {
		const toast = { text, action }
		toasts.push(toast)
		return () => void (toasts.includes(toast) && toasts.splice(toasts.indexOf(toast), 1))
	}
	const order: string[] = []
	const mounted = mountWithEdit(EditScreen, {
		context,
		pictures,
		index,
		mayEdit,
		decisionOf: () => UNDECIDED,
		seriesOf: new Map(),
		imageUrl: (fileId: number, size: number) => `/${fileId}/${size}`,
		say: record,
		sayError: record,
		schedule: fakeScheduler().schedule,
		observeSize: fakeStageSize().observeSize,
		onGoTo: (at: number) => {
			order.push(`go ${at}`)
			mounted.live.index = at
		},
		onCarried: (step: EditStep) => order.push(`carried ${step.names.join()}`),
		onSavedEdit: (step: EditStep) => order.push(`saved ${step.names.join()}`),
		onUndoSaved: () => order.push('undo'),
		onExportCopy: () => order.push('export'),
	}, { context })
	const { wrapper } = mounted
	const settle = async () => {
		await flushPromises()
		runFrames()
		await flushPromises()
	}
	const button = (name: string) => wrapper.findAll<HTMLElement>('button').find((each) => each.attributes('aria-label') === name || each.text() === name)!
	const exposure = () => wrapper.findAll<HTMLInputElement>('input[type=range]')[0]!
	const change = async (value = '120') => {
		await exposure().setValue(value)
		await exposure().trigger('change')
	}
	const press = async (key: string, fields: KeyboardEventInit = {}) => {
		document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...fields }))
		await flushPromises()
	}
	await settle()
	return { ...mounted, context, calls, toasts, order, settle, button, exposure, change, press, dialog: () => wrapper.findComponent(CopySettingsDialog) }
}

describe('Copy settings inside Edit', () => {
	// spec: EDIT-006.5
	it('copies the edit as it is now, unsaved, and gives the focus back to its button', async () => {
		const { button, change, dialog, context, toasts, calls } = await openEdit()
		await change()
		button('Copy settings').element.focus()
		await button('Copy settings').trigger('click')
		expect(dialog().props()).toMatchObject({ name: 'IMG_1', settings: exposed(1), container: '.edit-screen' })

		dialog().vm.$emit('copy', new Set(['exposure']))
		await flushPromises()

		expect(dialog().exists()).toBe(false)
		expect(context.clipboard.clip.value).toMatchObject({ from: 'IMG_1', settings: { values: { exposure: 1 } } })
		expect(toasts.map(({ text }) => text)).toEqual(['Copied 1 setting from IMG_1'])
		expect(document.activeElement).toBe(button('Copy settings').element)
		expect(calls.writes).toEqual([])
	})

	// spec: EDIT-006.7
	it('opens by Shift+C and copies nothing when it is closed', async () => {
		const { press, dialog, context } = await openEdit()
		await press('C', { shiftKey: true })
		expect(dialog().exists()).toBe(true)
		dialog().vm.$emit('close')
		await flushPromises()

		expect(dialog().exists()).toBe(false)
		expect(context.clipboard.clip.value).toBeNull()
	})

	// spec: EDIT-006.13
	it('stands with the other two in the ⋮ menu on a phone, first', async () => {
		const { wrapper } = await openEdit({ wide: false })

		expect(wrapper.findAll('[data-actions="More"] li').map((item) => item.text())).toEqual(['Copy settings', 'Paste settings', 'Copy to next', 'Reset edit', 'Export', 'Photo info overlay', 'What is saved'])
	})
})

describe('Paste settings inside Edit', () => {
	// spec: EDIT-006.11
	it('is dimmed before a copy and does nothing', async () => {
		const { button, press, calls, toasts } = await openEdit()
		expect(button('Paste settings').attributes()).toMatchObject({ 'aria-disabled': 'true', 'data-tip': 'Copy settings first' })
		await button('Paste settings').trigger('click')
		await press('V', { shiftKey: true })

		expect(toasts).toEqual([])
		expect(calls.writes).toEqual([])
	})

	// spec: EDIT-006.8, EDIT-006.9
	it('changes the open edit and the turn as one step, saved with Done', async () => {
		const { button, context, calls, toasts, exposure } = await openEdit({ fake: { stored: new Map([[1, { ...NO_CHANGE, values: { saturation: 5 } }]]) } })
		context.clipboard.copy(writeOf(exposed(1), 6), 'IMG_9', new Set(['exposure', 'rotate']))
		await flushPromises()
		await button('Paste settings').trigger('click')
		expect(exposure().attributes('aria-valuetext')).toBe('+1.00')
		expect(calls.writes).toEqual([])
		expect(toasts.map(({ text }) => text)).toEqual(['Pasted 2 settings'])

		toasts[0]!.action!.run()
		await flushPromises()
		expect(exposure().attributes('aria-valuetext')).toBe('0')
		await button('Redo').trigger('click')
		await button('Done').trigger('click')
		await flushPromises()
		expect(calls.writes).toEqual([[{ name: 'IMG_1', settings: { values: { saturation: 5, exposure: 1 }, grayscale: false, crop: null }, orientation: 6 }]])
	})

	it('offers no Undo when it changed nothing, and closes its toast with the next change', async () => {
		const { button, context, change, toasts } = await openEdit({ fake: { stored: new Map([[1, exposed(1)]]) } })
		context.clipboard.copy(writeOf(exposed(1)), 'IMG_9', new Set(['exposure']))
		await flushPromises()
		await button('Paste settings').trigger('click')
		expect(toasts).toEqual([{ text: 'Pasted 1 setting', action: null }])
		await change('140')

		expect(toasts).toEqual([])
	})
})

describe('Copy to next inside Edit', () => {
	// spec: EDIT-006.10
	it('saves this photo, writes the checked settings to both sidecars of the next, then goes there', async () => {
		const pair = pairOf(2)
		const { button, change, calls, order, toasts, dialog, exposure, settle } = await openEdit({ pictures: [photo(1), pair] })
		await change()
		await button('Copy to next').trigger('click')
		await settle()

		expect(dialog().exists()).toBe(false)
		expect(calls.writes).toEqual([[{ name: 'IMG_1', settings: exposed(1) }], [{ name: 'IMG_2', settings: expect.objectContaining({ values: expect.objectContaining({ exposure: 1 }) }) }]])
		expect(order).toEqual(['saved IMG_1', 'carried IMG_2', 'go 1'])
		expect(toasts.at(-1)?.text).toBe('Pasted 16 settings')
		expect(exposure().attributes('aria-disabled')).toBeUndefined()
	})

	// spec: EDIT-006.10
	it('takes the paste back by Undo and shows the photo as it is saved then', async () => {
		const { button, toasts, order, calls, settle, context } = await openEdit({ fake: { stored: new Map([[1, exposed(1)]]) } })
		await button('Copy to next').trigger('click')
		await settle()
		const flushed = deferred<void>()
		vi.spyOn(context, 'flush').mockReturnValue(flushed.promise)
		const reads = calls.reads.length
		toasts.at(-1)!.action!.run()
		await flushPromises()
		expect(order.at(-1)).toBe('undo')
		expect(calls.reads).toHaveLength(reads)
		flushed.resolve()
		await settle()

		expect(calls.reads.slice(reads)).toEqual(['IMG_2'])
	})

	// spec: EDIT-006.10
	it('stays with its reason when the next photo does not take it', async () => {
		const next = photo(2)
		const { button, order, toasts, settle } = await openEdit({ pictures: [photo(1), next], fake: { stored: new Map([[1, exposed(1)]]), write: async () => [failureOf(next, 'locked')] } })
		await button('Copy to next').trigger('click')
		await settle()

		expect(order).toEqual([])
		expect(toasts.map(({ text }) => text)).toEqual(['Could not paste the settings. The sidecar is locked (another process is writing to it)'])
		expect(button('Copy to next').attributes('aria-disabled')).toBeUndefined()
	})

	// spec: EDIT-006.10
	it('keeps the undo step of a next pair of which only one sidecar was written', async () => {
		const next = pairOf(2)
		const { button, order, settle } = await openEdit({ pictures: [photo(1), next], fake: { stored: new Map([[1, exposed(1)]]), write: async () => [failureOf(next, 'locked', 1)] } })
		await button('Copy to next').trigger('click')
		await settle()

		expect(order).toEqual(['carried IMG_2'])
	})

	// spec: EDIT-006.10
	it('blocks every control while it writes, so nothing else is saved meanwhile', async () => {
		const answer = deferred<readonly never[]>()
		const { button, exposure, settle, calls } = await openEdit({ fake: { stored: new Map([[1, exposed(1)]]), write: () => answer.promise } })
		await button('Copy to next').trigger('click')
		await flushPromises()
		expect(exposure().attributes('aria-disabled')).toBe('true')
		expect(button('Copy to next').attributes()).toMatchObject({ 'aria-disabled': 'true', 'data-tip': 'Saving…' })
		await button('Copy to next').trigger('click')
		answer.resolve([])
		await settle()

		expect(calls.writes).toHaveLength(1)
	})

	// spec: EDIT-006.10
	it.each([
		['the last photo', { index: 2 }, 'This is the last photo'],
		['a next photo that cannot be edited', { mayEdit: ({ baseName }: { baseName: string }) => baseName !== 'IMG_2' }, 'The next photo cannot be edited'],
		['nothing checked', { fake: { viewState: { edit_copy_selection: Object.fromEntries(['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'incrementalTemperature', 'incrementalTint', 'vibrance', 'saturation', 'grayscale', 'texture', 'clarity', 'dehaze', 'vignette', 'sharpening'].map((id) => [id, false])) } } }, 'Check at least one setting to copy'],
	])('is dimmed on %s and writes nothing', async (_what, options, reason) => {
		const { button, change, calls } = await openEdit(options)
		await change()
		expect(button('Copy to next').attributes()).toMatchObject({ 'aria-disabled': 'true', 'data-tip': reason })
		await button('Copy to next').trigger('click')
		await flushPromises()

		expect(calls.writes).toEqual([])
	})
})

describe('Export inside Edit', () => {
	// spec: EDIT-008.2
	it('saves the changes first, keeps Edit open and says so without Undo', async () => {
		const answer = deferred<readonly never[]>()
		const { button, change, order, calls, settle, wrapper } = await openEdit({ fake: { write: () => answer.promise } })
		await change()
		expect(button('Export').attributes()).toMatchObject({ 'aria-haspopup': 'dialog', 'data-tip': 'Export a copy', 'data-tip-key': 'Shift+S' })
		await button('Export').trigger('click')
		await flushPromises()
		expect(order).toEqual([])
		answer.resolve([])
		await settle()

		expect(calls.writes).toEqual([[{ name: 'IMG_1', settings: exposed(1) }]])
		expect(order).toEqual(['saved IMG_1', 'export'])
		expect(wrapper.emitted('savedEdit')?.[0]?.[1]).toBe(true)
		expect(wrapper.emitted('leave')).toBeUndefined()
	})

	// spec: EDIT-008.1
	it('opens by Shift+S at once where nothing changed', async () => {
		const { press, order, calls } = await openEdit()
		await press('S', { shiftKey: true })

		expect(order).toEqual(['export'])
		expect(calls.writes).toEqual([])
	})

	// spec: EDIT-008.2
	it('opens nothing after a failed save, whose message shows', async () => {
		const { button, change, order, toasts, settle } = await openEdit({ fake: { write: async ([each]) => [failureOf(each!.picture, 'locked')] } })
		await change()
		await button('Export').trigger('click')
		await settle()

		expect(order).toEqual([])
		expect(toasts.map(({ text }) => text)).toEqual(['Could not save the edit. The sidecar is locked (another process is writing to it)'])
	})

	it('waits for the photo, and says so', async () => {
		const { button, press, order } = await openEdit({ fake: { load: () => new Promise(() => undefined) } })
		expect(button('Export').attributes()).toMatchObject({ 'aria-disabled': 'true', 'data-tip': 'Loading the photo…' })
		await button('Export').trigger('click')
		await press('S', { shiftKey: true })

		expect(order).toEqual([])
	})
})
