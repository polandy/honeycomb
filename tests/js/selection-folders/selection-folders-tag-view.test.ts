// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SelectionFoldersApi, TaggingSeams } from '../../../src/selection-folders/register.ts'
import type { TagLogEntry, TagRun } from '../../../src/selection-folders/selection-folders-api.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import FolderDetail from '../../../src/selection-folders/components/FolderDetail.vue'
import { SelectionFoldersView, useSelectionFolders } from '../../../src/selection-folders/register.ts'
import { memberPaths } from '../../../src/selection-folders/tag-plan.ts'
import { useJobs } from '../../../src/shared/jobs.ts'
import { latest } from './selection-folders-fixtures.ts'

const TAG = 'Selektion/trip-a-2010'

/** A server that keeps the run log the way the real one does, and sidecars that hold what was written. */
function setup(initial: TagRun | null = null) {
	let run: TagRun | null = initial
	const written: string[] = []
	const toasts: string[] = []
	const api: SelectionFoldersApi = {
		candidates: async () => [],
		folder: async () => Promise.reject(new Error('unused')),
		latest: async () => latest(),
		start: async () => Promise.reject(new Error('unused')),
		run: async () => Promise.reject(new Error('unused')),
		stop: async () => Promise.reject(new Error('unused')),
		savePair: async () => {},
		saveFolder: async () => {},
		startTagRun: async (folders) => (run = { runId: 'run1', folders, startedAt: 1, entries: [] }),
		logTagRun: async (_id, items) => {
			const entries: TagLogEntry[] = [...(run?.entries ?? []), ...items.map((item) => ({ ...item, action: 'tagged', recordedAt: 1, removedAt: null }))]
			return (run = { ...run!, entries })
		},
		removedTagRun: async (_id, ids) => (run = { ...run!, entries: run!.entries.map((entry) => (ids.includes(entry.fileId) ? { ...entry, removedAt: 5 } : entry)) }),
		latestTagRun: async () => run,
	}
	const seams: TaggingSeams = {
		sidecars: {
			read: async () => ({ decided: [], tagged: [], rows: new Map() }),
			writeTags: async (pictures, change) => {
				written.push(`${pictures.length} +${change.added.join('+')} -${change.removed.join('-')}`)
				return { written: pictures.length, failed: [] }
			},
		},
		list: async (path) => [...memberPaths(latest())].filter(([, member]) => member.slice(0, member.lastIndexOf('/')) === path).map(([fileId, member]) => ({ fileId, path: member, mtime: 1, mime: 'image/jpeg', size: 1, etag: 'e' })) as never,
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
		expect(footer.find('[data-step-trash]').attributes('disabled')).toBeDefined()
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
		expect(wrapper.find('[data-tags-written]').text()).toContain('Remove these tags')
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
