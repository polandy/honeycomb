import type { ConnectionStatus, ImmichAvailability } from '../../src/logic/immich-connections.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ViewStatePatch } from '../../src/logic/view-state.ts'
import type { AppWrapper } from './app-cull.ts'

import axios from '@nextcloud/axios'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AppNavigation from '../../src/components/AppNavigation.vue'
import CopyStrip from '../../src/components/CopyStrip.vue'
import FolderPicker from '../../src/components/FolderPicker.vue'
import FoldersHome from '../../src/components/FoldersHome.vue'
import ImmichConnectionDialog from '../../src/components/ImmichConnectionDialog.vue'
import JobStrip from '../../src/components/JobStrip.vue'
import LeaveCullDialog from '../../src/components/LeaveCullDialog.vue'
import MoveInterrupted from '../../src/components/MoveInterrupted.vue'
import SettingsDialog from '../../src/components/SettingsDialog.vue'
import ShortcutSheet from '../../src/components/ShortcutSheet.vue'
import ToastDetails from '../../src/components/ToastDetails.vue'
import UndoToast from '../../src/components/UndoToast.vue'
import WhatsNewCard from '../../src/whatsnew/WhatsNewCard.vue'
import { moveRecordKey, recordText, startedRecord } from '../../src/logic/move-record.ts'
import { EXPORT_JOB_KIND, PASTE_JOB_KIND } from '../../src/shared/jobs.ts'
import { statusRegion } from '../../src/shared/status-region.ts'
import { fakeStorage, mountApp, NO_COPY, NO_LIBRARY, NO_REJECTS_RUN, openCull } from './app-cull.ts'
import { copyJobOf, counts } from './copy-fixtures.ts'
import { fakeRejectsRun } from './trash/fake-rejects-run.ts'

enableAutoUnmount(afterEach)
afterEach(() => {
	vi.restoreAllMocks()
})

const SOURCE = '# What\'s new\nlanguages: en\nsince: 0.22.0\n\n## 0.23.0\n### en\n- **Crop.** Drag a corner. `Edit`\n'

/** The app after an update from 0.22.0 to 0.23.0, on *Folders* with a library root. */
async function updatedApp(props: Record<string, unknown> = {}, seen: string | null = '0.22.0') {
	const saved: ViewStatePatch[] = []
	const { wrapper } = mountApp({
		loadSettings: async () => ({ libraryRoots: ['/Photos'] }),
		whatsNew: { source: SOURCE, running: '0.23.0' },
		viewState: { loadViewState: async () => ({ gesture_guide_seen: true, series_hint_seen: true, reject_hint_seen: true, xmp_setup_seen: true, whats_new_seen: seen }), saveViewState: async (patch: ViewStatePatch) => void saved.push(patch) },
		...props,
	})
	await flushPromises()
	return { wrapper, seenWrites: () => saved.filter((patch) => 'whats_new_seen' in patch), card: () => wrapper.findComponent(WhatsNewCard) }
}

const ROOT_SCOPE = { scope: 'level', folder: null, level: null, roots: ['/Photos'] } as const
const FOLDER = { fileId: 7, path: '/Photos/Alps', name: 'Alps' }
const FOLDER_COUNT = { photos: 1, pairs: 0, sidecars: 0, others: 0, subfolders: 0, bytes: 1, picked: 0, shares: 0 }
const NOW = 1_795_176_000
const CONNECTED: ImmichAvailability = { kind: 'connections', connections: [{ id: 'andy-phone', label: 'Andy · Phone', url: 'https://immich.example', picksAsFavorites: false }] }
const IMMICH_OK: ConnectionStatus = { state: 'ok', account: 'andy', version: '2.3.1', total: 1 }

/** An edit job as its strip holds it; without pictures a run ends at once. */
interface EditStrip {
	readonly job: { readonly kind: string }
	start(pictures: readonly never[], ...options: object[]): Promise<void>
	close(): void
}

const press = (key: string) => document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))

/** The clean-up flows the page hands to *Folders*. */
function cleanup(wrapper: AppWrapper) {
	const { rejects, raws, folderDelete } = wrapper.findComponent(FoldersHome).props()
	return { rejects: rejects!, raws: raws!, folderDelete: folderDelete! }
}

const isEditStrip = (strip: object): strip is EditStrip => 'job' in strip && 'start' in strip

/** The edit job of the kind, which the page holds before it starts. */
function editStrip(wrapper: AppWrapper, kind: string): EditStrip {
	return wrapper.findAllComponents(JobStrip).map((strip): object => strip.props('job')).filter(isEditStrip).find(({ job }) => job.kind === kind)!
}

/** Trashes a folder of which one file stays and opens the details of the message. */
async function openMessageDetails(wrapper: AppWrapper) {
	vi.spyOn(axios, 'get').mockResolvedValue({ data: FOLDER_COUNT })
	vi.spyOn(axios, 'post').mockResolvedValue({ status: 200, data: { result: 'partial', stayed: ['a.jpg'] } })
	await cleanup(wrapper).folderDelete.ask(FOLDER)
	await cleanup(wrapper).folderDelete.confirm()
	await flushPromises()
	wrapper.findComponent(UndoToast).vm.$emit('details')
	await flushPromises()
	expect(wrapper.findComponent(ToastDetails).exists()).toBe(true)
}

/** What stands over *Folders*: its name, how it opens and how it ends. */
const COVERS: [string, (wrapper: AppWrapper) => unknown, (wrapper: AppWrapper) => unknown][] = [
	['the shortcuts are open', () => press('?'), (wrapper) => wrapper.findComponent(ShortcutSheet).vm.$emit('close')],
	['the rejected photos dialog is open', (wrapper) => cleanup(wrapper).rejects.start(ROOT_SCOPE), (wrapper) => cleanup(wrapper).rejects.close()],
	['the RAWs dialog is open', (wrapper) => cleanup(wrapper).raws.start(ROOT_SCOPE), (wrapper) => cleanup(wrapper).raws.close()],
	['Delete folder asks', (wrapper) => {
		vi.spyOn(axios, 'get').mockResolvedValue({ data: FOLDER_COUNT })
		return cleanup(wrapper).folderDelete.ask(FOLDER)
	}, (wrapper) => cleanup(wrapper).folderDelete.cancel()],
	['Immich shows', (wrapper) => wrapper.findComponent(AppNavigation).vm.$emit('chooseSource', 'immich'), (wrapper) => wrapper.findComponent(AppNavigation).vm.$emit('chooseSource', 'nextcloud')],
	['the connection details are open', (wrapper) => wrapper.findComponent(AppNavigation).vm.$emit('connectionDetails'), (wrapper) => wrapper.findComponent(ImmichConnectionDialog).vm.$emit('close')],
	['a message shows its details', openMessageDetails, (wrapper) => wrapper.findComponent(ToastDetails).vm.$emit('close')],
	['a paste has its strip', (wrapper) => editStrip(wrapper, PASTE_JOB_KIND).start([], {}, {}), (wrapper) => editStrip(wrapper, PASTE_JOB_KIND).close()],
	['an export has its strip', (wrapper) => editStrip(wrapper, EXPORT_JOB_KIND).start([], { folder: '/Out' }, {}), (wrapper) => editStrip(wrapper, EXPORT_JOB_KIND).close()],
]

describe('App: what is new', () => {
	// spec: APP-007.5, APP-007.10
	it('shows the notice on Folders after an update until it is closed', async () => {
		const announce = vi.spyOn(statusRegion, 'announce')
		const { seenWrites, card } = await updatedApp()

		expect(card().props()).toMatchObject({ shown: true, version: '0.23.0' })
		expect(announce).toHaveBeenCalledWith('What\'s new in honeycomb 0.23.0: Crop')
		expect(seenWrites()).toEqual([])

		card().vm.$emit('close')
		await flushPromises()

		expect(card().props('shown')).toBe(false)
		expect(seenWrites()).toEqual([{ whats_new_seen: '0.23.0' }])
	})

	// spec: APP-007.13
	it('closes on Escape', async () => {
		const { seenWrites, card } = await updatedApp()

		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
		await flushPromises()

		expect(card().props('shown')).toBe(false)
		expect(seenWrites()).toEqual([{ whats_new_seen: '0.23.0' }])
	})

	// spec: APP-007.11
	it('opens Settings at About from the notice, which lists the releases', async () => {
		const { wrapper, seenWrites, card } = await updatedApp()

		card().vm.$emit('more')
		await flushPromises()

		const dialog = wrapper.findComponent(SettingsDialog)
		expect(dialog.props()).toMatchObject({ open: true, section: 'about' })
		expect(dialog.props('releases')!.map(({ version }) => version)).toEqual(['0.23.0'])
		expect(seenWrites()).toEqual([{ whats_new_seen: '0.23.0' }])
	})

	// spec: APP-007.11
	it('counts the version line, not the settings opened at the top', async () => {
		const { wrapper, seenWrites, card } = await updatedApp()
		const navigation = wrapper.findComponent(AppNavigation)

		navigation.vm.$emit('openSettings')
		await flushPromises()
		expect([card().props('shown'), seenWrites()]).toEqual([false, []])
		wrapper.findComponent(SettingsDialog).vm.$emit('update:open', false)
		await flushPromises()
		expect(card().props('shown')).toBe(true)

		navigation.vm.$emit('openSettings', 'about')
		await flushPromises()
		expect(seenWrites()).toEqual([{ whats_new_seen: '0.23.0' }])
	})

	// spec: APP-007.10, APP-007.12
	it('waits behind the folder picker and counts as seen once a folder is open', async () => {
		const { wrapper, seenWrites, card } = await updatedApp()

		wrapper.findComponent(AppNavigation).vm.$emit('chooseFolders')
		await flushPromises()
		expect(wrapper.findComponent(FolderPicker).exists()).toBe(true)
		expect([card().props('shown'), seenWrites()]).toEqual([false, []])

		await openCull(wrapper)
		expect(card().props('shown')).toBe(false)
		expect(seenWrites()).toEqual([{ whats_new_seen: '0.23.0' }])
	})

	// spec: APP-007.12
	it.each([
		['before the library is set up', { loadSettings: async () => ({ libraryRoots: [] }) }],
		['when the folders could not be loaded', { library: { ...NO_LIBRARY, listLibraryFolders: async () => Promise.reject(new Error('offline')) } }],
		['while the start waits for Immich', { loadSettings: async () => ({ libraryRoots: ['/Photos'], immichOnly: true }), immich: { listConnections: () => new Promise(() => undefined), status: async () => IMMICH_OK } }],
		['while the folders load', { library: { ...NO_LIBRARY, listLibraryFolders: () => new Promise(() => undefined) } }],
	])('does not show %s', async (_case, props) => {
		const { seenWrites, card } = await updatedApp(props)

		expect([card().props('shown'), seenWrites()]).toEqual([false, []])
	})

	// spec: APP-007.12
	it('does not show while a delete run has its strip', async () => {
		const server = fakeRejectsRun()
		await server.api.start([{ id: 0, folder: '/Alps', files: [{ fileId: 0, etag: 'e0' }], bytes: 1 }])
		const { wrapper, seenWrites, card } = await updatedApp({ rejects: { ...NO_REJECTS_RUN, run: server.api } })

		expect(wrapper.find('.job-strip').exists()).toBe(true)
		expect([card().props('shown'), seenWrites()]).toEqual([false, []])
	})

	// spec: APP-007.12
	it('does not show on a page of its own and shows on the way back', async () => {
		const { wrapper, card } = await updatedApp()

		wrapper.findComponent(AppNavigation).vm.$emit('openPage', 'orphaned-sidecars')
		await flushPromises()
		expect(card().props('shown')).toBe(false)

		wrapper.findComponent(AppNavigation).vm.$emit('openFolders')
		await flushPromises()
		expect(card().props('shown')).toBe(true)
	})
	// spec: APP-007.12
	it.each(COVERS)('waits while %s and shows once that is over', async (_case, open, close) => {
		const { wrapper, seenWrites, card } = await updatedApp({
			raws: { list: async () => ({ folders: [], truncated: false }) },
			immich: { listConnections: async () => CONNECTED, status: async () => IMMICH_OK },
		})
		expect(card().props('shown')).toBe(true)

		await open(wrapper)
		await flushPromises()
		expect([card().props('shown'), seenWrites()]).toEqual([false, []])

		await close(wrapper)
		await flushPromises()
		expect([card().props('shown'), seenWrites()]).toEqual([true, []])
	})

	// spec: APP-007.12
	it('waits while a copy has its strip and shows once it is closed', async () => {
		const ended = copyJobOf({ state: 'done', counts: counts({ copied: 2 }) })
		const { wrapper, seenWrites, card } = await updatedApp({ copy: { ...NO_COPY, list: async () => [ended], get: async () => ended } })
		const strip = wrapper.findComponent(CopyStrip).props('job')
		expect(strip.phase.value).toBe('done')
		expect([card().props('shown'), seenWrites()]).toEqual([false, []])

		strip.close()
		await flushPromises()
		expect(card().props('shown')).toBe(true)
	})

	// spec: APP-007.12
	it('waits for an interrupted move, its notice and its report', async () => {
		const sessionStorage = fakeStorage({ [moveRecordKey('andy')]: recordText(startedRecord([1], NOW)) })
		const { wrapper, seenWrites, card } = await updatedApp({ sessionStorage, user: () => 'andy', now: () => NOW })
		const record = wrapper.findComponent(MoveInterrupted).props('record')
		expect(record.notice.value).not.toBeNull()
		expect(card().props('shown')).toBe(false)

		record.showReport()
		await flushPromises()
		expect([record.notice.value, card().props('shown'), seenWrites()]).toEqual([null, false, []])

		record.closeReport()
		await flushPromises()
		expect(card().props('shown')).toBe(true)
	})

	// spec: APP-007.12
	it('waits while the app asks before leaving with an unsaved decision', async () => {
		let listed: (page: Awaited<ReturnType<typeof NO_LIBRARY.listLibraryFolders>>) => void = () => undefined
		const { wrapper, seenWrites, card } = await updatedApp({
			flags: { save: () => new Promise(() => undefined), lookup: async () => [], takeOver: async () => ({ saved: [], skipped: [] }), saveSidecarEtags: async () => ({ saved: [], skipped: [] }) },
			library: { ...NO_LIBRARY, listLibraryFolders: () => new Promise((resolve) => (listed = resolve)) },
		})
		const leave = async () => {
			wrapper.findComponent(AppNavigation).vm.$emit('openFolders')
			await flushPromises()
			return wrapper.findComponent(LeaveCullDialog)
		}
		await openCull(wrapper)
		press('ArrowRight')
		press('p')
		await flushPromises()
		;(await leave()).vm.$emit('confirm')
		listed({ folders: [], nextCursor: null, withoutPhotos: 0, scanning: null })
		await flushPromises()
		expect(card().props('shown')).toBe(true)

		const question = await leave()
		expect(question.exists()).toBe(true)
		expect([card().props('shown'), seenWrites()]).toEqual([false, []])

		question.vm.$emit('cancel')
		await flushPromises()
		expect(card().props('shown')).toBe(true)
	})

	// spec: APP-007.13
	it('stands before the folder list for the keyboard', async () => {
		const { wrapper, card } = await updatedApp()

		const close = card().find('button').element
		const folders = wrapper.findComponent(FoldersHome).element
		expect(close.compareDocumentPosition(folders) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
	})
})
