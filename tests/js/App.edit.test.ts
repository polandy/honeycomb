// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SidecarSaveItem } from '../../src/logic/sidecar-sync.ts'

import axios from '@nextcloud/axios'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AppNavigation from '../../src/components/AppNavigation.vue'
import AppTooltip from '../../src/components/AppTooltip.vue'
import FoldersHome from '../../src/components/FoldersHome.vue'
import PhotoGrid from '../../src/components/PhotoGrid.vue'
import PhotoLoupe from '../../src/components/PhotoLoupe.vue'
import SelectionBar from '../../src/components/SelectionBar.vue'
import EditScreen from '../../src/edit/EditScreen.vue'
import { editStep } from '../../src/logic/undo.ts'
import { ENTRIES, mountApp, openCull, SET, sidecarApi } from './app-cull.ts'
import { deferred, exposed, writeOf } from './edit/edit-fakes.ts'

enableAutoUnmount(afterEach)
afterEach(() => vi.restoreAllMocks())

const closes = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
async function press(key: string, fields: KeyboardEventInit = {}) {
	document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...fields }))
	await flushPromises()
}

/** The app with the loupe on the first photo and Edit, stubbed, open over it; sidecar saves wait for `answer`. */
async function openEdit(props: Record<string, unknown> = {}) {
	const saves: SidecarSaveItem[][] = []
	const answers: (() => void)[] = []
	/** Whether the server refuses the saves, and the sidecar it answers a lookup with. */
	const server: { refuses: boolean, held: Uint8Array | null } = { refuses: false, held: null }
	const api = sidecarApi(saves)
	const lookupSidecars: typeof api.lookupSidecars = async (ids) => {
		const { held } = server
		return held === null ? api.lookupSidecars(ids) : ids.map(() => ({ result: 'read', bytes: held, etag: 'e', size: held.length, mtime: 1 }))
	}
	const { wrapper } = mountApp({ sidecars: { ...api, lookupSidecars, saveSidecars: async (items: readonly SidecarSaveItem[]) => {
		const gate = deferred<void>()
		answers.push(() => gate.resolve())
		await gate.promise
		const saved = await api.saveSidecars(items)
		return server.refuses ? items.map(() => ({ result: 'notPermitted' })) : saved
	} }, ...props }, [], { EditScreen: true })
	await openCull(wrapper, SET, ENTRIES.map((entry) => ({ ...entry, width: 600, height: 400 })))
	wrapper.findComponent(PhotoGrid).vm.$emit('open', 0)
	await flushPromises()
	await press('E', { shiftKey: true })
	const screen = () => wrapper.findComponent(EditScreen)
	const answer = async () => {
		answers.splice(0).forEach((run) => run())
		await flushPromises()
	}
	return { wrapper, saves, screen, answer, server }
}

describe('App: Edit', () => {
	// spec: EDIT-004.1
	it('opens from the loupe by Shift+E with the app\'s own calls at hand, and brings its tooltips and toasts to the front', async () => {
		const { wrapper, screen } = await openEdit()
		const { context } = screen().props()

		expect(screen().exists()).toBe(true)
		expect(Object.keys(context.app).toSorted()).toEqual(['createFolder', 'flushWrites', 'listEntries', 'listFolders', 'pairing', 'reloadFolder', 'viewState'])
		expect(wrapper.findComponent(AppTooltip).props('container')).toBe('.photo-loupe')
		context.open.value = { finish: async () => true }
		await flushPromises()
		expect(wrapper.findComponent(AppTooltip).props('container')).toBe('.edit-screen')
	})

	// spec: EDIT-008.18
	it('hands Edit the user\'s own pairing settings, for the names an export must not get', async () => {
		const folderMode = { kind: 'separate-subfolders', rawSubfolder: 'Negatives', renderedSubfolder: 'Prints' }
		const { screen } = await openEdit({ loadSettings: async () => ({ rawExtensions: ['nef', 'xyz'], renderedExtensions: ['jpg'], folderMode }) })

		expect(screen().props().context.app.pairing()).toEqual({ rawExtensions: ['nef', 'xyz'], renderedExtensions: ['jpg'], folderMode })
	})

	// spec: EDIT-004.13
	it('undoes a saved edit by Ctrl+Z in the loupe with a write of the edit before', async () => {
		const { screen, answer, saves } = await openEdit()
		const { context, pictures } = screen().props()
		const picture = pictures[0]!
		const [before, after] = [writeOf(null), writeOf(exposed(1))]
		const writing = context.write([{ picture, edit: after }])
		await flushPromises()
		await answer()
		await writing
		context.edits.keep(picture, after)
		screen().vm.$emit('savedEdit', editStep([{ picture, before, after }]), false)
		screen().vm.$emit('leave')
		await flushPromises()
		expect(saves).toHaveLength(1)

		await press('z', { ctrlKey: true })
		expect(context.edits.editOf(picture)).toBeNull()
		await answer()
		expect(saves).toHaveLength(2)
		await press('z', { ctrlKey: true, shiftKey: true })
		expect(context.edits.editOf(picture)).toEqual(after)
	})

	// spec: EDIT-004.22
	it('takes an edit back by the next Ctrl+Z whose undo the server refused', async () => {
		const { screen, answer, saves, server } = await openEdit()
		const { context, pictures } = screen().props()
		const [picture, before, after] = [pictures[0]!, writeOf(null), writeOf(exposed(1))]
		const writing = context.write([{ picture, edit: after }])
		await flushPromises()
		await answer()
		const { traces } = await writing
		screen().vm.$emit('savedEdit', editStep([{ picture, before, after, traces: traces.get(picture)! }]), false)
		screen().vm.$emit('leave')
		await flushPromises()
		server.refuses = true
		server.held = saves[0]![0]!.bytes
		await press('z', { ctrlKey: true })
		await answer()
		expect(saves).toHaveLength(2)
		server.refuses = false

		await press('z', { ctrlKey: true })
		await answer()

		expect(saves).toHaveLength(3)
		expect(context.edits.editOf(picture)).toBeNull()
	})

	// spec: EDIT-004.11
	it('counts a running save as a pending write that the page asks about', async () => {
		const { screen, answer } = await openEdit()
		const { context, pictures } = screen().props()
		expect(closes()).toBe(false)

		const writing = context.write([{ picture: pictures[0]!, edit: writeOf(exposed(1)) }])
		await flushPromises()
		expect(closes()).toBe(true)

		await answer()
		await writing
		expect(closes()).toBe(false)
	})

	// spec: EDIT-004.11
	it('saves the open edit before the app leaves the cull, and stays while the save fails', async () => {
		const { wrapper, screen } = await openEdit()
		const { context } = screen().props()
		let isSaved = false
		let finishes = 0
		context.open.value = { finish: async () => {
			finishes += 1
			return isSaved
		} }
		const foldersHidden = () => (wrapper.findComponent(FoldersHome).attributes('style') ?? '').includes('display: none')
		wrapper.findComponent(AppNavigation).vm.$emit('openFolders')
		await flushPromises()
		expect([finishes, foldersHidden()]).toEqual([1, true])

		isSaved = true
		wrapper.findComponent(AppNavigation).vm.$emit('openFolders')
		await flushPromises()
		expect([finishes, foldersHidden()]).toEqual([2, false])
	})

	// spec: EDIT-006.12
	it('shows a paste onto the grid\'s selection in the job strip, asks before the page closes meanwhile, and Ctrl+Z takes it back', async () => {
		const { wrapper, screen, answer, saves } = await openEdit()
		const { context, pictures } = screen().props()
		context.clipboard.copy(writeOf(exposed(1)), 'IMG_9', new Set(['exposure']))
		screen().vm.$emit('leave')
		await flushPromises()
		wrapper.findComponent(PhotoLoupe).vm.$emit('close')
		await flushPromises()
		await press('a', { ctrlKey: true })
		const bar = wrapper.findComponent(SelectionBar)
		expect(bar.props()).toMatchObject({ pasteOffered: true, pasteBlocked: null })
		const strips = () => wrapper.findAll('.job-strip').map((strip) => strip.text())
		expect(strips()).toEqual([])

		bar.vm.$emit('pasteSettings')
		await flushPromises()
		expect(strips()).toEqual([expect.stringContaining('Pasting settings…')])
		expect(bar.props('pasteBlocked')).toBe('Paste settings is running')
		expect(closes()).toBe(true)
		while (context.pasteJob.active.value) {
			await answer()
		}
		expect(strips()).toEqual([expect.stringContaining('Settings pasted')])
		const written = saves.length
		expect(written).toBeGreaterThan(1)
		expect(context.edits.editOf(pictures[0]!)).toMatchObject({ settings: { values: { exposure: 1 } } })
		expect(closes()).toBe(false)

		await press('z', { ctrlKey: true })
		expect(context.edits.editOf(pictures[0]!)).toBeNull()
		await answer()
		expect(saves.length).toBeGreaterThan(written)
	})

	// spec: EDIT-008.16
	it('exports the grid\'s selection in the job strip and lists it among the jobs; Shift+S does nothing in the grid', async () => {
		const { wrapper, screen } = await openEdit()
		const { context } = screen().props()
		screen().vm.$emit('leave')
		await flushPromises()
		wrapper.findComponent(PhotoLoupe).vm.$emit('close')
		await flushPromises()
		await press('a', { ctrlKey: true })
		const dialog = () => document.querySelector('.export-dialog')
		await press('S', { shiftKey: true })
		expect(dialog()).toBeNull()

		const original = deferred<never>()
		vi.spyOn(axios, 'get').mockReturnValue(original.promise)
		const bar = wrapper.findComponent(SelectionBar)
		expect(bar.props()).toMatchObject({ exportOffered: true, exportBlocked: null })
		bar.vm.$emit('export')
		await flushPromises()
		expect(dialog()?.textContent).toContain('3 photos')
		document.querySelector<HTMLElement>('.export-dialog__action')!.click()
		expect(context.exportJob.active.value).toBe(true)
		expect(closes()).toBe(true)
		await flushPromises()
		original.reject(new Error('refused'))
		await flushPromises()

		expect(context.exportJob.phase.value).toBe('failed')
		expect(closes()).toBe(false)
		expect(wrapper.findAll('.job-strip')).toHaveLength(1)
		expect(wrapper.findComponent(AppNavigation).props('jobs')!.rows.value.map(({ kind }: { kind: string }) => kind)).toEqual(['export'])
	})
})
