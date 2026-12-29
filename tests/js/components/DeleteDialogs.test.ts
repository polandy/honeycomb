// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'
import type { TrashFailure } from '../../../src/logic/trash-report.ts'

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ConfirmDialog from '../../../src/components/ConfirmDialog.vue'
import DeleteReport from '../../../src/components/DeleteReport.vue'
import DeleteSummary from '../../../src/components/DeleteSummary.vue'
import RawRemovalSummary from '../../../src/components/RawRemovalSummary.vue'
import RejectReview from '../../../src/components/RejectReview.vue'
import { trashReport, wholePictures } from '../../../src/logic/trash-report.ts'
import { listingEntry, picturesOf } from '../logic/listing-entries.ts'
import { DialogStub } from './stubs.ts'

const [PAIR, SINGLE] = picturesOf([
	listingEntry(1, '/Trip/A/IMG_1.CR3', { mime: 'image/x-dcraw', size: 2048 }),
	listingEntry(2, '/Trip/A/IMG_1.JPG', { size: 1024 }),
	listingEntry(3, '/Trip/A/IMG_1.xmp', { size: 1024 }),
	listingEntry(4, '/Trip/B/IMG_2.JPG', { size: 1024 }),
]) as Picture<ListingEntry>[]
const SET = { paths: ['/Trip'], subfolders: true }
const global = { stubs: { NcDialog: DialogStub } }
const buttons = (wrapper: ReturnType<typeof mount>) => wrapper.findAll('[role="dialog"] > button, [role="dialog"] button').map((button) => button.text())

describe('RejectReview', () => {
	const review = (pictures: Picture<ListingEntry>[]) => mount(RejectReview, {
		props: { pictures, folderSet: SET, folders: 2, imageUrl: (fileId: number) => `/image/${fileId}` },
		global,
	})

	// spec: DELETE-002.1
	it('sums the rejects up, shows a tile per reject with its folder and files, and rescues the one tapped', async () => {
		const wrapper = review([PAIR!, SINGLE!])

		expect(wrapper.find('[role="dialog"]').attributes('name')).toBe('Review rejects')
		expect(wrapper.find('.delete-stats').text()).toBe('2photos4files5 kBto free')
		const tiles = wrapper.findAll('.picture-thumbs__tile')
		expect(tiles.map((tile) => tile.attributes('aria-label'))).toEqual([undefined, undefined])
		expect(tiles[0]!.text()).toBe('IMG_1A · Rejected · JPG + CR3 + XMPRescue')
		expect(tiles[0]!.find('img').attributes('src')).toBe('/image/2')

		await tiles[1]!.trigger('click')
		await wrapper.findAllComponents(ConfirmDialog)[0]!.vm.$emit('confirm')

		expect(wrapper.emitted('rescue')).toEqual([[SINGLE]])
		expect(wrapper.emitted('confirm')).toHaveLength(1)
		expect(buttons(wrapper).at(-1)).toBe('Continue: delete 2')
	})

	// spec: DELETE-002.52
	it('reads Series on the tile of a picture rejected with its series and Rejected on the others', () => {
		const wrapper = mount(RejectReview, { props: { pictures: [PAIR!, SINGLE!], folderSet: SET, folders: 1, seriesRejects: new Set([SINGLE!]), imageUrl: (fileId: number) => `/image/${fileId}` }, global })

		expect(wrapper.findAll('.picture-thumbs__caption').map((caption) => caption.text())).toEqual(['Rejected · JPG + CR3 + XMP', 'Series · JPG'])
	})

	// spec: DELETE-002.4
	it('says nothing is left to delete and cannot continue', () => {
		const wrapper = review([])

		expect(wrapper.text()).toContain('No rejected photos')
		expect(wrapper.text()).toContain('Nothing to delete.')
		expect(wrapper.findComponent(ConfirmDialog).props('confirmBlocked')).toBe('No rejected photos')
	})
})

describe('DeleteSummary', () => {
	const summary = (props: Record<string, unknown>) => mount(DeleteSummary, { props: { pictures: [PAIR!, SINGLE!], folderSet: SET, folders: 2, busy: false, fromReview: false, ...props }, global })

	// spec: DELETE-002.32
	it('lists the photos rejected only through rating -1 apart, with their names, and none when there are none', () => {
		const listed = summary({ ratingOnlyRejects: [PAIR!] })

		expect(listed.find('.delete-summary__derived').text()).toContain('Derived from rating -1 · 1')
		expect(listed.find('.delete-summary__derived').text()).toContain('IMG_1')
		expect(listed.find('.delete-summary__derived').text()).not.toContain('IMG_2')
		expect(summary({}).find('.delete-summary__derived').exists()).toBe(false)
		expect(summary({ ratingOnlyRejects: [] }).find('.delete-summary__derived').exists()).toBe(false)
	})

	// spec: DELETE-002.6
	it('shows photos, files, bytes, pairs and singles, the folders, every file and the trash-bin note', () => {
		const wrapper = summary({})

		expect(wrapper.find('[role="dialog"]').attributes('name')).toBe('Delete 2 photos')
		expect(wrapper.find('.delete-stats').text()).toBe('2photos4files5 kBfreed')
		expect(wrapper.text()).toContain('1 pair · 1 single. Every photo goes with all of its files, sidecars included. From A (1), B (1).')
		expect(wrapper.findAll('.trash-files__row').map((row) => row.text())).toEqual([
			'JPGA/IMG_1.JPG1 kB',
			'CR3A/IMG_1.CR32 kB',
			'XMPA/IMG_1.xmp1 kB',
			'JPGB/IMG_2.JPG1 kB',
		])
		expect(wrapper.text()).toContain('Files move to the Nextcloud trash bin and can be restored from there until it empties itself: after its retention time, or sooner when space runs short. Keep a backup of photos you cannot afford to lose.')
		expect(buttons(wrapper)).toEqual(['Cancel', 'Move 4 files to trash'])
	})

	// spec: DELETE-002.7
	it('goes back to the review when it came from there, and holds the confirm button while a delete runs', async () => {
		const wrapper = summary({ fromReview: true, busy: true })

		expect(buttons(wrapper)).toEqual(['Back to review', 'Cancel', 'Checking the photos…'])
		expect(wrapper.findComponent(ConfirmDialog).props('confirmBlocked')).toBe('Still running')
		await wrapper.findAll('button')[0]!.trigger('click')
		expect(wrapper.emitted('back')).toHaveLength(1)
	})
})

describe('DeleteReport', () => {
	// spec: DELETE-002.9, DELETE-002.10
	it('lists the failed files with their reasons and offers Close and Try again', async () => {
		const report = trashReport(wholePictures([PAIR!]), [[{ fileId: 2, result: 'trashed' }, { fileId: 1, result: 'locked' }, { fileId: 3, result: 'skipped' }]])
		const wrapper = mount(DeleteReport, { props: { report, skipped: [], folderSet: SET, busy: false }, global })

		expect(wrapper.find('[role="dialog"]').attributes('name')).toBe('Deletion finished with errors')
		expect(wrapper.find('.delete-stats').text()).toBe('1file moved to trash2failed')
		expect(wrapper.findAll('.trash-files__row').map((row) => row.text())).toEqual([
			'CR3A/IMG_1.CR3File is locked (another process is writing to it)2 kB',
			'XMPA/IMG_1.xmpNot tried, because another file of this photo failed1 kB',
		])
		expect(buttons(wrapper)).toEqual(['Close', 'Try again'])
		await wrapper.findAll('button')[1]!.trigger('click')
		await wrapper.findAll('button')[0]!.trigger('click')
		expect(wrapper.emitted('retry')).toHaveLength(1)
		expect(wrapper.emitted('close')).toHaveLength(1)
	})

	// spec: DELETE-002.33
	it('counts the files not sent apart from those that failed and says why each stayed', () => {
		const missing = new Map<number, TrashFailure>([[1, 'failed'], [3, 'notSent']])
		const report = trashReport(wholePictures([PAIR!]), [[{ fileId: 2, result: 'trashed' }]], missing)
		const wrapper = mount(DeleteReport, { props: { report, skipped: [], folderSet: SET, busy: false }, global })

		expect(wrapper.find('.delete-stats').text()).toBe('1file moved to trash1failed1not sent')
		expect(wrapper.findAll('.trash-files__row').map((row) => row.text())).toEqual([
			'CR3A/IMG_1.CR3Could not move the file to the trash bin2 kB',
			'XMPA/IMG_1.xmpNot sent: an earlier request failed1 kB',
		])
	})

	// spec: DELETE-002.33
	it('makes Reload folder the main action after a request that did not answer, and has no Try again for it', async () => {
		const missing = new Map<number, 'noAnswer' | 'notSent'>([[1, 'noAnswer'], [3, 'notSent']])
		const report = trashReport(wholePictures([PAIR!]), [[{ fileId: 2, result: 'trashed' }]], missing)
		const wrapper = mount(DeleteReport, { props: { report, skipped: [], folderSet: SET, busy: false }, global })

		expect(buttons(wrapper)).toEqual(['Close', 'Reload folder'])
		expect(wrapper.find('.trash-files__row').text()).toContain('No answer in time: it may have run on the server')
		expect(wrapper.text()).toContain('The server did not answer in time. The files marked failed may already be in the trash bin: reload the folder to see what is left.')
		await wrapper.findAll('button')[1]!.trigger('click')
		expect(wrapper.emitted('reload')).toHaveLength(1)
		expect(wrapper.emitted('retry')).toBeUndefined()
	})

	// spec: DELETE-002.21
	it('counts the files deleted permanently apart from those moved to trash', () => {
		const report = trashReport(wholePictures([PAIR!]), [[{ fileId: 2, result: 'trashed' }, { fileId: 1, result: 'deleted' }, { fileId: 3, result: 'locked' }]])
		const wrapper = mount(DeleteReport, { props: { report, skipped: [], folderSet: SET, busy: false }, global })

		expect(wrapper.find('.delete-stats').text()).toBe('1file moved to trash1file deleted permanently1failed')
	})

	// spec: DELETE-002.16
	it('lists the skipped photos with their reasons and holds the retry while no file failed', () => {
		const report = trashReport(wholePictures([PAIR!]), [[{ fileId: 1, result: 'trashed' }, { fileId: 2, result: 'trashed' }, { fileId: 3, result: 'trashed' }]])
		const skipped = [{ picture: SINGLE!, reason: 'notRejected' as const }]
		const wrapper = mount(DeleteReport, { props: { report, skipped, folderSet: SET, busy: false }, global })

		expect(wrapper.find('[role="dialog"]').attributes('name')).toBe('Some photos were skipped')
		expect(wrapper.find('.delete-stats').text()).toBe('3files moved to trash0failed1photo skipped')
		expect(wrapper.findAll('.trash-files__row').map((row) => row.text())).toEqual([
			'JPGB/IMG_2.JPGNo longer rejected1 kB',
		])
		expect(wrapper.text()).toContain('A skipped photo stays in the grid for the reason listed with it. Reload the folder to see its current state.')
		expect(wrapper.findComponent(ConfirmDialog).props('confirmBlocked')).toBe('No file failed')
	})
})

describe('RawRemovalSummary', () => {
	const [DROP, KEEP] = picturesOf([
		listingEntry(11, '/Trip/A/IMG_3.NEF', { mime: 'image/x-dcraw', size: 2048 }),
		listingEntry(12, '/Trip/A/IMG_3.JPG', { size: 1024 }),
		listingEntry(13, '/Trip/A/IMG_3.NEF.xmp', { mime: 'application/octet-stream', size: 1024 }),
		listingEntry(21, '/Trip/B/IMG_4.NEF', { mime: 'image/x-dcraw', size: 2048 }),
		listingEntry(22, '/Trip/B/IMG_4.JPG', { size: 1024 }),
	]) as Picture<ListingEntry>[]
	const removal = (removed: Picture<ListingEntry>[], kept: Picture<ListingEntry>[]) => ({ removed, kept, rejected: 6, singles: 30 })
	const summary = (props: Record<string, unknown>) => mount(RawRemovalSummary, {
		props: { removal: removal([DROP!], [KEEP!]), folderSet: SET, busy: false, imageUrl: (fileId: number) => `/image/${fileId}`, ...props },
		global,
	})

	// spec: DELETE-003.3
	it('sums up the RAWs that go, says what was skipped and why, and lists their files collapsed', () => {
		const wrapper = summary({})

		expect(wrapper.find('[role="dialog"]').attributes('name')).toBe('Remove the RAW of 1 photo')
		expect(wrapper.find('.delete-stats').text()).toBe('1photo2files3 kBfreed')
		expect(wrapper.text()).toContain('Only the RAW file and its own sidecar go. The JPEG, its sidecar and a shared sidecar stay, and every photo keeps its rating, label and flag. Skipped: 1 marked Keep RAW · 6 rejected · 30 singles.')
		expect(wrapper.find('details').attributes('open')).toBeUndefined()
		expect(wrapper.findAll('details .trash-files__row').map((row) => row.text())).toEqual(['NEFA/IMG_3.NEF2 kB', 'XMPA/IMG_3.NEF.xmp1 kB'])
		expect(wrapper.text()).toContain('Files move to the Nextcloud trash bin and can be restored from there until it empties itself: after its retention time, or sooner when space runs short. Keep a backup of photos you cannot afford to lose.')
		expect(buttons(wrapper).slice(-2)).toEqual(['Cancel', 'Move 2 files to trash'])
	})

	// spec: DELETE-003.3, DELETE-003.4
	it('shows both thumbnail groups with their counts, and toggles Keep RAW on the photo tapped', async () => {
		const wrapper = summary({})

		const groups = wrapper.findAll('.raw-removal__group')
		expect(groups.map((group) => group.find('h3').text())).toEqual(['RAW will be removed · 1', 'RAW stays (Keep RAW) · 1'])
		expect(groups[0]!.text()).toContain('Tap a photo to keep its RAW instead.')
		expect(groups[1]!.text()).toContain('Tap a photo to remove its RAW after all.')
		const tiles = wrapper.findAll('.picture-thumbs__tile')
		expect(tiles.map((tile) => tile.text())).toEqual(['IMG_3Keep RAW', 'IMG_4Remove RAW'])
		expect(tiles[0]!.find('img').attributes('src')).toBe('/image/12')

		await tiles[0]!.trigger('click')
		await tiles[1]!.trigger('click')

		expect(wrapper.emitted('toggle')).toEqual([[DROP], [KEEP]])
	})

	// spec: DELETE-002.13
	it('shows the progress of a running delete in each dialog that sends', () => {
		const progress = { done: 1, total: 2 }
		const report = trashReport(wholePictures([PAIR!]), [])

		expect(summary({ progress }).findComponent(ConfirmDialog).props('progress')).toEqual(progress)
		expect(mount(DeleteSummary, { props: { pictures: [PAIR!], folderSet: SET, fromReview: false, busy: true, progress }, global }).findComponent(ConfirmDialog).props('progress')).toEqual(progress)
		expect(mount(DeleteReport, { props: { report, skipped: [], folderSet: SET, busy: true, progress }, global }).findComponent(ConfirmDialog).props('progress')).toEqual(progress)
	})

	// spec: DELETE-002.13
	it('names the running step on the held confirm button of each dialog that sends: checking the photos, then moving them', () => {
		const progress = { done: 5, total: 40 }
		const report = trashReport(wholePictures([PAIR!]), [[{ fileId: 2, result: 'locked' }, { fileId: 1, result: 'skipped' }, { fileId: 3, result: 'skipped' }]])
		const label = (wrapper: ReturnType<typeof mount>) => wrapper.findComponent(ConfirmDialog).props('confirmLabel') as string
		const deleteSummary = (props: Record<string, unknown>) => mount(DeleteSummary, { props: { pictures: [PAIR!], folderSet: SET, fromReview: false, busy: false, ...props }, global })
		const deleteReport = (props: Record<string, unknown>) => mount(DeleteReport, { props: { report, skipped: [], folderSet: SET, busy: false, ...props }, global })

		expect([summary({ busy: true }), deleteSummary({ busy: true }), deleteReport({ busy: true })].map(label)).toEqual(['Checking the photos…', 'Checking the photos…', 'Checking the photos…'])
		expect([summary({ busy: true, progress }), deleteSummary({ busy: true, progress }), deleteReport({ busy: true, progress })].map(label)).toEqual(['Moving to trash…', 'Moving to trash…', 'Moving to trash…'])
		expect([summary({ busy: false }), deleteSummary({ busy: false }), deleteReport({ busy: false })].map(label)).toEqual(['Move 2 files to trash', 'Move 3 files to trash', 'Try again'])
	})

	// spec: DELETE-003.5
	it('says None for an empty group and holds the confirm button with nothing to move or while it runs', () => {
		const empty = summary({ removal: removal([], []) })

		expect(empty.findAll('.raw-removal__group').map((group) => group.text())).toEqual(['RAW will be removed · 0None', 'RAW stays (Keep RAW) · 0None'])
		expect(empty.findComponent(ConfirmDialog).props('confirmBlocked')).toBe('No RAW to remove')
		expect(summary({ busy: true }).findComponent(ConfirmDialog).props('confirmBlocked')).toBe('Still running')
	})
})
