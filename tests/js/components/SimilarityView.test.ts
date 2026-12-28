import type { Folder } from '../../../src/api/index.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { MissingPicture } from '../../../src/hashes/hash-run.ts'
import type { SharpnessRunSeams } from '../../../src/hashes/sharpness-run.ts'
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Sharpness } from '../../../src/logic/sharpness.ts'
import type { StoredVisualHash } from '../../../src/logic/visual-hash.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import FolderTree from '../../../src/components/FolderTree.vue'
import SimilarityView from '../../../src/components/SimilarityView.vue'
import { SIMILARITY_RUN_KEY, useSimilarityRun } from '../../../src/hashes/similarity-run.ts'
import { DEFAULT_PAIRING_SETTINGS } from '../../../src/logic/pairing.ts'
import { RateLimitedError } from '../../../src/logic/retry-after.ts'
import { fakeStorage } from '../app-cull.ts'
import { deferred } from '../hash-run-fakes.ts'
import { listingEntry } from '../logic/listing-entries.ts'

vi.mock('../../../src/shared/logger.ts', () => ({ logger: { warn: vi.fn() } }))

const picture = (fileId: number): MissingPicture => ({ fileId, etag: `etag-${fileId}`, mtime: 1, path: `/Photos/IMG_${fileId}.jpg` })

/** Seams with a first page of three pictures; the second page waits for `nextPage`. */
function seams() {
	let nextPage!: (page: { pictures: MissingPicture[], nextCursor: string | null }) => void
	const fake = {
		listMissing: vi.fn(async (_path: string, after: string) => (after === ''
			? { pictures: [picture(1), picture(2), picture(3)], nextCursor: 'IMG_3.jpg' }
			: new Promise<{ pictures: MissingPicture[], nextCursor: string | null }>((settle) => {
					nextPage = settle
				}))),
		hash: vi.fn(async (each: MissingPicture) => {
			if (each.fileId === 2) {
				throw new Error('no preview')
			}
			return '00000000000000ff'
		}),
		save: vi.fn(async (hashes: readonly StoredVisualHash[]) => hashes.map((each) => each.fileId)),
		wait: vi.fn(() => new Promise<void>(() => {})),
		workers: 1,
	}
	return { fake, finish: () => nextPage({ pictures: [picture(4)], nextCursor: null }) }
}

/** A series of two photos and a single one. */
const TREE = [
	listingEntry(1, '/Photos/IMG_1.jpg', { captureTime: 0 }),
	listingEntry(2, '/Photos/IMG_2.jpg', { captureTime: 1 }),
	listingEntry(3, '/Photos/IMG_3.jpg', { captureTime: 500 }),
]

/** Sharpness seams listing the tree and measuring through promises the test settles. */
function sharpnessSeams() {
	const measures: { resolve: (value: Sharpness) => void }[] = []
	const fake = {
		listTree: vi.fn(async (_path: string): Promise<readonly ListingEntry[]> => TREE),
		pairing: async () => DEFAULT_PAIRING_SETTINGS,
		measureImage: () => new Promise<Sharpness>((resolve) => measures.push({ resolve })),
		saveQualityValues: async () => {},
		wait: async () => {},
	} satisfies SharpnessRunSeams
	return { fake, measures }
}

/** The view of a run over the seams, its folder choice and run record in `stored`. */
function mountPage(fake = seams().fake, roots: string[] = [], sharpness = sharpnessSeams().fake, stored: Record<string, string> = {}, now = () => 0, listFolders: (path: string) => Promise<Folder[]> = async () => []) {
	const run = useSimilarityRun({ hashes: fake, sharpness, storage: fakeStorage(stored), now })
	return mount(SimilarityView, { props: { run, listFolders, roots, serverRuns: { list: async () => [], queue: async () => [] } } })
}

/** A page whose hashes are done at once, with the sharpness seams the test settles. */
async function hashedPage() {
	const { fake } = seams()
	fake.listMissing.mockResolvedValue({ pictures: [picture(1)], nextCursor: null })
	const sharpness = sharpnessSeams()
	const wrapper = mountPage(fake, [], sharpness.fake)
	await startIn(wrapper)
	return { wrapper, ...sharpness }
}

const sharpnessCounts = (wrapper: ReturnType<typeof mountPage>) => wrapper.findAll('.similarity-view__counts')[1]!.text()

const button = (wrapper: ReturnType<typeof mountPage>, label: string) => wrapper.findAll('button').find((each) => each.text() === label)

async function startIn(wrapper: ReturnType<typeof mountPage>) {
	await wrapper.findComponent(FolderTree).vm.$emit('toggle', '/Photos')
	await button(wrapper, 'Start')!.trigger('click')
	await flushPromises()
}

describe('SimilarityView', () => {
	// spec: SERIES-004.37
	it('says in its intro what a series is and that Duplicates finds copies', () => {
		const text = mountPage().find('.similarity-view > p').text()

		expect(text).toContain('A series is a few shots of one scene that you compare in the cull to choose among')
		expect(text).toContain('copies of the same shot are found by Duplicates')
	})

	// spec: SERIES-004.13
	it('starts once a folder is chosen', async () => {
		const { fake } = seams()
		const wrapper = mountPage(fake)
		expect(button(wrapper, 'Start')!.attributes('aria-disabled')).toBe('true')

		await startIn(wrapper)

		expect(fake.listMissing).toHaveBeenCalledWith('/Photos', '')
	})

	// spec: SERIES-004.11
	it('shows the photos found, hashed, failed and left, found as a lower bound while pages come', async () => {
		const { fake, finish } = seams()
		const wrapper = mountPage(fake)

		await startIn(wrapper)
		expect(wrapper.find('.similarity-view__counts').text()).toBe('Found3+Hashed2Failed1Left0')
		expect(wrapper.find('[role="progressbar"]').attributes('aria-valuenow')).toBe('3')

		finish()
		await flushPromises()
		expect(wrapper.find('.similarity-view__counts').text()).toBe('Found4Hashed3Failed1Left0')
	})

	// spec: SERIES-004.10
	it('lists the paths of the failed photos', async () => {
		const wrapper = mountPage()

		await startIn(wrapper)

		expect(wrapper.find('.similarity-view__failed').text()).toContain('/Photos/IMG_2.jpg')
	})

	// spec: SERIES-004.8
	it('pauses and resumes', async () => {
		const { fake } = seams()
		const wrapper = mountPage(fake)
		await startIn(wrapper)

		await button(wrapper, 'Pause')!.trigger('click')
		await flushPromises()
		expect(button(wrapper, 'Resume')?.text()).toBe('Resume')

		await button(wrapper, 'Resume')!.trigger('click')
		expect(button(wrapper, 'Pause')?.text()).toBe('Pause')
	})

	// spec: SERIES-004.9
	it('names a failed save and offers to resume', async () => {
		const { fake } = seams()
		fake.save.mockRejectedValue(new Error('offline'))
		fake.listMissing.mockResolvedValue({ pictures: [picture(1)], nextCursor: null })
		const wrapper = mountPage(fake)

		await startIn(wrapper)

		expect(wrapper.text()).toContain('Could not save the visual hashes. Resume to try again.')
		expect(button(wrapper, 'Resume')?.text()).toBe('Resume')
	})

	// spec: SERIES-004.14
	it('says how long it waits when the server limits the saves', async () => {
		const { fake } = seams()
		fake.save.mockRejectedValueOnce(new RateLimitedError(60))
		fake.listMissing.mockResolvedValue({ pictures: [picture(1)], nextCursor: null })
		const wrapper = mountPage(fake)

		await startIn(wrapper)

		expect(wrapper.text()).toContain('The server asked for a break: the hashes are saved again in 60 s.')
		expect(button(wrapper, 'Pause')?.text()).toBe('Pause')
	})

	// spec: SERIES-004.12
	it('names a failed page', async () => {
		const { fake } = seams()
		fake.listMissing.mockRejectedValue(new Error('offline'))
		const wrapper = mountPage(fake)

		await startIn(wrapper)

		expect(wrapper.text()).toContain('Could not load the photos. Resume to try again.')
	})

	// spec: SERIES-004.11
	it('says when every photo is compared', async () => {
		const { fake } = seams()
		fake.listMissing.mockResolvedValue({ pictures: [picture(1)], nextCursor: null })
		const wrapper = mountPage(fake)

		await startIn(wrapper)

		expect(wrapper.text()).toContain('Done: every photo in the chosen folders has its similarity.')
	})

	// spec: SERIES-004.17
	it('lists the tree for the sharpness only once the hashes are done', async () => {
		const { fake, finish } = seams()
		const sharpness = sharpnessSeams()
		const wrapper = mountPage(fake, [], sharpness.fake)

		await startIn(wrapper)
		expect(sharpness.fake.listTree).not.toHaveBeenCalled()
		expect(wrapper.findAll('.similarity-view__counts')).toHaveLength(1)

		finish()
		await flushPromises()
		expect(sharpness.fake.listTree).toHaveBeenCalledWith('/Photos')
		expect(sharpness.measures).toHaveLength(1)
	})

	// spec: SERIES-004.18
	it('shows the photos to measure, measured, failed and left, and says when the sharpness is done', async () => {
		const { wrapper, measures } = await hashedPage()
		expect(sharpnessCounts(wrapper)).toBe('To measure2Measured0Failed0Left2')
		expect(wrapper.text()).not.toContain('Done: every photo of a series in the chosen folders has its sharpness.')

		measures[0]!.resolve({ sharpness: 1, focusTile: 0 })
		await flushPromises()
		expect(sharpnessCounts(wrapper)).toBe('To measure2Measured1Failed0Left1')
		expect(wrapper.findAll('[role="progressbar"]')[1]!.attributes('aria-valuenow')).toBe('1')
		measures[1]!.resolve({ sharpness: 2, focusTile: 0 })
		await flushPromises()

		expect(sharpnessCounts(wrapper)).toBe('To measure2Measured2Failed0Left0')
		expect(wrapper.text()).toContain('Done: every photo of a series in the chosen folders has its sharpness.')
		expect(button(wrapper, 'Start')?.text()).toBe('Start')
	})

	// spec: SERIES-004.19
	it('pauses and resumes the sharpness', async () => {
		const { wrapper, measures } = await hashedPage()

		await button(wrapper, 'Pause')!.trigger('click')
		measures[0]!.resolve({ sharpness: 1, focusTile: 0 })
		await flushPromises()
		expect(measures).toHaveLength(1)
		expect(button(wrapper, 'Start')).toBeUndefined()

		await button(wrapper, 'Resume')!.trigger('click')
		await flushPromises()
		expect(measures).toHaveLength(2)
		expect(button(wrapper, 'Pause')?.text()).toBe('Pause')
	})

	// spec: SERIES-004.20
	it('names a failed listing of the series and offers to resume', async () => {
		const { fake } = seams()
		fake.listMissing.mockResolvedValue({ pictures: [picture(1)], nextCursor: null })
		const sharpness = sharpnessSeams()
		sharpness.fake.listTree.mockRejectedValueOnce(new Error('offline'))
		const wrapper = mountPage(fake, [], sharpness.fake)

		await startIn(wrapper)
		expect(wrapper.text()).toContain('Could not list the series of the chosen folders. Resume to try again.')

		await button(wrapper, 'Resume')!.trigger('click')
		await flushPromises()
		expect(wrapper.text()).not.toContain('Could not list the series of the chosen folders.')
		expect(sharpness.measures).toHaveLength(1)
	})

	// spec: SERIES-004.23
	it('shows the time left once a photo is done and the photos are all found', async () => {
		let time = 0
		const hash = deferred<string>()
		const { fake } = seams()
		fake.listMissing.mockResolvedValue({ pictures: [picture(1), picture(2), picture(3)], nextCursor: null })
		fake.hash.mockImplementationOnce(() => hash.promise).mockImplementation(() => new Promise<string>(() => {}))
		const wrapper = mountPage(fake, [], sharpnessSeams().fake, {}, () => time * 1000)
		await startIn(wrapper)
		expect(wrapper.find('.similarity-view__eta').exists()).toBe(false)

		time = 60
		hash.resolve('00000000000000ff')
		await flushPromises()

		expect(wrapper.find('.similarity-view__eta').text()).toBe('About 2 min left')
	})

	// spec: SERIES-004.24
	it('stops the hashes, starts no sharpness pass and starts again', async () => {
		const { fake } = seams()
		fake.listMissing.mockResolvedValue({ pictures: [picture(1)], nextCursor: null })
		const sharpness = sharpnessSeams()
		const wrapper = mountPage(fake, [], sharpness.fake)
		const first = deferred<string>()
		fake.hash.mockImplementationOnce(() => first.promise)
		await startIn(wrapper)

		await button(wrapper, 'Stop')!.trigger('click')
		first.resolve('00000000000000ff')
		await flushPromises()

		expect(wrapper.text()).toContain('Stopped. Start again to go on where it stopped.')
		expect(sharpness.fake.listTree).not.toHaveBeenCalled()
		expect(button(wrapper, 'Start')?.text()).toBe('Start')
		expect(button(wrapper, 'Stop')).toBeUndefined()
	})

	// spec: SERIES-004.25
	it('stops the sharpness', async () => {
		const { wrapper, measures } = await hashedPage()

		await button(wrapper, 'Stop')!.trigger('click')
		measures[0]!.resolve({ sharpness: 1, focusTile: 0 })
		await flushPromises()

		expect(measures).toHaveLength(1)
		expect(wrapper.text()).toContain('Stopped. Start again to go on where it stopped.')
		expect(button(wrapper, 'Start')?.text()).toBe('Start')
	})

	// spec: SERIES-004.26
	it('offers to keep culling while a pass runs or is paused, and goes back to the cull', async () => {
		const { fake } = seams()
		const wrapper = mountPage(fake)
		expect(button(wrapper, 'Keep culling')).toBeUndefined()

		await startIn(wrapper)
		await button(wrapper, 'Pause')!.trigger('click')
		await flushPromises()
		await button(wrapper, 'Keep culling')!.trigger('click')
		await button(wrapper, 'Back to the cull')!.trigger('click')

		expect(wrapper.emitted('back')).toEqual([[], []])
	})

	// spec: SETTINGS-001.37
	it('lists only the folders of the library roots and every folder while none is set', async () => {
		const folders = ['/Photos', '/Docs'].map((path) => ({ name: path.slice(1), path, hasSubfolders: false, pictures: null, picturesBelow: null, picturesBelowApproximate: false, orphanedSidecars: null, orphanedSidecarsBelow: null }))
		const listed = async (roots: string[]) => {
			const wrapper = mountPage(seams().fake, roots, sharpnessSeams().fake, {}, () => 0, async () => folders)
			return (await wrapper.findComponent(FolderTree).props('listFolders')!('/')).map((each: { path: string }) => each.path)
		}

		expect(await listed(['/Photos'])).toEqual(['/Photos'])
		expect(await listed([])).toEqual(['/Photos', '/Docs'])
	})

	// spec: SETTINGS-001.37
	it.each([['/Photos'], ['/Photos/Library']])('shows no Loading line once the folders of the root %s are listed', async (root) => {
		const folder = (path: string) => ({ name: path.split('/').pop()!, path, hasSubfolders: path !== root, pictures: null, picturesBelow: null, picturesBelowApproximate: false, orphanedSidecars: null, orphanedSidecarsBelow: null })
		const children: Record<string, string[]> = { '/': ['/Photos'], '/Photos': ['/Photos/Library'], '/Photos/Library': ['/Photos/Library/2025'] }
		const wrapper = mountPage(undefined, [root], undefined, {}, () => 0, async (path: string) => (children[path] ?? []).map(folder))
		await flushPromises()

		expect(wrapper.text()).not.toContain('Loading…')
		expect(wrapper.find('[role="tree"]').attributes('aria-busy')).toBeUndefined()
	})

	// spec: SETTINGS-001.37
	it('chooses the one library root at once, so Start works, and names it', async () => {
		const wrapper = mountPage(undefined, ['/Photos'])
		await flushPromises()

		expect(wrapper.findComponent(FolderTree).props('ticked')).toEqual(['/Photos'])
		expect(wrapper.find('[data-chosen-folders]').text()).toContain('/Photos')
		expect(button(wrapper, 'Start')!.attributes('aria-disabled')).toBeUndefined()
		expect(button(mountPage(undefined, ['/Photos', '/Archive']), 'Start')!.attributes('aria-disabled')).toBe('true')
		expect(button(mountPage(), 'Start')!.attributes('aria-disabled')).toBe('true')
	})

	// spec: SERIES-004.27
	it('lists the chosen folders on a card, lets one or all go and offers no start without one', async () => {
		const wrapper = mountPage()
		expect(wrapper.find('[data-chosen-folders]').text()).toContain('Chosen folders (0)')
		await wrapper.findComponent(FolderTree).vm.$emit('toggle', '/Photos')
		await wrapper.findComponent(FolderTree).vm.$emit('toggle', '/Archive')

		expect(wrapper.find('[data-chosen-folders]').text()).toContain('Chosen folders (2)')
		expect(wrapper.findComponent(FolderTree).props('ticked')).toEqual(['/Photos', '/Archive'])
		await wrapper.find('[data-chosen-folders] [aria-label="Remove /Photos"]').trigger('click')
		expect(wrapper.findComponent(FolderTree).props('ticked')).toEqual(['/Archive'])
		expect(button(wrapper, 'Start')!.attributes('aria-disabled')).toBeUndefined()
		await button(wrapper, 'Clear all')!.trigger('click')

		expect(wrapper.findComponent(FolderTree).props('ticked')).toEqual([])
		expect(button(wrapper, 'Start')!.attributes('aria-disabled')).toBe('true')
		expect(button(wrapper, 'Clear all')).toBeUndefined()
	})

	// spec: SERIES-004.28
	it('names the chosen folder a nested one is covered by', async () => {
		const wrapper = mountPage()
		await wrapper.findComponent(FolderTree).vm.$emit('toggle', '/Photos/2026')
		await wrapper.findComponent(FolderTree).vm.$emit('toggle', '/Photos')

		const chips = wrapper.findAll('[data-chosen-folder]').map((chip) => chip.text())
		expect(chips[0]).toContain('/Photos/2026')
		expect(chips[0]).toContain('covered by /Photos')
		expect(chips[1]).not.toContain('covered by')
	})

	// spec: SERIES-004.32
	it('locks the tree and the card while a run goes', async () => {
		const wrapper = mountPage()
		await startIn(wrapper)

		expect(wrapper.findComponent(FolderTree).props('disabledNote')!('/Other')).toBe('The folders stay as they are while the run goes.')
		expect(wrapper.find('[data-chosen-folders] [aria-label="Remove /Photos"]').exists()).toBe(false)
		expect(button(wrapper, 'Clear all')).toBeUndefined()
	})

	// spec: SERIES-004.31
	it('shows one row per chosen folder with its state and counts', async () => {
		const { fake } = seams()
		fake.listMissing.mockImplementation(async (path: string) => (path === '/Photos' ? { pictures: [picture(1)], nextCursor: null } : new Promise(() => {})))
		const wrapper = mountPage(fake)
		await wrapper.findComponent(FolderTree).vm.$emit('toggle', '/Photos')
		await wrapper.findComponent(FolderTree).vm.$emit('toggle', '/Archive')
		await wrapper.findComponent(FolderTree).vm.$emit('toggle', '/Photos/2026')
		await button(wrapper, 'Start')!.trigger('click')
		await flushPromises()

		const rows = wrapper.findAll('[data-folder-row]').map((row) => row.text())
		expect(rows).toHaveLength(3)
		expect(rows[0]).toContain('/Photos')
		expect(rows[0]).toContain('Done')
		expect(rows[0]).toContain('1 of 1')
		expect(rows[1]).toContain('/Archive')
		expect(rows[1]).toContain('In work')
		expect(rows[2]).toContain('/Photos/2026')
		expect(rows[2]).toContain('Covered by /Photos')
	})

	// spec: SERIES-004.33
	it('measures the sharpness over every chosen folder and shows totals only', async () => {
		const { fake } = seams()
		fake.listMissing.mockResolvedValue({ pictures: [picture(1)], nextCursor: null })
		const sharpness = sharpnessSeams()
		sharpness.fake.listTree.mockImplementation(async (path: string) => (path === '/Photos' ? TREE : [listingEntry(7, '/Archive/7.jpg', { captureTime: 0 }), listingEntry(8, '/Archive/8.jpg', { captureTime: 1 })]))
		const wrapper = mountPage(fake, [], sharpness.fake)
		await wrapper.findComponent(FolderTree).vm.$emit('toggle', '/Photos')
		await wrapper.findComponent(FolderTree).vm.$emit('toggle', '/Archive')
		await button(wrapper, 'Start')!.trigger('click')
		await flushPromises()

		expect(sharpness.fake.listTree.mock.calls).toEqual([['/Photos'], ['/Archive']])
		expect(sharpnessCounts(wrapper)).toBe('To measure4Measured0Failed0Left4')
	})

	// spec: SERIES-004.35
	it('offers to resume a run that was going when honeycomb was left', async () => {
		const { fake } = seams()
		const wrapper = mountPage(fake, [], sharpnessSeams().fake, { [SIMILARITY_RUN_KEY]: '{"paths":["/Photos","/Archive"],"done":12,"total":40}' })

		expect(wrapper.find('[data-interrupted-run]').text()).toContain('The last run stopped when honeycomb was left, at 12 of 40 photos.')
		await button(wrapper, 'Resume run')!.trigger('click')
		await flushPromises()

		expect(wrapper.find('[data-interrupted-run]').exists()).toBe(false)
		expect(wrapper.findComponent(FolderTree).props('ticked')).toEqual(['/Photos', '/Archive'])
		expect(fake.listMissing).toHaveBeenCalledWith('/Photos', '')
	})
})
