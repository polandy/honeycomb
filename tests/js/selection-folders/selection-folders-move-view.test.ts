// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { MoveRequestFile } from '../../../src/logic/move-plan.ts'
import type { MoveResponseFile } from '../../../src/logic/move-report.ts'
import type { SelectionFoldersApi, TaggingSeams } from '../../../src/selection-folders/register.ts'
import type { LatestScan } from '../../../src/selection-folders/selection-folders-api.ts'
import type { TagRun } from '../../../src/selection-folders/tag-run-api.ts'
import type { ToastAction } from '../../../src/shared/toast.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent } from 'vue'
import { SelectionFoldersView, useSelectionFolders } from '../../../src/selection-folders/register.ts'
import { useJobs } from '../../../src/shared/jobs.ts'
import { copyFacts, latest, member, noRunCalls, noTagCalls, scanStatus } from './selection-folders-fixtures.ts'

const TAG = 'Selektion/trip-a-2010'
const SEL = '/Photos/Auswahl 2011'

/** The fixture scan with an etag on every photo file; folder 200 holds one selection-only photo and knows where its trip's originals lie. */
function scanned(withLonely = true): LatestScan {
	const scan = latest()
	const withEtag = <T extends { fileId: number }>(one: T) => ({ ...one, etag: `e${one.fileId}` })
	const copies = scan.copies.filter((copy) => withLonely || copy.folderId !== 200).map((copy) => ({ ...copy, members: copy.members.map(withEtag), originals: copy.originals.map((picture) => ({ members: picture.members.map(withEtag) })) }))
	return { ...scan, copies, folders: scan.folders.map((folder) => (folder.folderId === 200 ? { ...folder, originals: ['/Trips/2009 Asia/01-city-a/IMG_1.jpg', '/Trips/2009 Asia/06-city-f/IMG_2.jpg'] } : folder)) }
}

const entry = (folderId: number, fileId: number, action: string, removedAt: number | null = null) => ({ folderId, fileId, tags: action === 'tagged' ? [TAG] : [], action, recordedAt: 1_765_700_000, removedAt })

/** Step 1 tagged the originals of folder 100, with `copies` also its edited and DNG only copy, and, once `resolved`, folder 200; then step 2 trashed copies of both. */
function runOf(resolved = true, copies = false): TagRun {
	return {
		runId: 'run1',
		folders: [100, 200],
		startedAt: 1,
		entries: [...[10, 11, 12, ...(copies ? [3, 13] : [])].map((fileId) => entry(100, fileId, 'tagged')), ...(resolved ? [entry(200, 5, 'tagged'), entry(100, 90, 'trashed'), entry(200, 91, 'trashed')] : [])],
	}
}

interface Toasted { readonly text: string, readonly error: boolean, readonly action: ToastAction | null, readonly details: readonly string[] }

function setup(options: { run?: TagRun, scan?: LatestScan, results?: Record<number, string>, empty?: number[], protectedOriginals?: boolean, folderFails?: unknown, rewritten?: boolean, listed?: Record<string, readonly string[]>, truncated?: boolean } = {}) {
	const moved: MoveRequestFile[][][] = []
	const trashed: number[] = []
	const toasts: Toasted[] = []
	const opened: string[] = []
	const started: number[][] = []
	let reads = 0
	const api: SelectionFoldersApi = {
		photos: async () => Promise.reject(new Error('unused')),
		candidates: async () => [],
		readAhead: async () => null,
		folder: async () => Promise.reject(new Error('unused')),
		latest: async () => {
			reads += 1
			const now = options.scan ?? scanned()
			return started.length === 0 || !options.rewritten ? now : { ...now, copies: now.copies.map((copy) => ({ ...copy, members: copy.members.map((one) => ({ ...one, etag: `n${one.fileId}` })) })) }
		},
		start: async (folderIds) => {
			started.push([...folderIds])
			return scanStatus({ finished: [100, 200] })
		},
		run: async () => Promise.reject(new Error('unused')),
		stop: async () => Promise.reject(new Error('unused')),
		...noRunCalls(),
		savePair: async () => {},
		saveFolder: async () => {},
		tags: noTagCalls(options.run ?? runOf()),
		trash: async () => Promise.reject(new Error('unused')),
		move: async (pictures) => {
			moved.push(pictures.map((files) => [...files]))
			return pictures.map((files): MoveResponseFile[] => files.map((file) => {
				const result = options.results?.[files[0]!.fileId] ?? 'moved'
				return result === 'moved' ? { fileId: file.fileId, result, replaced: false, path: file.path, newFileId: file.fileId + 5000, etag: `n${file.fileId}` } : { fileId: file.fileId, result, replaced: false }
			}))
		},
		trashFolder: async (folderId) => {
			if (options.folderFails !== undefined) {
				return Promise.reject(options.folderFails)
			}
			trashed.push(folderId)
		},
		emptyFolders: async () => options.empty ?? [],
	}
	const seams: TaggingSeams = {
		list: async (path) => ({ truncated: options.truncated ?? false, entries: (options.listed?.[path] ?? []).map((name, at) => ({ fileId: 900 + at, path: `${path}/${name}`, mtime: 1, mime: 'image/jpeg', size: 1, etag: 'e' })) as never }),
		pairing: () => ({ rawExtensions: ['dng'], renderedExtensions: ['jpg'], folderMode: { kind: 'same-folder' } }),
		toast: {
			show: (text, action = null) => toasts.push({ text, error: false, action, details: [] }),
			showError: (text, action = null, details = []) => toasts.push({ text, error: true, action, details }),
		},
		openTrashBin: () => opened.push('trash bin'),
		originalsProtected: () => options.protectedOriginals ?? false,
	}
	return { api, seams, moved, trashed, toasts, opened, started, reads: () => reads }
}

/** A folder tree that offers one folder, `/Trips/Chosen`, to choose. */
const FolderTreeStub = defineComponent({
	emits: ['toggle'],
	template: '<button type="button" @click="$emit(\'toggle\', \'/Trips/Chosen\')">pick</button>',
})

async function mountView(fixture: ReturnType<typeof setup>) {
	const module = useSelectionFolders(useJobs(), async () => [], fixture.api, fixture.seams)
	module.open()
	const wrapper = mount(SelectionFoldersView, { props: { module, listFolders: async () => [] }, global: { stubs: { FolderTree: FolderTreeStub } }, attachTo: document.body })
	await flushPromises()
	return { wrapper, module }
}

const buttonIn = (root: ParentNode, label: string) => [...root.querySelectorAll('button')].find((found) => found.textContent.trim() === label)

afterEach(() => {
	document.body.replaceChildren()
})

describe('the result card', () => {
	// spec: SELFOLDERS-006.1
	it('reads the resolved folders, the counts and the note on selection-only photos, with the links', async () => {
		const { wrapper } = await mountView(setup({ run: runOf(true, true) }))
		const card = wrapper.find('[data-result-card]')

		expect(card.find('[data-result-title]').text()).toBe('Resolved 2 folders')
		expect(card.find('[data-result-facts]').text()).toBe('Tagged 6 photos · moved 2 copies to trash · 5 stayed')
		expect(card.find('[data-result-note]').text()).toBe('1 photo exists only in selection folders. It is tagged and safe where it is. Move it next to the trip\'s other photos?')
		expect(card.find('[data-copies-note]').text()).toBe('2 copies are edited or have only a DNG original. You can move them into their trip folders.')
		expect(wrapper.find('[data-step-hint]').text()).toBe('Next: step 2 moves 2 copies to trash')
		expect(buttonIn(card.element, 'Move into trip folders…')).toBeDefined()
		expect(['Remove these tags', 'Show what stayed', 'Scan again'].map((label) => buttonIn(card.element, label) !== undefined)).toEqual([true, true, true])
	})

	// spec: SELFOLDERS-006.2
	it('offers no move and shows no card before step 2 ended for a folder', async () => {
		const { wrapper } = await mountView(setup({ run: runOf(false) }))

		expect(wrapper.find('[data-result-card]').exists()).toBe(false)
		expect(buttonIn(wrapper.element, 'Move into trip folders…')).toBeUndefined()
	})

	// spec: SELFOLDERS-006.9
	it('offers no move while the admin protects the originals', async () => {
		const { wrapper } = await mountView(setup({ protectedOriginals: true, empty: [200], scan: scanned(false) }))

		expect(wrapper.find('[data-result-card]').exists()).toBe(true)
		expect(buttonIn(wrapper.element, 'Move into trip folders…')).toBeUndefined()
		expect(buttonIn(wrapper.element, 'Remove empty folder…')).toBeUndefined()
	})

	// spec: SELFOLDERS-006.1
	it('narrows the list to the folders with photos that stayed on Show what stayed', async () => {
		const { wrapper } = await mountView(setup({ scan: scanned(false) }))
		expect(wrapper.findAll('[data-folder]')).toHaveLength(2)

		await buttonIn(wrapper.find('[data-result-card]').element, 'Show what stayed')!.click()

		expect(wrapper.findAll('[data-folder]').map((row) => row.attributes('data-folder'))).toEqual(['/Photos/selektion-trip-a-2010'])
	})
})

/** Each confirm of the page: what the fixture needs for it and the button that opens it. */
const BEFORE_CONFIRMS: [string, Parameters<typeof setup>[0], string][] = [
	['move', {}, 'Move into trip folders…'],
	['remove-folder', { empty: [200], scan: scanned(false) }, 'Remove empty folder…'],
	['trash', { run: runOf(true, true) }, '[data-step-trash]'],
]

describe('a pair asked for before a confirm', () => {
	// spec: SELFOLDERS-003.16
	it.each(BEFORE_CONFIRMS)('does not open once the %s confirm is shown', async (_name, options, opener) => {
		let answer!: (entries: never[]) => void
		const fixture = setup(options)
		const { wrapper, module } = await mountView({ ...fixture, api: { ...fixture.api, photos: () => new Promise((resolve) => (answer = resolve)) } })
		await wrapper.find('.folder-list__open').trigger('click')
		await wrapper.find('button.pair-card__open').trigger('click')
		expect(module.viewer.opening.value).not.toBeNull()

		const button = opener.startsWith('[') ? wrapper.find(opener).element as HTMLElement : buttonIn(wrapper.element, opener)!
		button.click()
		await flushPromises()

		expect([document.body.querySelector('[role="dialog"]') !== null, module.viewer.opening.value]).toEqual([true, null])
		answer([])
		await flushPromises()
		expect(module.viewer.shown.value).toBeNull()
	})
})

describe('a folder with nothing to trash', () => {
	// spec: SELFOLDERS-006.10
	it('reaches step 3 right after step 1 and says what stays and why', async () => {
		const lonely = scanned()
		const run = { ...runOf(false), entries: [entry(200, 5, 'tagged')] }
		const { wrapper } = await mountView(setup({ run, scan: { ...lonely, folders: lonely.folders.filter((folder) => folder.folderId === 200), copies: lonely.copies.filter((copy) => copy.folderId === 200) } }))

		expect(wrapper.find('[data-folder-state]').text()).toBe('No copies to trash in this folder · 1 left in folder')
		expect(wrapper.find('[data-nothing-to-trash]').text()).toBe('No copies to trash in this folder. Stay in place: 0 edited exports, 0 copies of DNG-only originals, 1 selection-only photo.')
		expect(wrapper.find('[data-step-hint]').text()).toBe('Next: move 1 photo into trip folders, at the end of the page')
		expect(buttonIn(wrapper.element, 'Move into trip folders…')?.getAttribute('aria-disabled')).toBeNull()
	})
})

describe('the move', () => {
	// spec: SELFOLDERS-006.2
	it('scans again first and sends the etags the files have after step 1 wrote them', async () => {
		const fixture = setup({ rewritten: true })
		const { wrapper } = await mountView(fixture)
		await buttonIn(wrapper.element, 'Move into trip folders…')!.click()
		await buttonIn(document.body, 'Move 1 photo')!.click()
		await flushPromises()

		expect(fixture.moved).toEqual([[[{ fileId: 5, etag: 'n5', path: '/Trips/2009 Asia/IMG_9.jpg' }]]])
	})

	// spec: SELFOLDERS-006.3, SELFOLDERS-006.4, SELFOLDERS-001.10
	it('lists each folder with its count and trip folder, moves nothing on Cancel and the photos with Move', async () => {
		const fixture = setup()
		const { wrapper } = await mountView(fixture)
		await buttonIn(wrapper.element, 'Move into trip folders…')!.click()
		const dialog = document.body

		expect(dialog.querySelector('[role="dialog"]')?.textContent).toContain('Move 1 photo into their trip folders?')
		expect(dialog.querySelector('[data-move-line]')?.textContent).toContain('Photos / Auswahl 2011')
		expect(dialog.querySelector('[data-move-line]')?.textContent).toContain('1 into Trips/2009 Asia')
		expect(buttonIn(dialog, 'Choose another folder…')).toBeDefined()
		await buttonIn(dialog, 'Cancel')!.click()
		expect(fixture.moved).toEqual([])

		await buttonIn(wrapper.element, 'Move into trip folders…')!.click()
		await buttonIn(document.body, 'Move 1 photo')!.click()
		await flushPromises()

		expect(fixture.moved).toEqual([[[{ fileId: 5, etag: 'e5', path: '/Trips/2009 Asia/IMG_9.jpg' }]]])
		expect(fixture.toasts.at(-1)).toMatchObject({ text: 'Moved 1 photo into their trip folders', error: false, action: { label: 'Undo' } })
		expect(fixture.started).toEqual([[100, 200], [100, 200]])
	})

	// spec: SELFOLDERS-006.4
	it('puts the photos back with Undo', async () => {
		const fixture = setup()
		const { wrapper } = await mountView(fixture)
		await buttonIn(wrapper.element, 'Move into trip folders…')!.click()
		await buttonIn(document.body, 'Move 1 photo')!.click()
		await flushPromises()

		fixture.toasts.at(-1)!.action!.run()
		await flushPromises()

		expect(fixture.moved.at(-1)).toEqual([[{ fileId: 5005, etag: 'n5', path: `${SEL}/IMG_9.jpg` }]])
		expect(fixture.toasts.at(-1)).toMatchObject({ text: 'Moved 1 photo back', error: false })
	})

	// spec: SELFOLDERS-006.5
	it('keeps a photo whose name is taken, ends partial with Details and tries it again', async () => {
		const fixture = setup({ results: { 5: 'exists' } })
		const { wrapper } = await mountView(fixture)
		await buttonIn(wrapper.element, 'Move into trip folders…')!.click()
		await buttonIn(document.body, 'Move 1 photo')!.click()
		await flushPromises()

		const toast = fixture.toasts.at(-1)!
		expect(toast).toMatchObject({ error: true, action: { label: 'Try again' } })
		expect(toast.details).toEqual([`${SEL}/IMG_9.jpg: name taken`])
		await wrapper.find('[data-run-details]').trigger('click')
		await flushPromises()
		expect(document.body.querySelector('[data-left-photos]')!.textContent).toContain(`${SEL}/IMG_9.jpg: name taken`)
		toast.action!.run()
		await flushPromises()

		expect(fixture.moved).toHaveLength(2)
	})

	// spec: SELFOLDERS-006.3
	it('asks for a folder where no original was matched and moves that photo only after the choice', async () => {
		const noOriginals = scanned()
		const fixture = setup({ scan: { ...noOriginals, folders: noOriginals.folders.map((folder) => ({ ...folder, originals: [] })), copies: [...noOriginals.copies, copyFacts({ fileId: 6, folderId: 200, members: [{ ...member(6, `${SEL}/IMG_10.jpg`), etag: 'e6' }], rule: null, originals: [] })] }, run: { ...runOf(), entries: [...runOf().entries, entry(200, 6, 'tagged')] } })
		const { wrapper } = await mountView(fixture)
		await buttonIn(wrapper.element, 'Move into trip folders…')!.click()

		expect(document.body.querySelector('[data-move-line]')?.textContent).toContain('Choose a folder')
		expect(buttonIn(document.body, 'Move 0 photos')?.hasAttribute('aria-disabled')).toBe(true)
		await buttonIn(document.body, 'Choose another folder…')!.click()

		expect(document.body.querySelector('[data-move-picker]')).not.toBeNull()
		expect(fixture.moved).toEqual([])
	})

	// spec: SELFOLDERS-006.14
	it('says nothing on taken names while no line has a target, and checks them after the choice', async () => {
		const noOriginals = scanned()
		const { wrapper } = await mountView(setup({ scan: { ...noOriginals, folders: noOriginals.folders.map((folder) => ({ ...folder, originals: [] })) }, listed: { '/Trips/Chosen': ['IMG_9.jpg'] } }))
		await buttonIn(wrapper.element, 'Move into trip folders…')!.click()
		await flushPromises()
		const names = () => document.body.querySelector('[data-move-names]')!.textContent.trim()

		expect(names()).toBe('')
		await buttonIn(document.body, 'Choose another folder…')!.click()
		await flushPromises()
		await buttonIn(document.body, 'pick')!.click()
		await flushPromises()

		expect(names()).toBe('1 name is already taken in the trip folders. That photo stays where it is.')
	})
})

describe('the move of edited and DNG only copies', () => {
	const row = (leadId: number) => document.body.querySelector<HTMLElement>(`[data-move-copy="${leadId}"]`)!
	const tickOf = (selector: string) => document.body.querySelector<HTMLInputElement>(`${selector} input`)!
	const ticks = () => [3, 4].map((leadId) => tickOf(`[data-move-copy="${leadId}"]`).checked)
	const title = () => document.body.querySelector('[role="dialog"] h2')!.textContent.trim()
	const names = () => document.body.querySelector('[data-move-names]')!.textContent.trim()

	/** Opens the confirm of a page whose edited copy 3 and DNG only copy 4 are tagged. */
	async function confirming(options: Parameters<typeof setup>[0] = {}) {
		const fixture = setup({ run: runOf(true, true), ...options })
		const { wrapper } = await mountView(fixture)
		const open = async () => {
			buttonIn(wrapper.element, 'Move into trip folders…')!.click()
			await flushPromises()
		}
		await open()
		return { fixture, wrapper, open }
	}
	const press = async (label: string) => {
		buttonIn(document.body, label)!.click()
		await flushPromises()
	}
	const tick = async (selector: string) => {
		tickOf(selector).click()
		await flushPromises()
	}

	// spec: SELFOLDERS-006.12
	it('lists each copy ticked, with its picture, its name and why it stayed', async () => {
		await confirming()

		expect(title()).toBe('Move 3 photos into their trip folders?')
		expect(ticks()).toEqual([true, true])
		expect(row(3).textContent).toContain('018-IMG_3355.jpg')
		expect(row(3).textContent).toContain('pixels differ')
		expect(row(4).textContent).toContain('019-IMG_3410.jpg')
		expect(row(4).textContent).toContain('the original is only a DNG')
		expect([3, 4].map((leadId) => row(leadId).querySelector('img')?.getAttribute('src')?.includes(`fileId=${leadId}&`))).toEqual([true, true])
	})

	// spec: SELFOLDERS-006.13
	it('follows a tick in the title, the line and the button, moves the ticked photos only and Undo puts them back', async () => {
		const { fixture } = await confirming()

		await tick('[data-move-copy="3"]')
		expect(title()).toBe('Move 2 photos into their trip folders?')
		expect(document.body.querySelector('[data-move-line]')!.textContent).toContain('1 into Photos')
		await press('Move 2 photos')

		expect(fixture.moved.flat().map((files) => files.map((file) => file.path))).toEqual([['/Photos/019-IMG_3410.jpg'], ['/Trips/2009 Asia/IMG_9.jpg']])
		fixture.toasts.at(-1)!.action!.run()
		await flushPromises()
		expect(fixture.moved.at(-1)!.flat().map(({ fileId, path }) => [fileId, path])).toEqual([[5004, '/Photos/selektion-trip-a-2010/019-IMG_3410.jpg'], [5005, `${SEL}/IMG_9.jpg`]])
	})

	// spec: SELFOLDERS-006.13
	it('takes a whole class out and in again with one tick, and starts with every tick set on the next opening', async () => {
		const { open } = await confirming()

		await tick('[data-move-class="edited"]')
		expect(ticks()).toEqual([false, true])
		await tick('[data-move-class="edited"]')
		expect(ticks()).toEqual([true, true])
		await tick('[data-move-copy="4"]')
		await press('Cancel')
		await open()

		expect(ticks()).toEqual([true, true])
	})

	// spec: SELFOLDERS-006.13
	it('blocks the move while nothing is ticked, and the copies can be ticked again', async () => {
		await confirming({ scan: scanned(false) })
		await tick('[data-move-copy="3"]')
		await tick('[data-move-copy="4"]')

		expect(buttonIn(document.body, 'Move 0 photos')?.getAttribute('aria-disabled')).toBe('true')
		await tick('[data-move-copy="4"]')
		expect(buttonIn(document.body, 'Move 1 photo')?.getAttribute('aria-disabled')).toBeNull()
	})

	// spec: SELFOLDERS-006.14
	it('says before the run how many of the ticked photos meet a taken name in the target', async () => {
		await confirming({ listed: { '/Photos': ['018-IMG_3355.jpg'], '/Trips/2009 Asia': ['IMG_9.jpg'] } })

		expect(names()).toBe('2 names are already taken in the trip folders. Those photos stay where they are.')
		await tick('[data-move-copy="3"]')
		expect(names()).toBe('1 name is already taken in the trip folders. That photo stays where it is.')
	})

	// spec: SELFOLDERS-006.14
	it('reads the names again in the folder the user chooses instead', async () => {
		await confirming({ listed: { '/Trips/Chosen': ['018-IMG_3355.jpg', '019-IMG_3410.jpg'] } })
		expect(names()).toBe('No name is taken in the trip folders.')

		await press('Choose another folder…')
		await press('pick')

		expect(document.body.querySelector('[data-move-line]')!.textContent).toContain('2 into Trips/Chosen')
		expect(names()).toBe('2 names are already taken in the trip folders. Those photos stay where they are.')
	})

	// spec: SELFOLDERS-006.14
	it('says it could not check when the listing of a target folder was cut short', async () => {
		await confirming({ truncated: true })

		expect(names()).toBe('Could not check the names in the trip folders. A photo whose name is taken stays where it is.')
	})

	// spec: SELFOLDERS-006.15
	it('keeps the room of the counts with every copy ticked while a tick lowers them', async () => {
		await confirming()
		const reserved = () => [...document.body.querySelectorAll('[role="dialog"] [data-widest]')].map((part) => part.getAttribute('data-widest'))
		const all = ['2 into Photos', '1 into Trips/2009 Asia', 'Move 3 photos']
		expect(reserved()).toEqual(all)

		await tick('[data-move-class="edited"]')
		await tick('[data-move-class="dng-only"]')

		expect(buttonIn(document.body, 'Move 1 photo')).toBeDefined()
		expect(reserved()).toEqual(all)
	})

	// spec: SELFOLDERS-006.5
	it('leaves an edited copy whose name is taken in place and names it in the report', async () => {
		const { fixture } = await confirming({ results: { 3: 'exists' } })
		await press('Move 3 photos')

		expect(fixture.toasts.at(-1)).toMatchObject({ text: 'Moved 2 of 3 photos into their trip folders · 1 stayed', error: true, details: ['/Photos/selektion-trip-a-2010/018-IMG_3355.jpg: name taken'] })
	})
})

describe('the folder states', () => {
	// spec: SELFOLDERS-006.6
	it('reads Resolved with the date and the photos left in the folder', async () => {
		const { wrapper } = await mountView(setup())

		expect(wrapper.find('[data-folder="/Photos/selektion-trip-a-2010"] [data-folder-state]').text()).toBe('Resolved 2025-12-14 · 4 left in folder')
		expect(wrapper.find('[data-folder="/Photos/Auswahl 2011"] [data-folder-state]').text()).toBe('Resolved 2025-12-14 · 1 left in folder')
	})

	// spec: SELFOLDERS-006.6
	it('shows no state while copies wait for a step', async () => {
		const { wrapper } = await mountView(setup({ run: runOf(false) }))

		expect(wrapper.find('[data-folder-state]').exists()).toBe(false)
	})

	// spec: SELFOLDERS-006.7
	it('offers Remove empty folder only for a resolved folder the server says is empty', async () => {
		const { wrapper } = await mountView(setup({ scan: scanned(false), empty: [200] }))

		expect(wrapper.find('[data-folder="/Photos/Auswahl 2011"]').text()).toContain('Remove empty folder…')
		expect(wrapper.find('[data-folder="/Photos/selektion-trip-a-2010"]').text()).not.toContain('Remove empty folder…')
	})

	// spec: SELFOLDERS-006.7
	it('offers nothing for a folder with a hidden file the server does not list as empty', async () => {
		const { wrapper } = await mountView(setup({ scan: scanned(false), empty: [] }))

		expect(buttonIn(wrapper.element, 'Remove empty folder…')).toBeUndefined()
	})
})

describe('Remove empty folder', () => {
	const emptied = (extra: Parameters<typeof setup>[0] = {}) => setup({ scan: scanned(false), empty: [200], ...extra })

	// spec: SELFOLDERS-006.8
	it('asks with Cancel in focus, moves nothing on Cancel and trashes the folder on the red button', async () => {
		const fixture = emptied()
		const { wrapper } = await mountView(fixture)
		await buttonIn(wrapper.element, 'Remove empty folder…')!.click()

		expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain('Move the empty folder Photos/Auswahl 2011 to trash?')
		await buttonIn(document.body, 'Cancel')!.click()
		expect(fixture.trashed).toEqual([])

		await buttonIn(wrapper.element, 'Remove empty folder…')!.click()
		await buttonIn(document.body, 'Move folder to trash')!.click()
		await flushPromises()

		expect(fixture.trashed).toEqual([200])
		expect(fixture.toasts.at(-1)).toMatchObject({ text: 'Moved the folder to trash', error: false, action: { label: 'Open trash bin' } })
		fixture.toasts.at(-1)!.action!.run()
		expect(fixture.opened).toEqual(['trash bin'])
		expect(fixture.reads()).toBeGreaterThan(1)
	})

	// spec: SELFOLDERS-006.8
	it('says the folder is not empty any more on 409 notEmpty and reads the folders again', async () => {
		const fixture = emptied({ folderFails: Object.assign(new Error('409'), { response: { data: { error: 'notEmpty' } } }) })
		const { wrapper } = await mountView(fixture)
		await buttonIn(wrapper.element, 'Remove empty folder…')!.click()
		await buttonIn(document.body, 'Move folder to trash')!.click()
		await flushPromises()

		expect(fixture.toasts.at(-1)).toMatchObject({ text: 'The folder is not empty any more. Nothing was moved.', error: true })
		expect(fixture.reads()).toBeGreaterThan(1)
	})

	// spec: SELFOLDERS-006.8
	it('says it could not move the folder on any other failure', async () => {
		const fixture = emptied({ folderFails: new Error('500') })
		const { wrapper } = await mountView(fixture)
		await buttonIn(wrapper.element, 'Remove empty folder…')!.click()
		await buttonIn(document.body, 'Move folder to trash')!.click()
		await flushPromises()

		expect(fixture.toasts.at(-1)).toMatchObject({ text: 'Could not move the folder to trash. Nothing was moved. Try again.', error: true })
	})
})
