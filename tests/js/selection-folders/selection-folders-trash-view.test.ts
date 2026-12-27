// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SelectionFoldersApi, TaggingSeams } from '../../../src/selection-folders/register.ts'
import type { TagRun, TrashAnswer, TrashRequestPair } from '../../../src/selection-folders/selection-folders-api.ts'
import type { ToastAction } from '../../../src/shared/toast.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { SelectionFoldersView, useSelectionFolders } from '../../../src/selection-folders/register.ts'
import { useJobs } from '../../../src/shared/jobs.ts'
import { latestWithEtags, noRunCalls } from './selection-folders-fixtures.ts'

const TAG = 'Selektion/trip-a-2010'

/** Step 1 ended over both folders, the originals 10 and 11 tagged. */
const TAGGED: TagRun = { runId: 'run1', folders: [100, 200], startedAt: 1, entries: [10, 11, 12, 3, 13, 5].map((fileId) => ({ folderId: fileId === 5 ? 200 : 100, fileId, tags: [TAG], action: 'tagged', recordedAt: 2, removedAt: null })) }

interface Toasted { readonly text: string, readonly error: boolean, readonly action: ToastAction | null, readonly details: readonly string[] }

function setup(run: TagRun | null, results: Record<number, string> = {}, protectedOriginals = false) {
	const sent: TrashRequestPair[][] = []
	const toasts: Toasted[] = []
	const opened: string[] = []
	let reads = 0
	const api: SelectionFoldersApi = {
		candidates: async () => [],
		readAhead: async () => null,
		folder: async () => Promise.reject(new Error('unused')),
		latest: async () => {
			reads += 1
			return latestWithEtags()
		},
		start: async () => Promise.reject(new Error('unused')),
		run: async () => Promise.reject(new Error('unused')),
		stop: async () => Promise.reject(new Error('unused')),
		...noRunCalls(),
		savePair: async () => {},
		saveFolder: async () => {},
		startTagRun: async () => Promise.reject(new Error('unused')),
		logTagRun: async () => Promise.reject(new Error('unused')),
		removedTagRun: async () => Promise.reject(new Error('unused')),
		latestTagRun: async () => run,
		places: async () => Promise.reject(new Error('unused')),
		move: async () => Promise.reject(new Error('unused')),
		trashFolder: async () => Promise.reject(new Error('unused')),
		emptyFolders: async () => [],
		trash: async (pairs): Promise<TrashAnswer> => {
			sent.push([...pairs])
			return { pairs: pairs.map((pair) => pair.copy.map((file) => ({ fileId: file.fileId, result: results[pair.copy[0]!.fileId] ?? 'trashed' }))), freed: 2_621_440 }
		},
	}
	const seams: TaggingSeams = {
		sidecars: { read: async () => Promise.reject(new Error('unused')), writeTags: async () => Promise.reject(new Error('unused')) },
		list: async () => ({ entries: [], truncated: false }),
		pairing: () => ({ rawExtensions: ['dng'], renderedExtensions: ['jpg'], folderMode: { kind: 'same-folder' } }),
		writable: () => true,
		toast: {
			show: (text, action = null) => toasts.push({ text, error: false, action, details: [] }),
			showError: (text, action = null, details = []) => toasts.push({ text, error: true, action, details }),
		},
		openTrashBin: () => opened.push('trash bin'),
		originalsProtected: () => protectedOriginals,
	}
	return { api, seams, sent, toasts, opened, reads: () => reads }
}

async function mountView(fixture: ReturnType<typeof setup>) {
	const module = useSelectionFolders(useJobs(), async () => [], fixture.api, fixture.seams)
	module.open()
	const wrapper = mount(SelectionFoldersView, { props: { module, listFolders: async () => [] }, attachTo: document.body })
	await flushPromises()
	return { wrapper, module }
}

const buttonIn = (root: ParentNode, label: string) => [...root.querySelectorAll('button')].find((found) => found.textContent.trim() === label)

afterEach(() => {
	document.body.replaceChildren()
})

describe('step 2 in the footer', () => {
	// spec: SELFOLDERS-005.1
	it('stays locked with its reason before step 1 and unlocks with the logged copies after it', async () => {
		const locked = await mountView(setup(null))
		expect(locked.wrapper.find('[data-step-trash]').attributes('aria-disabled')).toBe('true')
		expect(locked.wrapper.find('[data-step-hint]').text()).toBe('Step 2 unlocks when the tags are written.')
		locked.wrapper.unmount()

		const { wrapper } = await mountView(setup(TAGGED))
		expect(wrapper.find('[data-step-trash]').attributes('aria-disabled')).toBeUndefined()
		expect(wrapper.find('[data-step-trash]').text()).toBe('2 · Trash 2 copies')
		expect(wrapper.find('[data-step-hint]').text()).toBe('Next: step 2 moves 2 copies to trash')
	})

	// spec: SELFOLDERS-001.7
	it.each([['before step 1', null], ['with verified copies after step 1', TAGGED]])('shows the admin\'s switch in place of the button and names no next step %s', async (_, run) => {
		const { wrapper } = await mountView(setup(run, {}, true))

		expect(wrapper.find('[data-step-tag]').text()).toBe('1 · Tag 6 photos')
		expect(wrapper.find('[data-step-hint]').text()).toBe('')

		expect(wrapper.find('[data-step-trash]').exists()).toBe(false)
		expect(wrapper.find('[data-step-protected]').text()).toBe('Moving and removing is switched off by your admin')
	})
})

describe('the trash confirm and run', () => {
	// spec: SELFOLDERS-005.3
	it('lists the counts per class and what stays, focuses Cancel and moves nothing on Cancel', async () => {
		const fixture = setup(TAGGED)
		const { wrapper } = await mountView(fixture)

		await wrapper.find('[data-step-trash]').trigger('click')
		await flushPromises()

		const body = document.body
		expect(body.textContent).toContain('Move 2 copies to trash?')
		expect([...body.querySelectorAll('[data-trash-lines] li')].map((line) => line.textContent.trim())).toEqual(['identical copies 1', 're-encoded copies 1'])
		expect(body.textContent).toContain('Stay in place: 1 edited export, 1 copy of DNG-only originals, 1 selection-only photo.')
		expect(body.textContent).toContain('Each original is checked again just before its copy moves; a changed or missing original keeps its copy. The trash bin can restore every copy to its folder.')
		expect(document.activeElement?.textContent.trim()).toBe('Cancel')
		buttonIn(body, 'Cancel')!.click()
		await flushPromises()

		expect(body.textContent).not.toContain('Move 2 copies to trash?')
		expect(fixture.sent).toEqual([])
	})

	// spec: SELFOLDERS-005.4, SELFOLDERS-005.11
	it('moves the copies after the confirm and ends with the bytes freed and Open trash bin, no Undo', async () => {
		const fixture = setup(TAGGED)
		const { wrapper } = await mountView(fixture)
		const readsBefore = fixture.reads()

		await wrapper.find('[data-step-trash]').trigger('click')
		await flushPromises()
		buttonIn(document.body, 'Move 2 copies to trash')!.click()
		await flushPromises()

		expect(fixture.sent).toEqual([[
			{ copy: [{ fileId: 1, etag: 'e1' }], original: { fileId: 10, etag: 'e10' } },
			{ copy: [{ fileId: 2, etag: 'e2' }], original: { fileId: 11, etag: 'e11' } },
		]])
		expect(fixture.toasts).toHaveLength(1)
		expect(fixture.toasts[0]).toMatchObject({ text: 'Moved 2 photos to trash · 2.5 MB freed', error: false })
		expect(fixture.toasts[0]!.action?.label).toBe('Open trash bin')
		fixture.toasts[0]!.action!.run()
		expect(fixture.opened).toEqual(['trash bin'])
		expect(fixture.reads()).toBeGreaterThan(readsBefore)
		expect(wrapper.find('[data-trash-run]').text()).toContain('Moved 2 photos to trash')
	})

	// spec: SELFOLDERS-005.5, SELFOLDERS-005.11
	it('ends partial with an error toast that stays, Details naming each kept copy and Scan again', async () => {
		const fixture = setup(TAGGED, { 2: 'originalChanged' })
		const { wrapper } = await mountView(fixture)

		await wrapper.find('[data-step-trash]').trigger('click')
		await flushPromises()
		buttonIn(document.body, 'Move 2 copies to trash')!.click()
		await flushPromises()

		const toast = fixture.toasts[0]!
		expect(toast).toMatchObject({ text: 'Moved 1 photo to trash · kept 1 copy: their original changed since the scan', error: true })
		expect(toast.details).toEqual(['/Photos/selektion-trip-a-2010/017-IMG_3111.jpg: its original changed since the scan'])
		expect(toast.action?.label).toBe('Scan again')
		await wrapper.find('[data-trash-run]').findAll('button').find((button) => button.text() === 'Details')!.trigger('click')
		await flushPromises()
		expect(document.body.querySelector('[data-left-photos]')!.textContent).toContain('017-IMG_3111.jpg: its original changed since the scan')
		expect(buttonIn(document.body.querySelector('[role="dialog"]')!, 'Scan again')).toBeDefined()
	})
})
