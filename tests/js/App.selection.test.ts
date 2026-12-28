// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { AppWrapper } from './app-cull.ts'

import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FilterBar from '../../src/components/FilterBar.vue'
import GridToolbar from '../../src/components/GridToolbar.vue'
import PhotoGrid from '../../src/components/PhotoGrid.vue'
import SelectionBar from '../../src/components/SelectionBar.vue'
import { UNDECIDED } from '../../src/logic/decision.ts'
import { decidedRows, mountApp, openCull, shownNames, sidecarApi, toolbarProps } from './app-cull.ts'
import { installMarkedCatalogue, uninstallMarkedCatalogue } from './l10n/marked-catalogue.ts'

/** Enters selection mode from the toolbar and selects the grid keys. */
async function select(wrapper: AppWrapper, ids: number[]) {
	wrapper.findComponent(GridToolbar).vm.$emit('update:selecting', true)
	wrapper.findComponent(PhotoGrid).vm.$emit('update:selection', { ids: new Set(ids), anchor: ids.at(-1)! })
	await flushPromises()
}

const selectedIds = (wrapper: AppWrapper) => [...wrapper.findComponent(PhotoGrid).props('selection')!.ids]
async function press(key: string, fields: KeyboardEventInit = {}) {
	document.dispatchEvent(new KeyboardEvent('keydown', { key, ...fields }))
	await flushPromises()
}

describe('App: selection mode and bulk decisions', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(() => {
		uninstallMarkedCatalogue()
		vi.restoreAllMocks()
	})

	// spec: GRID-003.1
	it('shows the action bar in selection mode, disabled until something is selected', async () => {
		const { wrapper } = mountApp()
		await openCull(wrapper)
		expect(wrapper.findComponent(SelectionBar).exists()).toBe(false)

		wrapper.findComponent(GridToolbar).vm.$emit('update:selecting', true)
		await flushPromises()

		expect(wrapper.findComponent(PhotoGrid).props('selecting')).toBe(true)
		expect(wrapper.findComponent(SelectionBar).props('selected')).toBe(0)
		expect(toolbarProps(wrapper)).toMatchObject({ selecting: true, selected: 0 })
	})

	// spec: GRID-003.5
	it('rates every member of the selected pictures, stores it and shows it', async () => {
		const { wrapper } = mountApp()
		await openCull(wrapper)
		await select(wrapper, [1, 2])
		expect(toolbarProps(wrapper).selected).toBe(2)
		expect(wrapper.findComponent(SelectionBar).props('common')).toMatchObject({ rating: 0, canKeepRaw: true })

		wrapper.findComponent(SelectionBar).vm.$emit('decide', { kind: 'rating', rating: 3 })
		await flushPromises()

		expect(decidedRows(wrapper)).toEqual([1, 2, 3].map((fileId) => ({ fileId, ...UNDECIDED, rating: 3 })))
		const decisionOf = wrapper.findComponent(PhotoGrid).props('decisionOf')!
		const pair = wrapper.findComponent(PhotoGrid).props('pictures').find((picture) => picture.baseName === 'IMG_10')!
		expect(decisionOf(pair)).toMatchObject({ rating: 3 })
		expect(wrapper.findComponent(SelectionBar).props('common')).toMatchObject({ rating: 3 })
	})

	// spec: GRID-003.8
	it('keeps a rejected picture in the view and the selection until the next folder set opens', async () => {
		const { wrapper } = mountApp()
		await openCull(wrapper)
		await select(wrapper, [2, 4])

		wrapper.findComponent(SelectionBar).vm.$emit('decide', { kind: 'flag', flag: 'rejected' })
		await flushPromises()

		expect(shownNames(wrapper)).toEqual(['IMG_2', 'IMG_9', 'IMG_10'])
		expect(selectedIds(wrapper)).toEqual([2, 4])
		expect(toolbarProps(wrapper)).toMatchObject({ decided: 2, total: 3 })
	})

	// spec: GRID-003.10
	it('keeps a change made before the sidecars are read', async () => {
		let resolveLookup: (found: never[]) => void = () => undefined
		const { wrapper } = mountApp({ sidecars: { ...sidecarApi(), lookupSidecars: () => new Promise((resolve) => {
			resolveLookup = resolve
		}) } })
		await openCull(wrapper)
		await select(wrapper, [1])

		wrapper.findComponent(SelectionBar).vm.$emit('decide', { kind: 'rating', rating: 3 })
		resolveLookup([])
		await flushPromises()

		expect(wrapper.findComponent(SelectionBar).props('common')).toMatchObject({ rating: 3 })
	})

	// spec: GRID-003.10
	it('sends nothing for a change that alters no picture', async () => {
		const { wrapper, sidecarSaves } = mountApp()
		await openCull(wrapper)
		await select(wrapper, [1])

		wrapper.findComponent(SelectionBar).vm.$emit('decide', { kind: 'rating', rating: 0 })
		await flushPromises()

		expect(sidecarSaves).toEqual([])
	})

	// spec: GRID-003.4
	it('selects all shown, none, and leaves with the keyboard', async () => {
		const { wrapper } = mountApp()
		await openCull(wrapper)

		await press('a', { ctrlKey: true })
		expect(wrapper.findComponent(PhotoGrid).props('selecting')).toBe(true)
		expect(selectedIds(wrapper)).toEqual([1, 4, 2])
		await press('d', { metaKey: true })
		expect(selectedIds(wrapper)).toEqual([])
		await press('Escape')
		expect(wrapper.findComponent(PhotoGrid).props('selecting')).toBe(false)
	})

	// spec: GRID-003.19
	it('collapses the filter panel when selection mode starts', async () => {
		const { wrapper } = mountApp()
		await openCull(wrapper)
		await press('\\')
		expect(wrapper.findComponent(FilterBar).exists()).toBe(true)

		wrapper.findComponent(GridToolbar).vm.$emit('update:selecting', true)
		await flushPromises()

		expect(wrapper.findComponent(FilterBar).exists()).toBe(false)
		expect(toolbarProps(wrapper).filtersOpen).toBe(false)
	})

	// spec: GRID-003.19, KEYS-001.5
	it('lets Escape close an open filter panel first and leave selection mode on the next press', async () => {
		const { wrapper } = mountApp()
		await openCull(wrapper)
		await select(wrapper, [1])
		await press('\\')
		expect(wrapper.findComponent(FilterBar).exists()).toBe(true)

		await press('Escape')
		expect(wrapper.findComponent(FilterBar).exists()).toBe(false)
		expect(wrapper.findComponent(PhotoGrid).props('selecting')).toBe(true)

		await press('Escape')
		expect(wrapper.findComponent(PhotoGrid).props('selecting')).toBe(false)
	})

	// spec: GRID-003.19, KEYS-001.5
	it('closes an open filter panel by Escape outside selection mode too', async () => {
		const { wrapper } = mountApp()
		await openCull(wrapper)
		await press('\\')

		await press('Escape')

		expect(wrapper.findComponent(FilterBar).exists()).toBe(false)
	})

	it('leaves an Escape that closed an open layer to that layer', async () => {
		const { wrapper } = mountApp()
		await openCull(wrapper)
		await select(wrapper, [1])
		const escape = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
		escape.preventDefault()

		window.dispatchEvent(escape)
		await flushPromises()

		expect(wrapper.findComponent(PhotoGrid).props('selecting')).toBe(true)
	})

	// spec: GRID-003.4
	it('selects all and none from the toolbar, and leaves selection mode with Done', async () => {
		const { wrapper } = mountApp()
		await openCull(wrapper)
		const toolbar = wrapper.findComponent(GridToolbar)
		toolbar.vm.$emit('update:selecting', true)

		toolbar.vm.$emit('selectAll')
		await flushPromises()
		expect(toolbarProps(wrapper).selected).toBe(3)
		toolbar.vm.$emit('selectNone')
		await flushPromises()
		expect(toolbarProps(wrapper).selected).toBe(0)
		toolbar.vm.$emit('update:selecting', false)
		await flushPromises()

		expect(wrapper.findComponent(SelectionBar).exists()).toBe(false)
	})

	it('leaves the keys alone outside selection mode, in a text field and without an open cull', async () => {
		const { wrapper } = mountApp()
		await press('Escape')
		await openCull(wrapper)
		const field = document.createElement('input')
		document.body.append(field)

		field.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true }))
		await flushPromises()
		await press('Escape')
		await press('x')

		expect(wrapper.findComponent(PhotoGrid).props('selecting')).toBe(false)
		field.remove()
	})

	// spec: GRID-003.8
	it('keeps only the selected pictures the view still shows and leaves selection mode on opening a folder set', async () => {
		const { wrapper } = mountApp()
		await openCull(wrapper)
		await select(wrapper, [1, 2])

		wrapper.findComponent(PhotoGrid).vm.$emit('update:selection', { ids: new Set([1, 99]), anchor: 99 })
		await flushPromises()
		expect(selectedIds(wrapper)).toEqual([1])
		await openCull(wrapper)

		expect(wrapper.findComponent(PhotoGrid).props()).toMatchObject({ selecting: false })
		expect(selectedIds(wrapper)).toEqual([])
	})

	it('removes its key listener when unmounted', async () => {
		const remove = vi.spyOn(document, 'removeEventListener')
		const { wrapper } = mountApp()

		wrapper.unmount()

		expect(remove).toHaveBeenCalledWith('keydown', expect.any(Function))
	})
})
