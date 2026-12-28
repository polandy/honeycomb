// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { OrphanedSidecar, OrphanedSidecarResult, OrphanedTrashJob } from '../../../src/logic/orphaned-sidecars.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import FolderTree from '../../../src/components/FolderTree.vue'
import OrphanedSidecarsView from '../../../src/components/OrphanedSidecarsView.vue'
import { useOrphanedSidecars } from '../../../src/trash/orphaned-sidecars-run.ts'
import { fakeStorage } from '../app-cull.ts'
import { fakeOrphanedJob } from '../orphaned-job-fake.ts'

/** A promise settled by hand, so a test holds a request in flight. */
function gate<T>() {
	let settle!: (value: T) => void
	const promise = new Promise<T>((resolve) => {
		settle = resolve
	})
	return { promise, settle }
}

vi.mock('../../../src/shared/logger.ts', () => ({ logger: { error: vi.fn(), warn: vi.fn() } }))

const sidecar = (fileId: number, path: string, size: number): OrphanedSidecar => ({ fileId, etag: `etag-${fileId}`, path, size })

/** Seams with two pages: two orphans in `/Photos`, one in `/Photos/2024`; the server job answers each sidecar from `answers`, else `trashed`. */
function seams(stored: Record<string, string> = {}) {
	const answers = new Map<number, OrphanedSidecarResult>([[2, 'notOrphaned']])
	return {
		scan: vi.fn(async (_path: string, after: string) => (after === ''
			? { sidecars: [sidecar(1, '/Photos/a.xmp', 1024), sidecar(2, '/Photos/b.CR2.xmp', 1024)], nextCursor: '/' }
			: { sidecars: [sidecar(3, '/Photos/2024/c.xmp', 2048)], nextCursor: null })),
		...fakeOrphanedJob((fileId) => answers.get(fileId) ?? 'trashed'),
		answers,
		wait: vi.fn(async () => {}),
		storage: fakeStorage(stored),
	}
}

function mountView(fake = seams(), roots: string[] = [], protectedOriginals = false) {
	const run = useOrphanedSidecars(fake)
	const wrapper = mount(OrphanedSidecarsView, { props: { run, listFolders: async () => [], roots, protectedOriginals } })
	return { wrapper, run, fake }
}

type Mounted = ReturnType<typeof mountView>
const button = (wrapper: Mounted['wrapper'], label: string) => wrapper.findAll('button, a').find((each) => each.text() === label)

async function scanIn(wrapper: Mounted['wrapper'], path = '/Photos') {
	await wrapper.findComponent(FolderTree).vm.$emit('toggle', path)
	await button(wrapper, 'Find orphaned sidecars')!.trigger('click')
	await flushPromises()
}

describe('OrphanedSidecarsView', () => {
	// spec: DELETE-002.48
	it.each([
		[false, 'Finds sidecars whose photo or video is no longer in their folder. Nothing moves until you confirm; the trash bin can restore them.'],
		[true, 'Finds sidecars whose photo or video is no longer in their folder.'],
	])('promises the trash bin in its introduction only while originals are not protected (%s)', (protectedOriginals, intro) => {
		const { wrapper } = mountView(seams(), [], protectedOriginals)

		expect(wrapper.find('.orphaned-sidecars__intro').text()).toBe(intro)
	})

	// spec: XMP-009.18
	it('does not offer the move while the admin protects the originals, and says why', async () => {
		const { wrapper } = mountView(seams(), [], true)

		await scanIn(wrapper)

		expect(wrapper.text()).toContain('3 orphaned sidecars, 4 kB')
		expect(wrapper.findAll('button').some((each) => each.text().startsWith('Move'))).toBe(false)
		expect(wrapper.text()).toContain('Deleting and moving is turned off by the administrator.')
	})

	// spec: XMP-009.18
	it('offers the move while the originals are not protected', async () => {
		const { wrapper } = mountView()

		await scanIn(wrapper)

		expect(button(wrapper, 'Move 3 sidecars to trash')).toBeDefined()
		expect(wrapper.text()).not.toContain('turned off by the administrator')
	})

	// spec: XMP-009.11
	it('lists the orphans of a chosen folder by folder with count and size, and the total', async () => {
		const { wrapper, fake } = mountView()
		expect(button(wrapper, 'Find orphaned sidecars')!.attributes('aria-disabled')).toBe('true')

		await scanIn(wrapper)

		expect(fake.scan).toHaveBeenCalledWith('/Photos', '')
		const folders = wrapper.findAll('.orphaned-sidecars__folder')
		expect(folders.map((folder) => folder.find('summary').text())).toEqual(['/Photos – 2 sidecars, 2 kB', '/Photos/2024 – 1 sidecar, 2 kB'])
		expect(folders[0]!.findAll('li').map((item) => item.text())).toEqual(['a.xmp – 1 kB', 'b.CR2.xmp – 1 kB'])
	})

	// spec: XMP-009.11
	it('scans the whole library from the user\'s folder and says when none is found', async () => {
		const fake = seams()
		fake.scan.mockImplementation(async () => ({ sidecars: [], nextCursor: null }))
		const { wrapper } = mountView(fake)

		await button(wrapper, 'Whole library')!.trigger('click')
		await button(wrapper, 'Find orphaned sidecars')!.trigger('click')
		await flushPromises()

		expect(fake.scan).toHaveBeenCalledWith('/', '')
		expect(wrapper.text()).toContain('No orphaned sidecars found.')
	})

	// spec: XMP-009.20
	it('shows the scan as a bar without a total, with found, size, folders and the current folder, Pause and Stop', async () => {
		const fake = seams()
		fake.scan.mockImplementationOnce(async () => ({ sidecars: [sidecar(1, '/Photos/a.xmp', 1024)], nextCursor: '/2024' }))
		fake.scan.mockImplementationOnce(() => new Promise(() => {}))
		const { wrapper } = mountView(fake)

		await scanIn(wrapper)

		expect(wrapper.find('[role="progressbar"]').attributes('aria-valuenow')).toBeUndefined()
		expect(wrapper.text()).toContain('Looking… 1 found so far')
		expect(wrapper.text()).toContain('1 kB')
		expect(wrapper.text()).toContain('/2024')
		expect(button(wrapper, 'Pause')).toBeDefined()
		expect(button(wrapper, 'Stop')).toBeDefined()
		expect(wrapper.text()).toContain('Locked while a job is running')
		expect(button(wrapper, 'Find orphaned sidecars')).toBeUndefined()
	})

	// spec: XMP-009.21
	it('pauses the scan, resumes it and stops it into a list it keeps', async () => {
		const fake = seams()
		const held = gate<void>()
		const page = fake.scan.getMockImplementation()!
		fake.scan.mockImplementationOnce(async (path, cursor) => {
			await held.promise
			return page(path, cursor)
		})
		const { wrapper, run } = mountView(fake)
		await wrapper.findComponent(FolderTree).vm.$emit('toggle', '/Photos')
		void run.scan('/Photos')
		await wrapper.vm.$nextTick()
		await button(wrapper, 'Pause')!.trigger('click')
		held.settle()
		await flushPromises()

		expect(run.status.value).toBe('paused')
		await button(wrapper, 'Resume')!.trigger('click')
		await flushPromises()
		expect(run.status.value).toBe('done')
		expect(wrapper.text()).toContain('3 orphaned sidecars, 4 kB')
	})

	// spec: XMP-009.20, XMP-009.26
	it('turns the move button busy at the click, counts "0 of 3" in the same frame and says the move goes on without the page', async () => {
		const fake = seams()
		fake.startJob.mockImplementation(() => new Promise(() => {}))
		const { wrapper } = mountView(fake)
		await scanIn(wrapper)

		await button(wrapper, 'Move 3 sidecars to trash')!.trigger('click')

		expect(wrapper.text()).toContain('0 of 3 sidecars moved')
		expect(wrapper.find('[aria-busy="true"]').text()).toBe('Moving to trash…')
		expect(button(wrapper, 'Stop')).toBeDefined()
		expect(button(wrapper, 'Pause')).toBeUndefined()
		expect(wrapper.text()).toContain('Locked while a job is running')
		expect(wrapper.find('.orphaned-sidecars__server-job').text()).toBe('The move runs on the server: you can close honeycomb, it goes on and its report waits here.')
	})

	// spec: XMP-009.10
	it('moves nothing until the user confirms, and a new folder drops the list', async () => {
		const { wrapper, fake } = mountView()

		await scanIn(wrapper)
		await wrapper.findComponent(FolderTree).vm.$emit('toggle', '/Other')
		await flushPromises()

		expect(button(wrapper, 'Move 3 sidecars to trash')).toBeUndefined()
		expect(wrapper.findAll('.orphaned-sidecars__folder')).toHaveLength(0)
		expect(fake.startJob).not.toHaveBeenCalled()
	})

	// spec: XMP-009.22
	it('ends partly done with the moved and the skipped with their reason, a Retry for the ones that can move now and the trash bin', async () => {
		const fake = seams()
		fake.answers.set(3, 'locked')
		const { wrapper } = mountView(fake)
		await scanIn(wrapper)

		await button(wrapper, 'Move 3 sidecars to trash')!.trigger('click')
		await flushPromises()

		expect(wrapper.text()).toContain('Moved 1 sidecar to trash · 1 kB freed · 2 failed')
		expect(wrapper.find('.orphaned-sidecars__skipped').text()).toContain('/Photos/b.CR2.xmp – A photo or video it belongs to is in its folder now')
		expect(button(wrapper, 'Retry')).toBeDefined()
		expect(wrapper.findAll('a').find((each) => each.text() === 'Open trash bin')!.attributes('href')).toContain('/apps/files/trashbin')
		expect(wrapper.text()).not.toContain('Undo')
		expect(wrapper.find('.orphaned-sidecars__server-job').exists()).toBe(false)
	})

	// spec: XMP-009.22
	it('ends done with the moved count and the freed size, and offers no Retry', async () => {
		const fake = seams()
		fake.answers.clear()
		const { wrapper } = mountView(fake)
		await scanIn(wrapper)

		await button(wrapper, 'Move 3 sidecars to trash')!.trigger('click')
		await flushPromises()

		expect(wrapper.text()).toContain('Moved 3 sidecars to trash · 4 kB freed')
		expect(button(wrapper, 'Retry')).toBeUndefined()
		expect(button(wrapper, 'Open trash bin')).toBeDefined()
	})

	// spec: XMP-009.22, XMP-009.23
	it('ends stopped with what moved of the total and moves the rest with Retry as a new job', async () => {
		const fake = seams()
		fake.answers.clear()
		const list = Array.from({ length: 100 }, (_, index) => sidecar(index + 1, `/Photos/s${index}.xmp`, 10))
		fake.scan.mockImplementation(async () => ({ sidecars: list, nextCursor: null }))
		let release!: (job: OrphanedTrashJob | null) => void
		fake.runJob.mockImplementationOnce(() => new Promise((resolve) => {
			release = resolve
		}))
		const { wrapper } = mountView(fake)
		await scanIn(wrapper)
		await button(wrapper, 'Move 100 sidecars to trash')!.trigger('click')
		await flushPromises()

		await button(wrapper, 'Stop')!.trigger('click')
		expect(wrapper.text()).toContain('Stopping…')
		list.slice(0, 25).forEach(({ fileId }) => fake.server.answers.set(fileId, 'trashed'))
		release(await fake.jobStatus())
		await flushPromises()

		expect(wrapper.text()).toContain('Stopped: moved 25 of 100 sidecars to trash')
		await button(wrapper, 'Retry')!.trigger('click')
		await flushPromises()
		expect(fake.startJob.mock.calls.at(-1)![1]).toHaveLength(75)
		expect(wrapper.text()).toContain('Moved 75 sidecars to trash')
	})

	// spec: XMP-009.22
	it('says nothing was moved when the server refused the start, and offers Retry', async () => {
		const fake = seams()
		fake.startJob.mockRejectedValueOnce(new Error('offline'))
		const { wrapper } = mountView(fake)
		await scanIn(wrapper)

		await button(wrapper, 'Move 3 sidecars to trash')!.trigger('click')
		await flushPromises()

		expect(wrapper.text()).toContain('Could not move the sidecars to trash. Nothing was moved. Try again.')
		expect(wrapper.text()).toContain('No answer in time: it may have run on the server')
		expect(button(wrapper, 'Retry')).toBeDefined()
		expect(wrapper.find('.orphaned-sidecars__skipped').exists()).toBe(false)
	})

	// spec: XMP-009.26
	it('takes the job up again with Retry after two run requests went unanswered', async () => {
		const fake = seams()
		fake.answers.clear()
		fake.runJob.mockRejectedValueOnce(new Error('offline'))
		fake.runJob.mockRejectedValueOnce(new Error('offline'))
		const { wrapper } = mountView(fake)
		await scanIn(wrapper)
		await button(wrapper, 'Move 3 sidecars to trash')!.trigger('click')
		await flushPromises()
		expect(wrapper.text()).toContain('No answer in time: it may have run on the server')

		await button(wrapper, 'Retry')!.trigger('click')
		await flushPromises()

		expect(fake.startJob).toHaveBeenCalledTimes(1)
		expect(wrapper.text()).toContain('Moved 3 sidecars to trash')
	})

	// spec: XMP-009.11
	it('says when the scan failed, and offers to try again', async () => {
		const fake = seams()
		fake.scan.mockRejectedValueOnce(new Error('offline'))
		const { wrapper } = mountView(fake)

		await scanIn(wrapper)

		expect(wrapper.text()).toContain('Could not look for orphaned sidecars. Nothing was found. Try again.')
		expect(button(wrapper, 'Find orphaned sidecars')).toBeDefined()
	})

	// spec: XMP-009.22
	it('offers the scan a reload cut off to resume, and goes on from there', async () => {
		const stored: Record<string, string> = {}
		const first = seams(stored)
		first.scan.mockImplementationOnce(async () => ({ sidecars: [sidecar(1, '/Photos/a.xmp', 1024)], nextCursor: '/' }))
		first.scan.mockImplementationOnce(() => new Promise(() => {}))
		void useOrphanedSidecars(first).scan('/Photos')
		await flushPromises()
		const after = seams(stored)
		const { wrapper } = mountView(after)

		expect(wrapper.text()).toContain('The last scan stopped when honeycomb was left, with 1 found in /Photos.')
		await button(wrapper, 'Resume scan')!.trigger('click')
		await flushPromises()

		expect(after.scan).toHaveBeenCalledWith('/Photos', '/')
		expect(wrapper.text()).toContain('2 orphaned sidecars')
	})

	// spec: SETTINGS-001.37
	it('lists only the folders of the library roots and every folder while none is set', async () => {
		const folders = ['/Photos', '/Docs'].map((path) => ({ name: path.slice(1), path, hasSubfolders: false, pictures: null, picturesBelow: null, picturesBelowApproximate: false, orphanedSidecars: null, orphanedSidecarsBelow: null }))
		const listed = async (roots: string[]) => {
			const wrapper = mount(OrphanedSidecarsView, { props: { run: useOrphanedSidecars(seams()), listFolders: async () => folders, roots } })
			return (await wrapper.findComponent(FolderTree).props('listFolders')!('/')).map((each: { path: string }) => each.path)
		}

		expect(await listed(['/Photos'])).toEqual(['/Photos'])
		expect(await listed([])).toEqual(['/Photos', '/Docs'])
		expect(button(mountView(undefined, ['/Photos']).wrapper, 'Whole library')!.attributes('aria-disabled')).toBe('true')
	})

	// spec: SETTINGS-001.37
	it('chooses the one library root at once, so the scan starts, and names it', () => {
		const { wrapper } = mountView(undefined, ['/Photos'])

		expect(wrapper.findComponent(FolderTree).props('ticked')).toEqual(['/Photos'])
		expect(wrapper.text()).toContain('Folder: /Photos')
		expect(button(wrapper, 'Find orphaned sidecars')!.attributes('aria-disabled')).toBeUndefined()
		expect(button(mountView(undefined, ['/Photos', '/Archive']).wrapper, 'Find orphaned sidecars')!.attributes('aria-disabled')).toBe('true')
	})

	// spec: XMP-009.10
	it('keeps the chosen folder when its row is clicked again, so Find stays enabled', async () => {
		const { wrapper } = mountView(undefined, ['/Photos'])

		await wrapper.findComponent(FolderTree).vm.$emit('toggle', '/Photos')

		expect(wrapper.findComponent(FolderTree).props('ticked')).toEqual(['/Photos'])
		expect(button(wrapper, 'Find orphaned sidecars')!.attributes('aria-disabled')).toBeUndefined()
	})

	// spec: APP-001.34
	it('goes back to the cull and keeps the job going', async () => {
		const { wrapper } = mountView()

		await button(wrapper, 'Back to the cull')!.trigger('click')

		expect(wrapper.emitted('back')).toHaveLength(1)
	})
})
