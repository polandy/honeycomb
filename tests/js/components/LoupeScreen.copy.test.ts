// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { EditEntry } from '../../../src/edit/edit-button.ts'
import type { ToastAction } from '../../../src/shared/toast.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h } from 'vue'
import LoupeScreen from '../../../src/components/LoupeScreen.vue'
import CopySettingsDialog from '../../../src/edit/CopySettingsDialog.vue'
import { provideCullContext } from '../../../src/cull/cull-context.ts'
import { useEditEntry } from '../../../src/edit/edit-button.ts'
import { EDIT_CONTEXT } from '../../../src/edit/edit-context.ts'
import { logger } from '../../../src/shared/logger.ts'
import { fakeCullContext } from '../cull-context-fake.ts'
import { deferred, exposed, failureOf, fakeEditContext, sidecarStore, writeOf } from '../edit/edit-fakes.ts'
import { listingEntry } from '../logic/listing-entries.ts'

const wrappers: { unmount: () => void }[] = []
afterEach(() => wrappers.splice(0).forEach((wrapper) => wrapper.unmount()))
beforeEach(() => {
	vi.restoreAllMocks()
	vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
	vi.spyOn(logger, 'error').mockImplementation(() => undefined)
})

const SIZED = { width: 600, height: 400 }
const ENTRIES = [listingEntry(1, '/Trip/A.JPG', SIZED), listingEntry(2, '/Trip/B.JPG', SIZED), listingEntry(3, '/Trip/C.MP4', { mime: 'video/mp4' }), listingEntry(4, '/Trip/D.JPG', SIZED)]

/** The loupe screen at `index`, the loupe stubbed with a ⋮ button that stands in for a menu's entry. */
async function openLoupe(index = 0, fake: Parameters<typeof fakeEditContext>[0] = {}, readOnly: string[] = [], entries = ENTRIES) {
	const { context, opening, calls } = await fakeCullContext(entries)
	const { context: edit, calls: editCalls } = fakeEditContext({ stored: new Map([[1, exposed(1)]]), ...fake })
	const pictures = context.cull.view.value
	opening.loupe.value = { pictures, index }
	const note = vi.fn()
	const cull = { ...context.cull, note, writabilityOf: ({ baseName }: { baseName: string }) => (readOnly.includes(baseName) ? 'readOnly' as const : 'writable' as const) }
	const controls: { entry: EditEntry | null } = { entry: null }
	const Loupe = defineComponent({ name: 'PhotoLoupe', setup(_, { expose }) {
		controls.entry = useEditEntry()
		expose({ hotkeys: {}, lookalikes: { state: computed(() => undefined) } })
		return () => h('div', { tabindex: '-1' }, [h('button', { 'data-copy-opener': '' }, 'More')])
	} })
	const Parent = defineComponent({ setup() {
		provideCullContext({ ...context, cull })
		return () => h(LoupeScreen)
	} })
	const wrapper = mount(Parent, { attachTo: document.body, global: { stubs: { PhotoLoupe: Loupe, EditScreen: true, CopySettingsDialog: true }, provide: { [EDIT_CONTEXT as symbol]: edit } } })
	wrappers.push(wrapper)
	await flushPromises()
	const keys = () => wrapper.findComponent(LoupeScreen).vm.loupe!.hotkeys
	const toasts = () => calls.filter(([name]) => name === 'toast' || name === 'toastError') as [string, string, ToastAction | null][]
	return { wrapper, opening, pictures, calls, edit, editCalls, note, keys, toasts, copying: controls.entry!.copying, dialog: () => wrapper.findComponent(CopySettingsDialog), at: () => opening.loupe.value?.index }
}

describe('Copy settings in the loupe', () => {
	// spec: EDIT-006.5, EDIT-006.13
	it('opens by Shift+C on the saved edit, copies the checked settings and gives the focus back', async () => {
		const { keys, dialog, edit, toasts, wrapper } = await openLoupe()
		expect(keys()['copy-settings']()).toBe(true)
		await flushPromises()
		expect(dialog().props()).toMatchObject({ name: 'A', settings: exposed(1), size: SIZED, orientation: 1, container: '.photo-loupe' })

		dialog().vm.$emit('copy', new Set(['exposure', 'contrast']))
		await flushPromises()

		expect(dialog().exists()).toBe(false)
		expect(edit.clipboard.clip.value?.from).toBe('A')
		expect(toasts().map(([, text]) => text)).toEqual(['Copied 2 settings from A'])
		expect(wrapper.element.contains(document.activeElement) || document.activeElement?.hasAttribute('data-copy-opener')).toBe(true)
	})

	it('says why the edit cannot be read and opens nothing', async () => {
		const { copying, dialog, toasts } = await openLoupe(0, { read: async () => ({ failed: 'malformed' }) })
		copying.copy()
		await flushPromises()

		expect(dialog().exists()).toBe(false)
		expect(toasts().map(([kind, text]) => [kind, text])).toEqual([['toastError', 'The sidecar is not well-formed XML; honeycomb leaves it as it is']])
	})

	it('says so when the photo does not load, and can be asked again', async () => {
		let isDown = true
		const { copying, dialog, toasts } = await openLoupe(0, { read: async () => {
			if (isDown) {
				throw new Error('down')
			}
			return { edit: writeOf(null) }
		} })
		copying.copy()
		await flushPromises()
		expect(toasts().map(([, text]) => text)).toEqual(['This photo could not be loaded.'])
		isDown = false
		copying.copy()
		await flushPromises()

		expect(dialog().exists()).toBe(true)
	})

	// spec: EDIT-006.10
	it.each([['a video', 2, []], ['a read-only photo', 0, ['A']]] as const)('has no keys on %s', async (_what, index, readOnly) => {
		const { keys, copying, dialog, edit, editCalls } = await openLoupe(index, {}, [...readOnly])
		edit.clipboard.copy(writeOf(exposed(1)), 'Z', new Set(['exposure']))
		expect(keys()['copy-settings']()).toBe(false)
		expect(keys()['paste-settings']()).toBe(false)
		copying.copyNext()
		await flushPromises()

		expect(dialog().exists()).toBe(false)
		expect(editCalls.writes).toEqual([])
	})
})

describe('Paste settings in the loupe', () => {
	// spec: EDIT-006.8, EDIT-006.11
	it('is blocked before a copy, then saves at once as one undo step with Undo', async () => {
		const { keys, copying, edit, editCalls, note, toasts, calls } = await openLoupe(1)
		expect(copying.pasteBlocked.value).toBe('Copy settings first')
		keys()['paste-settings']()
		await flushPromises()
		expect(editCalls.writes).toEqual([])

		edit.clipboard.copy(writeOf(exposed(0.5)), 'A', new Set(['exposure']))
		expect(copying.pasteBlocked.value).toBeNull()
		expect(keys()['paste-settings']()).toBe(true)
		await flushPromises()

		expect(editCalls.writes).toEqual([[{ name: 'B', settings: exposed(0.5) }]])
		expect(note).toHaveBeenCalledTimes(1)
		expect(note.mock.calls[0]![0].changes[0]).toMatchObject({ before: { settings: null }, after: { settings: exposed(0.5) } })
		const [, text, action] = toasts().at(-1)!
		expect([text, action?.label]).toEqual(['Pasted 1 setting', 'Undo'])
		action!.run()
		expect(calls.some(([name]) => name === 'undoSaying')).toBe(true)
	})

	it('writes once however often it is pressed while it saves', async () => {
		const answer = deferred<readonly never[]>()
		const { copying, edit, editCalls } = await openLoupe(1, { write: () => answer.promise })
		edit.clipboard.copy(writeOf(exposed(0.5)), 'A', new Set(['exposure']))
		copying.paste()
		copying.paste()
		await flushPromises()
		expect(copying.pasteBlocked.value).toBe('Saving…')
		answer.resolve([])
		await flushPromises()

		expect(editCalls.writes).toHaveLength(1)
		expect(copying.pasteBlocked.value).toBeNull()
	})

	it('says why it failed, notes no step and tries again', async () => {
		let isLocked = true
		const { copying, edit, note, toasts } = await openLoupe(1, { write: async ([change]) => (isLocked ? [{ ...failureOf({ ...change!.picture, sidecars: change!.picture.rendered === null ? [] : [change!.picture.rendered] }, 'locked') }] : []) })
		edit.clipboard.copy(writeOf(exposed(0.5)), 'A', new Set(['exposure']))
		copying.paste()
		await flushPromises()
		const [kind, text, action] = toasts().at(-1)!
		expect([kind, text, action?.label]).toEqual(['toastError', 'Could not paste the settings. The sidecar is locked (another process is writing to it)', 'Try again'])
		expect(note).not.toHaveBeenCalled()
		isLocked = false
		action!.run()
		await flushPromises()

		expect(note).toHaveBeenCalledTimes(1)
	})
})

describe('a pair of which only one sidecar took the paste', () => {
	const PAIR = [listingEntry(1, '/Trip/A.JPG', SIZED), listingEntry(2, '/Trip/B.JPG', SIZED), listingEntry(3, '/Trip/B.CR3', { mime: 'image/x-dcraw' }), listingEntry(4, '/Trip/B.JPG.xmp'), listingEntry(5, '/Trip/B.CR3.xmp')]
	const SIDECARS = ['/Trip/B.JPG.xmp', '/Trip/B.CR3.xmp']

	// spec: EDIT-006.8, EDIT-006.10
	it.each(['paste', 'copyNext'] as const)('after %s it can be undone, and Try again starts from the edit before', async (action) => {
		const store = sidecarStore(new Map(SIDECARS.map((path) => [path, writeOf(exposed(0.2))])))
		store.failing.add(SIDECARS[1]!)
		const { copying, edit, note, toasts } = await openLoupe(action === 'paste' ? 1 : 0, store, [], PAIR)
		edit.clipboard.copy(writeOf(exposed(1)), 'Z', new Set(['exposure']))
		copying[action]()
		await flushPromises()
		expect(note.mock.calls.map(([step]) => step.changes[0].before.settings)).toEqual([exposed(0.2)])

		store.failing.clear()
		toasts().at(-1)![2]!.run()
		await flushPromises()

		expect(note.mock.calls.map(([step]) => step.changes[0].before.settings)).toEqual([exposed(0.2), exposed(0.2)])
		expect(toasts().at(-1)![2]!.label).toBe('Undo')
	})
})

describe('Copy to next in the loupe', () => {
	// spec: EDIT-006.10
	it('writes the next photo without a dialog, shows it and leaves the copied settings alone', async () => {
		const { copying, dialog, edit, editCalls, note, at, toasts } = await openLoupe(0)
		copying.copyNext()
		await flushPromises()

		expect(dialog().exists()).toBe(false)
		expect(editCalls.writes).toEqual([[{ name: 'B', settings: expect.objectContaining({ values: expect.objectContaining({ exposure: 1 }) }) }]])
		expect(at()).toBe(1)
		expect(note).toHaveBeenCalledTimes(1)
		expect(edit.clipboard.clip.value).toBeNull()
		expect(toasts().map(([, text, action]) => [text, action?.label])).toEqual([['Pasted 16 settings', 'Undo']])
	})

	it('does not page on when the person went elsewhere meanwhile', async () => {
		const answer = deferred<readonly never[]>()
		const { copying, opening, at } = await openLoupe(0, { write: () => answer.promise })
		copying.copyNext()
		await flushPromises()
		opening.page(3)
		answer.resolve([])
		await flushPromises()

		expect(at()).toBe(3)
	})

	// spec: EDIT-006.10
	it.each([
		['the last photo', 3, [], 'This is the last photo'],
		['a photo before a video', 1, [], 'The next photo cannot be edited'],
		['a photo before a read-only one', 0, ['B'], 'The next photo cannot be edited'],
	] as const)('is blocked on %s and writes nothing', async (_what, index, readOnly, reason) => {
		const { copying, editCalls, at } = await openLoupe(index, {}, [...readOnly])
		expect(copying.nextBlocked.value).toBe(reason)
		copying.copyNext()
		await flushPromises()

		expect(editCalls.writes).toEqual([])
		expect(at()).toBe(index)
	})
})
