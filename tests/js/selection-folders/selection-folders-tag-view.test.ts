// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SelectionFoldersApi, TaggingSeams } from '../../../src/selection-folders/register.ts'
import type { TagLogEntry, TagRun } from '../../../src/selection-folders/selection-folders-api.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import FolderDetail from '../../../src/selection-folders/components/FolderDetail.vue'
import { SelectionFoldersView, useSelectionFolders } from '../../../src/selection-folders/register.ts'
import { memberPaths } from '../../../src/selection-folders/tag-plan.ts'
import { useJobs } from '../../../src/shared/jobs.ts'
import { latest, latestWithEtags, noRunCalls } from './selection-folders-fixtures.ts'

const TAG = 'Selektion/trip-a-2010'

/** A server that keeps the run log the way the real one does, and sidecars that hold what was written. */
interface Options {
	/** Every tag write fails as changed since it was read. */
	readonly failing?: boolean
	/** Waits before each tag write. */
	readonly gate?: () => Promise<void>
	/** The log endpoint refuses. */
	readonly logFails?: boolean
	/** The files no longer in the user's files. */
	readonly gone?: readonly number[]
}

function setup(initial: TagRun | null = null, { failing = false, gate, logFails = false, gone = [] }: Options = {}) {
	let run: TagRun | null = initial
	const written: string[] = []
	const toasts: string[] = []
	const api: SelectionFoldersApi = {
		candidates: async () => [],
		readAhead: async () => null,
		folder: async () => Promise.reject(new Error('unused')),
		latest: async () => latestWithEtags(),
		start: async () => Promise.reject(new Error('unused')),
		run: async () => Promise.reject(new Error('unused')),
		stop: async () => Promise.reject(new Error('unused')),
		...noRunCalls(),
		savePair: async () => {},
		saveFolder: async () => {},
		startTagRun: async (folders) => {
			run = { runId: 'run1', folders, startedAt: 1, entries: run?.entries ?? [] }
			return { ...run, entries: [] }
		},
		logTagRun: async (_id, items) => {
			if (logFails) {
				throw new Error('down')
			}
			const rows: TagLogEntry[] = items.map((item) => ({ action: 'tagged', ...item, recordedAt: 1, removedAt: null }))
			run = { ...run!, entries: [...run!.entries, ...rows] }
			return { ...run, entries: rows }
		},
		removedTagRun: async (_id, ids, folders) => {
			const off = run!.entries.filter((entry) => ids.includes(entry.fileId) && folders.includes(entry.folderId))
			run = { ...run!, entries: run!.entries.filter((entry) => !off.includes(entry)) }
			return { ...run, entries: off.map((entry) => ({ ...entry, removedAt: 5 })) }
		},
		places: async (ids) => new Map([...memberPaths(latest())].filter(([fileId]) => ids.includes(fileId) && !gone.includes(fileId))),
		latestTagRun: async () => run,
		move: async () => Promise.reject(new Error('unused')),
		trashFolder: async () => Promise.reject(new Error('unused')),
		emptyFolders: async () => [],
		trash: async () => Promise.reject(new Error('unused')),
	}
	const seams: TaggingSeams = {
		sidecars: {
			read: async () => ({ decided: [], tagged: [], rows: new Map() }),
			writeTags: async (pictures, change) => {
				await gate?.()
				written.push(`${pictures.length} +${change.added.join('+')} -${change.removed.join('-')}`)
				return failing ? { written: 0, failed: pictures.map((picture) => ({ path: '/p', picture, reason: 'changed' as const })) } : { written: pictures.length, failed: [] }
			},
		},
		list: async (path) => ({ truncated: false, entries: [...memberPaths(latest())].filter(([, member]) => member.slice(0, member.lastIndexOf('/')) === path).map(([fileId, member]) => ({ fileId, path: member, mtime: 1, mime: 'image/jpeg', size: 1, etag: 'e' })) as never }),
		pairing: () => ({ rawExtensions: ['dng'], renderedExtensions: ['jpg'], folderMode: { kind: 'same-folder' } }),
		writable: () => true,
		toast: { show: (text) => toasts.push(text), showError: (text) => toasts.push(`error: ${text}`) },
	}
	return { api, seams, written, toasts }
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

describe('the step footer and the tag confirm', () => {
	// spec: SELFOLDERS-004.4
	it('shows the stepper, the buttons with their counts and the locked step 2', async () => {
		const { wrapper } = await mountView(setup())

		const footer = wrapper.find('[data-step-footer]')
		expect(footer.text()).toContain('1 Scan')
		expect(footer.text()).toContain('2 Tag originals')
		expect(footer.text()).toContain('3 Trash copies')
		expect(footer.find('[data-step-tag]').text()).toBe('1 · Tag 6 photos')
		expect(footer.find('[data-step-trash]').text()).toBe('2 · Trash 2 copies')
		expect(footer.find('[data-step-trash]').attributes('aria-disabled')).toBe('true')
		expect(footer.find('[data-step-hint]').text()).toBe('Step 2 unlocks when the tags are written.')
	})

	// spec: SELFOLDERS-004.4
	it('opens a confirm with the four lines and writes nothing on Cancel', async () => {
		const fixture = setup()
		const { wrapper } = await mountView(fixture)

		await wrapper.find('[data-step-tag]').trigger('click')
		await flushPromises()

		const dialog = document.body
		expect(dialog.textContent).toContain('Tag 6 photos?')
		expect(dialog.textContent).toContain('Adds Selektion/<trip> to the XMP of')
		expect([...dialog.querySelectorAll('[data-tag-lines] li')].map((line) => line.textContent.trim())).toEqual([
			'2 originals of identical and re-encoded copies',
			'2 originals and edited copies (the copies also get Derivative)',
			'1 originals of DNG-only copies, in their RAW\'s sidecar',
			'1 copies without an original',
		])
		expect(dialog.textContent).toContain('No file moves in this step.')
		buttonIn(dialog, 'Cancel')!.click()
		await flushPromises()

		expect(document.body.textContent).not.toContain('Tag 6 photos?')
		expect(fixture.written).toEqual([])
	})
})

describe('the tag run on the page', () => {
	// spec: SELFOLDERS-004.5, SELFOLDERS-004.7, SELFOLDERS-004.8
	it('tags after the confirm, ends with the line and a toast, fixes the tag and removes the tags again', async () => {
		const fixture = setup()
		const { wrapper } = await mountView(fixture)

		await wrapper.find('[data-step-tag]').trigger('click')
		await flushPromises()
		buttonIn(document.body, 'Tag 6 photos')!.click()
		await flushPromises()

		expect(wrapper.find('[data-tag-run]').text()).toContain('Tagged 6 photos')
		expect(fixture.toasts).toEqual(['Tagged 6 photos'])
		expect(fixture.written.every((line) => line.includes('+Selektion/'))).toBe(true)
		wrapper.findComponent({ name: 'FolderList' }).vm.$emit('open', 100)
		await flushPromises()
		expect(wrapper.findComponent(FolderDetail).find('[data-tag-fixed]').text()).toBe('Remove these tags first to change the tag')

		fixture.written.length = 0
		await wrapper.findAll('button').find((found) => found.text() === 'Remove these tags')!.trigger('click')
		await flushPromises()

		expect(wrapper.find('[data-tag-run]').text()).toContain('Removed the tags from 6 photos')
		expect(fixture.written.every((line) => line.includes(' -Selektion/'))).toBe(true)
		expect(wrapper.findComponent(FolderDetail).find('[data-tag-fixed]').exists()).toBe(false)
	})

	// spec: SELFOLDERS-004.7
	it('offers Remove these tags for the tags of an earlier run after a reload', async () => {
		const entries: TagLogEntry[] = [{ folderId: 100, fileId: 10, tags: [TAG], action: 'tagged', recordedAt: 1, removedAt: null }]
		const { wrapper } = await mountView(setup({ runId: 'run1', folders: [100], startedAt: 1, entries }))

		expect(wrapper.find('[data-tags-written]').text()).toContain('Tagged 1 photo')
		expect(wrapper.find('[data-remove-tags]').attributes('aria-disabled')).toBeUndefined()
	})

	// spec: SELFOLDERS-004.5
	it('says nothing was tagged when the run could not start', async () => {
		const fixture = setup()
		fixture.api = { ...fixture.api, startTagRun: async () => Promise.reject(new Error('down')) } as never
		const { wrapper } = await mountView(fixture)

		await wrapper.find('[data-step-tag]').trigger('click')
		await flushPromises()
		buttonIn(document.body, 'Tag 6 photos')!.click()
		await flushPromises()

		expect(wrapper.find('[data-tag-run]').text()).toContain('Could not tag the photos. Nothing was tagged. Try again.')
		expect(fixture.toasts).toEqual(['error: Could not tag the photos. Nothing was tagged. Try again.'])
	})
})

describe('the ends of a run on the page', () => {
	async function tagged(fixture: ReturnType<typeof setup>) {
		const mounted = await mountView(fixture)
		await mounted.wrapper.find('[data-step-tag]').trigger('click')
		await flushPromises()
		buttonIn(document.body, 'Tag 6 photos')!.click()
		await flushPromises()
		return mounted
	}

	// spec: SELFOLDERS-004.5, SELFOLDERS-004.9
	it('ends partial with an error toast, lists each failed file with its reason under Details and retries', async () => {
		const fixture = setup(null, { failing: true })
		const { wrapper } = await tagged(fixture)

		expect(wrapper.find('[data-tag-run]').text()).toContain('Tagged 0 photos · 6 failed')
		expect(fixture.toasts).toEqual(['error: Tagged 0 photos · 6 failed'])
		expect(document.body.querySelector('[data-left-photos]')).toBeNull()

		await wrapper.find('[data-run-details]').trigger('click')
		await flushPromises()
		expect(document.body.querySelectorAll('[data-left-photos] li')).toHaveLength(6)
		expect(document.body.querySelector('[data-left-photos]')!.textContent).toContain('changed since it was read')

		buttonIn(document.body, 'Try failed files again')!.click()
		await flushPromises()
		expect(fixture.toasts).toHaveLength(2)
	})

	// spec: SELFOLDERS-004.5
	it('shows the running line with Stop while a chunk is in flight', async () => {
		let release = () => {}
		const fixture = setup(null, { gate: () => new Promise<void>((resolve) => {
			release = resolve
		}) })
		const { wrapper } = await mountView(fixture)
		await wrapper.find('[data-step-tag]').trigger('click')
		await flushPromises()
		buttonIn(document.body, 'Tag 6 photos')!.click()
		await flushPromises()

		expect(wrapper.find('[data-tag-run]').text()).toContain('Tagging 0 of 6 photos…')
		expect(wrapper.find('[data-step-tag]').attributes('aria-disabled')).toBe('true')
		await wrapper.findAll('button').find((found) => found.text() === 'Stop')!.trigger('click')
		for (let group = 0; group < 3; group++) {
			release()
			await flushPromises()
		}

		expect(wrapper.find('[data-tag-run]').text()).toContain('Tagged 6 photos')
	})

	// spec: SELFOLDERS-004.9
	it('names a photo that is gone with Scan again, and offers no retry that cannot succeed', async () => {
		const { wrapper } = await tagged(setup(null, { gone: [10] }))

		expect(wrapper.find('[data-tag-run]').text()).toContain('Tagged 5 photos · 1 failed')
		await wrapper.find('[data-run-details]').trigger('click')
		await flushPromises()

		expect(document.body.querySelector('[data-left-photos]')!.textContent.trim()).toBe('/Photos/01-city-a/IMG_3107.jpg: no longer in your files; scan again')
		expect(buttonIn(document.body, 'Try failed files again')).toBeUndefined()
		expect(document.body.querySelector('[role="dialog"]')!.textContent).toContain('Scan again')
	})

	// spec: SELFOLDERS-005.1, SELFOLDERS-005.13
	it('unlocks step 2 with every copy after step 1, after a second press, and without only the copy of a gone original', async () => {
		const { wrapper } = await tagged(setup())
		expect(wrapper.find('[data-step-hint]').text()).toBe('Next: step 2 moves 2 copies to trash')

		await wrapper.find('[data-step-tag]').trigger('click')
		await flushPromises()
		buttonIn(document.body, 'Tag 6 photos')!.click()
		await flushPromises()

		expect(wrapper.find('[data-step-trash]').text()).toBe('2 · Trash 2 copies')
		expect(wrapper.find('[data-step-trash]').attributes('aria-disabled')).toBeUndefined()
		wrapper.unmount()

		const partial = await tagged(setup(null, { gone: [10] }))
		expect(partial.wrapper.find('[data-step-trash]').text()).toBe('2 · Trash 1 copy')
		expect(partial.wrapper.find('[data-step-trash]').attributes('aria-disabled')).toBeUndefined()
	})

	// spec: SELFOLDERS-004.7
	it('does nothing for Remove these tags without a run, and tells nothing without the seams', async () => {
		const fixture = setup()
		const module = useSelectionFolders(useJobs(), async () => [], fixture.api, null)

		await module.untag()
		await module.tag([{ folderId: 100, fileId: 10, path: '/Photos/a.jpg', tags: [TAG] }], [100])

		expect(module.tagging.status.value).toBe('failed')
		expect(fixture.toasts).toEqual([])
	})

	// spec: SELFOLDERS-004.5
	it('ends failed with an error toast when the log cannot be written', async () => {
		const fixture = setup(null, { logFails: true })
		const { wrapper } = await tagged(fixture)

		expect(wrapper.find('[data-tag-run]').text()).toContain('Could not tag the photos. Nothing was tagged. Try again.')
		expect(fixture.toasts[0]).toMatch(/^error: /)
	})
})
