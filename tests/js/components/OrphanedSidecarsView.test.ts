// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { OrphanedSidecar, OrphanedSidecarAnswer } from '../../../src/logic/orphaned-sidecars.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import FolderTree from '../../../src/components/FolderTree.vue'
import OrphanedSidecarsView from '../../../src/components/OrphanedSidecarsView.vue'
import { useOrphanedSidecars } from '../../../src/trash/orphaned-sidecars-run.ts'
import { fakeStorage } from '../app-cull.ts'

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

/** Seams with two pages: two orphans in `/Photos`, one in `/Photos/2024`; the trash skips file 2. */
function seams(stored: Record<string, string> = {}) {
	return {
		scan: vi.fn(async (_path: string, after: string) => (after === ''
			? { sidecars: [sidecar(1, '/Photos/a.xmp', 1024), sidecar(2, '/Photos/b.CR2.xmp', 1024)], nextCursor: '/' }
			: { sidecars: [sidecar(3, '/Photos/2024/c.xmp', 2048)], nextCursor: null })),
		trash: vi.fn(async (sidecars: readonly { fileId: number }[]): Promise<OrphanedSidecarAnswer[]> => sidecars.map(({ fileId }) => ({ fileId, result: fileId === 2 ? 'notOrphaned' : 'trashed' }))),
		wait: vi.fn(async () => {}),
		now: () => 0,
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
		expect(button(wrapper, 'Find orphaned sidecars')!.attributes('disabled')).toBe('')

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

	// spec: XMP-009.20
	it('turns the move button busy at the click and counts "0 of 3" in the same frame', async () => {
		const fake = seams()
		fake.trash.mockImplementation(() => new Promise(() => {}))
		const { wrapper } = mountView(fake)
		await scanIn(wrapper)

		await button(wrapper, 'Move 3 sidecars to trash')!.trigger('click')

		expect(wrapper.text()).toContain('0 of 3 sidecars moved')
		expect(wrapper.find('[aria-busy="true"]').text()).toBe('Moving to trash…')
		expect(button(wrapper, 'Stop')).toBeDefined()
		expect(button(wrapper, 'Pause')).toBeUndefined()
		expect(wrapper.text()).toContain('Locked while a job is running')
	})

	// spec: XMP-009.10
	it('moves nothing until the user confirms, and a new folder drops the list', async () => {
		const { wrapper, fake } = mountView()

		await scanIn(wrapper)
		await wrapper.findComponent(FolderTree).vm.$emit('toggle', '/Other')
		await flushPromises()

		expect(button(wrapper, 'Move 3 sidecars to trash')).toBeUndefined()
		expect(wrapper.findAll('.orphaned-sidecars__folder')).toHaveLength(0)
		expect(fake.trash).not.toHaveBeenCalled()
	})

	// spec: XMP-009.22
	it('ends partly done with the moved and the skipped with their reason, a Retry for the ones that can move now and the trash bin', async () => {
		const fake = seams()
		fake.trash.mockImplementation(async (batch) => batch.map(({ fileId }) => ({ fileId, result: ['trashed', 'notOrphaned', 'locked'][fileId - 1] as OrphanedSidecarAnswer['result'] })))
		const { wrapper } = mountView(fake)
		await scanIn(wrapper)

		await button(wrapper, 'Move 3 sidecars to trash')!.trigger('click')
		await flushPromises()

		expect(wrapper.text()).toContain('Moved 1 sidecar to trash · 1 kB freed · 2 failed')
		expect(wrapper.find('.orphaned-sidecars__skipped').text()).toContain('/Photos/b.CR2.xmp – A photo or video it belongs to is in its folder now')
		expect(button(wrapper, 'Retry')).toBeDefined()
		expect(wrapper.findAll('a').find((each) => each.text() === 'Open trash bin')!.attributes('href')).toContain('/apps/files/trashbin')
		expect(wrapper.text()).not.toContain('Undo')
	})

	// spec: XMP-009.22
	it('ends done with the moved count and the freed size, and offers no Retry', async () => {
		const fake = seams()
		fake.trash.mockImplementation(async (batch) => batch.map(({ fileId }) => ({ fileId, result: 'trashed' as const })))
		const { wrapper } = mountView(fake)
		await scanIn(wrapper)

		await button(wrapper, 'Move 3 sidecars to trash')!.trigger('click')
		await flushPromises()

		expect(wrapper.text()).toContain('Moved 3 sidecars to trash · 4 kB freed')
		expect(button(wrapper, 'Retry')).toBeUndefined()
		expect(button(wrapper, 'Open trash bin')).toBeDefined()
	})

	// spec: XMP-009.22
	it('counts the whole list, not the retried part, when a Retry is stopped', async () => {
		const fake = seams()
		const list = Array.from({ length: 10 }, (_, index) => sidecar(index + 1, `/Photos/s${index}.xmp`, 10))
		fake.scan.mockImplementation(async () => ({ sidecars: list, nextCursor: null }))
		fake.trash.mockImplementationOnce(async () => list.map(({ fileId }) => ({ fileId, result: fileId <= 7 ? 'trashed' as const : 'locked' as const })))
		let release!: (answers: OrphanedSidecarAnswer[]) => void
		fake.trash.mockImplementationOnce(() => new Promise((resolve) => {
			release = resolve
		}))
		const { wrapper } = mountView(fake)
		await scanIn(wrapper)
		await button(wrapper, 'Move 10 sidecars to trash')!.trigger('click')
		await flushPromises()
		await button(wrapper, 'Retry')!.trigger('click')

		await button(wrapper, 'Stop')!.trigger('click')
		release([{ fileId: 8, result: 'trashed' }])
		await flushPromises()

		expect(wrapper.text()).toContain('Stopped: moved 8 of 10 sidecars to trash')
	})

	// spec: XMP-009.22
	it('ends stopped with what moved of the total and goes on with Retry', async () => {
		const fake = seams()
		const list = Array.from({ length: 100 }, (_, index) => sidecar(index + 1, `/Photos/s${index}.xmp`, 10))
		fake.scan.mockImplementation(async () => ({ sidecars: list, nextCursor: null }))
		let release!: (answers: OrphanedSidecarAnswer[]) => void
		fake.trash.mockImplementationOnce(() => new Promise((resolve) => {
			release = resolve
		}))
		const { wrapper } = mountView(fake)
		await scanIn(wrapper)
		await button(wrapper, 'Move 100 sidecars to trash')!.trigger('click')

		await button(wrapper, 'Stop')!.trigger('click')
		expect(wrapper.text()).toContain('Stopping…')
		release(list.slice(0, 25).map(({ fileId }) => ({ fileId, result: 'trashed' as const })))
		await flushPromises()

		expect(wrapper.text()).toContain('Stopped: moved 25 of 100 sidecars to trash')
		expect(fake.trash).toHaveBeenCalledTimes(1)
		await button(wrapper, 'Retry')!.trigger('click')
		await flushPromises()
		expect(fake.trash.mock.calls.slice(1).flatMap(([sent]) => sent)).toHaveLength(75)
		expect(wrapper.text()).toContain('Moved 100 sidecars to trash')
	})

	// spec: XMP-009.22
	it('says nothing was moved and that the server may have run it when no request got an answer', async () => {
		const fake = seams()
		fake.trash.mockRejectedValue(new Error('offline'))
		const { wrapper } = mountView(fake)
		await scanIn(wrapper)

		await button(wrapper, 'Move 3 sidecars to trash')!.trigger('click')
		await flushPromises()

		expect(fake.trash).toHaveBeenCalledTimes(2)
		expect(wrapper.text()).toContain('Could not move the sidecars to trash. Nothing was moved. Try again.')
		expect(wrapper.text()).toContain('No answer in time: it may have run on the server')
		expect(button(wrapper, 'Retry')).toBeDefined()
		expect(wrapper.find('.orphaned-sidecars__skipped').exists()).toBe(false)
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
		expect(button(mountView(undefined, ['/Photos']).wrapper, 'Whole library')!.attributes('disabled')).toBe('')
	})

	// spec: SETTINGS-001.37
	it('chooses the one library root at once, so the scan starts, and names it', () => {
		const { wrapper } = mountView(undefined, ['/Photos'])

		expect(wrapper.findComponent(FolderTree).props('ticked')).toEqual(['/Photos'])
		expect(wrapper.text()).toContain('Folder: /Photos')
		expect(button(wrapper, 'Find orphaned sidecars')!.attributes('disabled')).toBeUndefined()
		expect(button(mountView(undefined, ['/Photos', '/Archive']).wrapper, 'Find orphaned sidecars')!.attributes('disabled')).toBe('')
	})

	// spec: APP-001.34
	it('goes back to the cull and keeps the job going', async () => {
		const { wrapper } = mountView()

		await button(wrapper, 'Back to the cull')!.trigger('click')

		expect(wrapper.emitted('back')).toHaveLength(1)
	})
})
