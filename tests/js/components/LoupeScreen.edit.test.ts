// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { EditEntry } from '../../../src/edit/edit-button.ts'
import type { EditSettings } from '../../../src/logic/edit/schema.ts'
import type { ToastAction } from '../../../src/shared/toast.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, ref } from 'vue'
import LoupeLookalikeGroup from '../../../src/components/LoupeLookalikeGroup.vue'
import LoupeScreen from '../../../src/components/LoupeScreen.vue'
import PhotoLoupe from '../../../src/components/PhotoLoupe.vue'
import EditScreen from '../../../src/edit/EditScreen.vue'
import { provideCullContext } from '../../../src/cull/cull-context.ts'
import { useEditEntry } from '../../../src/edit/edit-button.ts'
import { EDIT_CONTEXT } from '../../../src/edit/edit-context.ts'
import { buildHierarchy } from '../../../src/logic/folder-hierarchy.ts'
import { editStep } from '../../../src/logic/undo.ts'
import { useSearch } from '../../../src/search/search-flow.ts'
import { fakeCullContext } from '../cull-context-fake.ts'
import { exposed, fakeEditContext, writeOf } from '../edit/edit-fakes.ts'
import { listingEntry } from '../logic/listing-entries.ts'

const wrappers: { unmount: () => void }[] = []
afterEach(() => wrappers.splice(0).forEach((wrapper) => wrapper.unmount()))

const ENTRIES = [listingEntry(1, '/Trip/A.JPG', { width: 600, height: 400 }), listingEntry(2, '/Trip/B.JPG', { width: 600, height: 400 }), listingEntry(3, '/Trip/C.MP4', { mime: 'video/mp4' }), listingEntry(4, '/Trip/D.JPG'), listingEntry(5, '/Trip/E.JPG')]

/** The navigation with a running search, whose results the loupe pages. */
function resultsTree() {
	const search = useSearch({ tree: () => buildHierarchy([], []), selected: () => null, openFolder: () => undefined, roots: () => [], scanning: () => false, announce: () => undefined, now: () => 0, schedule: () => () => undefined, fetchPage: () => new Promise(() => undefined) })
	return { shown: ref(false), toggle: () => undefined, openDrawer: () => undefined, select: () => undefined, end: ref(null), step: () => undefined, stepOpen: () => undefined, focus: () => undefined, search }
}

/** The loupe screen at `index` with the app's editing, the loupe and the edit screen stubbed; the loupe's stub holds a button named Edit. */
async function mountScreen(index = 0, { writable = true, results = false, stored = new Map<number, EditSettings>() } = {}) {
	const { context, opening, calls } = await fakeCullContext(ENTRIES)
	const { context: edit, calls: editCalls } = fakeEditContext({ stored })
	const pictures = context.cull.view.value
	if (results) {
		opening.openResults(index, { found: () => pictures, filtered: () => pictures })
	} else {
		opening.loupe.value = { pictures, index }
	}
	const cull = writable ? context.cull : { ...context.cull, writabilityOf: () => 'readOnly' as const }
	const note = vi.fn()
	const controls: { entry: EditEntry | null } = { entry: null }
	const Loupe = defineComponent({ name: 'PhotoLoupe', inheritAttrs: true, setup(_, { expose }) {
		controls.entry = useEditEntry()
		expose({ hotkeys: {}, lookalikes: { state: computed(() => undefined) } })
		return () => h('div', { tabindex: '-1' }, [h('button', { 'data-edit-button': '' }, 'Edit')])
	} })
	const Parent = defineComponent({ setup(_, { expose }) {
		provideCullContext({ ...context, cull: { ...cull, note }, ...(results ? { folderTree: resultsTree() } : {}) })
		const screen = { current: null as InstanceType<typeof LoupeScreen> | null }
		expose({ screen })
		return () => h(LoupeScreen, { ref: (instance) => {
			screen.current = instance as InstanceType<typeof LoupeScreen> | null
		} })
	} })
	const wrapper = mount(Parent, { attachTo: document.body, global: { stubs: { PhotoLoupe: Loupe, EditScreen: true, LoupeLookalikeGroup: true }, provide: { [EDIT_CONTEXT as symbol]: edit } } })
	wrappers.push(wrapper)
	await flushPromises()
	const pressEdit = () => wrapper.findComponent(LoupeScreen).vm.loupe?.hotkeys.edit()
	return { wrapper, opening, pictures, calls, editCalls, note, pressEdit, entry: controls.entry, screen: () => wrapper.findComponent(EditScreen), loupe: () => wrapper.findComponent(Loupe) }
}

describe('Edit over the loupe', () => {
	// spec: EDIT-007.2
	it('hands the group of similar photos the shown photo, whose card draws its edit', async () => {
		const { wrapper, loupe, pictures } = await mountScreen()

		loupe().vm.$emit('openLookalikes', pictures[0])
		await flushPromises()

		expect(wrapper.findComponent(LoupeLookalikeGroup).props('photo').picture).toBe(pictures[0])
	})

	// spec: EDIT-004.1
	it('opens on the shown photo by the key and keeps the loupe behind it, inert', async () => {
		const { pressEdit, screen, loupe, pictures } = await mountScreen(1)
		expect(screen().exists()).toBe(false)
		expect(loupe().attributes('inert')).toBeUndefined()

		expect(pressEdit()).toBe(true)
		await flushPromises()

		expect(screen().props()).toMatchObject({ index: 1, pictures })
		expect(loupe().attributes('inert')).toBeDefined()
		expect(loupe().classes()).toContain('loupe-screen__loupe--behind')
	})

	// spec: EDIT-004.2
	it.each([
		['a video', 2, {}],
		['a read-only photo', 0, { writable: false }],
		['a photo of the search results', 0, { results: true }],
	])('does nothing by the key for %s', async (_what, index, options) => {
		const { pressEdit, screen } = await mountScreen(index, options)

		expect(pressEdit()).toBe(false)
		await flushPromises()
		expect(screen().exists()).toBe(false)
	})

	// spec: EDIT-004.1
	it.each([
		['a photo', 0, {}, [true, true]],
		['a video, whose place stays', 2, {}, [true, false]],
		['a read-only photo, whose place stays', 0, { writable: false }, [true, false]],
		['a search result, which has no place', 0, { results: true }, [false, false]],
	] as const)('tells the controls whether Edit has a place and works for %s', async (_what, index, options, expected) => {
		const { entry } = await mountScreen(index, options)

		expect([entry?.offered.value, entry?.editable.value]).toEqual(expected)
	})

	it('gives the focus back to the Edit button when it closes', async () => {
		const { pressEdit, screen, wrapper } = await mountScreen()
		pressEdit()
		await flushPromises()
		screen().vm.$emit('leave')
		await flushPromises()

		expect(screen().exists()).toBe(false)
		expect(document.activeElement).toBe(wrapper.get('[data-edit-button]').element)
	})

	// spec: EDIT-004.9, EDIT-004.11, EDIT-004.13
	it('keeps each saved edit for undo and says so, with Undo only after Done', async () => {
		const { pressEdit, screen, note, calls, pictures } = await mountScreen()
		pressEdit()
		await flushPromises()
		const step = editStep([{ picture: pictures[0]!, before: writeOf(null), after: writeOf(exposed(1)) }])
		screen().vm.$emit('savedEdit', step, true)
		expect(note.mock.calls).toEqual([[step]])
		expect(calls.filter(([name]) => name === 'toast')).toEqual([['toast', 'Edit saved', null]])

		screen().vm.$emit('savedEdit', step, false)
		const [, text, action] = calls.filter(([name]) => name === 'toast').at(-1)!
		expect([text, (action as ToastAction).label]).toEqual(['Edit saved', 'Undo'])
		;(action as ToastAction).run()
		expect(calls.some(([name]) => name === 'undoSaying')).toBe(true)
	})

	// spec: EDIT-004.11
	it('pages the loupe along and closes on a photo that cannot be edited', async () => {
		const { pressEdit, screen, opening } = await mountScreen(0)
		pressEdit()
		await flushPromises()
		screen().vm.$emit('goTo', 1)
		await flushPromises()
		expect(opening.loupe.value?.index).toBe(1)
		expect(screen().props('index')).toBe(1)

		screen().vm.$emit('goTo', 2)
		await flushPromises()
		expect(screen().exists()).toBe(false)
		expect(opening.loupe.value?.index).toBe(2)
	})
})

describe('a loupe outside the app\'s editing', () => {
	it('has no Edit', async () => {
		const { context, opening } = await fakeCullContext(ENTRIES)
		opening.loupe.value = { pictures: context.cull.view.value, index: 0 }
		const Parent = defineComponent({ setup() {
			provideCullContext(context)
			return () => h(LoupeScreen)
		} })
		const wrapper = mount(Parent, { global: { stubs: { PhotoLoupe: true } } })
		wrappers.push(wrapper)

		expect(wrapper.findComponent(PhotoLoupe).exists()).toBe(true)
		expect(wrapper.findComponent(EditScreen).exists()).toBe(false)
	})
})
