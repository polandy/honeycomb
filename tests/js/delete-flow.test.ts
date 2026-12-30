// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { Picture } from '../../src/logic/pairing.ts'
import type { TrashFailure } from '../../src/logic/trash-report.ts'
import type { DeleteFlowContext } from '../../src/trash/delete-flow.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { shallowRef } from 'vue'
import { UNDECIDED } from '../../src/logic/decision.ts'
import { serverFailure } from '../../src/logic/trash-report.ts'
import { noAnswerText } from '../../src/shared/feedback-text.ts'
import { failureReason } from '../../src/trash/trash-text.ts'
import { flow, idsOf, OTHER, PAIR, SINGLE } from './delete-fixtures.ts'
import { listingEntry, picturesOf } from './logic/listing-entries.ts'

describe('useDeleteFlow', () => {
	// spec: DELETE-002.1
	it('reviews the rejects with the loupe closed, rescues one as a decision and continues to their summary', () => {
		const { deleting, decided, loupe } = flow()

		deleting.review()
		expect(loupe.value).toBeNull()
		expect(deleting.dialog.value).toEqual({ kind: 'review' })
		expect(deleting.rejected.value).toEqual([PAIR, OTHER])

		deleting.rescue(OTHER!)
		expect(decided).toEqual([[{ kind: 'flag', flag: 'unflagged' }, [OTHER]]])

		deleting.continueToSummary()
		expect(deleting.dialog.value).toEqual({ kind: 'summary', pictures: [PAIR, OTHER], fromReview: true })
		deleting.backToReview()
		expect(deleting.dialog.value).toEqual({ kind: 'review' })
		deleting.close()
		expect(deleting.dialog.value).toBeNull()
	})

	// spec: DELETE-002.4
	it('says so instead of opening an empty review', () => {
		const { deleting, toasts } = flow()
		deleting.summarise([])
		deleting.rescue(PAIR!)
		const none = flow()
		none.pictures.value = [SINGLE!]

		none.deleting.review()

		expect(deleting.dialog.value).toBeNull()
		expect(none.deleting.dialog.value).toBeNull()
		expect(none.toasts).toEqual(['No rejected photos'])
		expect(toasts).toEqual([])
	})

	// spec: DELETE-002.13
	it('closes the dialog and shows the chosen photos in the frame of the press, before anything is awaited', async () => {
		const { deleting, shown, plans } = flow({ flush: () => new Promise(() => {}) })
		deleting.summarise([PAIR!])

		void deleting.confirm()

		expect(deleting.dialog.value).toBeNull()
		expect(shown.map(idsOf)).toEqual([[[2, 1]]])
		await flushPromises()
		expect(plans).toEqual([])
	})

	// spec: DELETE-002.7
	it('sends nothing without a summary, from the review step, or twice for one summary', async () => {
		const { deleting, shown } = flow()
		await deleting.confirm()
		deleting.review()
		await deleting.confirm()
		expect(shown).toEqual([])

		deleting.close()
		deleting.summarise([SINGLE!])
		await Promise.all([deleting.confirm(), deleting.confirm()])

		expect(shown.map(idsOf)).toEqual([[[4]]])
	})

	// spec: DELETE-002.8, DELETE-002.49
	it('plans exactly the chosen photos, whole, with their listing ETags and the flag each showed, and no other', async () => {
		const { deleting, plans } = flow()

		deleting.summarise([PAIR!, SINGLE!])
		await deleting.confirm()

		expect(plans).toEqual([{
			pictures: [
				{ id: 1, folder: '/Trip', files: [{ fileId: 2, etag: 'etag-2' }, { fileId: 1, etag: 'etag-1' }], bytes: 3072, flag: 'rejected' },
				{ id: 4, folder: '/Trip', files: [{ fileId: 4, etag: 'etag-4' }], bytes: 1024, flag: 'unflagged' },
			],
			names: new Map([[2, 'IMG_1.JPG'], [1, 'IMG_1.CR3'], [4, 'IMG_2.JPG']]),
			skipped: [],
		}])
	})

	// spec: XMP-003.30
	it('writes the waiting sidecars and waits for every write before it plans anything', async () => {
		let written = () => {}
		const { deleting, plans } = flow({ flush: () => new Promise<void>((resolve) => (written = resolve)) })
		deleting.summarise([PAIR!])

		const confirmed = deleting.confirm()
		await flushPromises()
		expect(plans).toEqual([])

		written()
		await confirmed
		expect(plans).toHaveLength(1)
	})

	// spec: DELETE-002.17
	it('sends the chosen pictures as honeycomb saved their sidecars, once the waiting sidecars are written', async () => {
		const own = { ...PAIR!, sidecars: [listingEntry(30, '/Trip/IMG_1.JPG.xmp', { etag: 'saved' })] }
		let written = false
		const { deleting, plans } = flow({
			flush: async () => {
				written = true
			},
			current: (picture) => (written && picture === PAIR ? own : picture),
		})
		deleting.summarise([PAIR!])

		await deleting.confirm()

		expect(plans[0]!.pictures[0]!.files).toEqual([{ fileId: 2, etag: 'etag-2' }, { fileId: 1, etag: 'etag-1' }, { fileId: 30, etag: 'saved' }])
	})

	// spec: DELETE-002.49
	it('leaves out a chosen photo picked while the flags were still saving, and says why', async () => {
		const made = flow({
			flush: async () => {
				made.flags.set(SINGLE, 'picked')
				made.flags.set(PAIR, 'unflagged')
			},
		})
		made.deleting.summarise([PAIR!, SINGLE!, OTHER!])

		await made.deleting.confirm()

		expect(idsOf(made.plans[0]!.pictures)).toEqual([[5]])
		expect(made.plans[0]!.skipped.map(({ picture, reason }) => [picture.id, reason])).toEqual([[1, 'decided'], [4, 'decided']])
	})

	// spec: DELETE-002.49
	it('still deletes a chosen photo rejected while the flags were still saving', async () => {
		const made = flow({
			flush: async () => {
				made.flags.set(SINGLE, 'rejected')
			},
		})
		made.deleting.summarise([SINGLE!])

		await made.deleting.confirm()

		expect(made.plans[0]!.pictures.map(({ id, flag }) => [id, flag])).toEqual([[4, 'rejected']])
	})
})

describe('useDeleteFlow: what an answer moved', () => {
	// spec: DELETE-002.8, DELETE-002.42
	it('takes the moved files out of the grid and the loupe, which shows the next photo', () => {
		const { deleting, pictures, loupe } = flow()

		deleting.takeOut([{ fileId: 2, result: 'trashed' }, { fileId: 1, result: 'trashed' }])

		expect(pictures.value).toEqual([SINGLE, OTHER])
		expect(loupe.value).toEqual({ pictures: [SINGLE], index: 0 })
	})

	// spec: DELETE-002.9
	it('keeps a picture that lost a member as what is left of it', () => {
		const { deleting, pictures } = flow()

		deleting.takeOut([{ fileId: 2, result: 'trashed' }])

		expect(pictures.value[0]).toMatchObject({ raw: { fileId: 1 }, rendered: null })
		expect(pictures.value).toHaveLength(3)
	})

	// spec: STATS-001.20
	it('tells once per run what it took out of the cull, by what was confirmed, and only files confirmed here', async () => {
		const { deleting, deletes } = flow()
		deleting.summarise([SINGLE!])
		await deleting.confirm()
		deleting.continueToSummary()
		await deleting.confirm()

		deleting.takeOut([{ fileId: 4, result: 'deleted' }])
		deleting.takeOut([{ fileId: 5, result: 'trashed' }, { fileId: 99, result: 'trashed' }])
		expect(deletes).toEqual([])
		deleting.ended()
		deleting.ended()

		expect(deletes.map(([files, kind]) => [kind, files.map(({ file, permanent }) => [file.entry.fileId, permanent])])).toEqual([['chosenPhotos', [[4, true]]], ['rejects', [[5, false]]]])
	})

	// spec: DELETE-002.43
	it('lists the open folder again after a restore of a run it took up, which it did not confirm itself', () => {
		const { deleting, reloads } = flow({ folderSet: () => ({ paths: ['/Trip'], subfolders: false }) })

		deleting.restored(new Set([99]), new Set(['/Elsewhere']))
		expect(reloads).toEqual([])
		deleting.restored(new Set([99]), new Set(['/Elsewhere', '/Trip']))
		expect(reloads).toEqual([1])
		deleting.restored(new Set(), new Set(['/Trip']))
		expect(reloads).toEqual([1])
	})

	// spec: DELETE-002.46
	it('lists the folder again after a restore of files this cull lost, and not for others', async () => {
		const { deleting, reloads } = flow()
		deleting.summarise([SINGLE!])
		await deleting.confirm()
		deleting.takeOut([{ fileId: 4, result: 'trashed' }])

		deleting.restored(new Set([99]), new Set(['/Elsewhere']))
		expect(reloads).toEqual([])
		deleting.restored(new Set([4]), new Set(['/Trip']))
		expect(reloads).toEqual([1])
	})
})

describe('useDeleteFlow: Remove RAWs', () => {
	const [KEEP, DROP, SHARED] = picturesOf([
		listingEntry(11, '/Trip/IMG_4.NEF', { mime: 'image/x-dcraw', size: 2048 }),
		listingEntry(12, '/Trip/IMG_4.JPG', { size: 1024 }),
		listingEntry(21, '/Trip/IMG_5.NEF', { mime: 'image/x-dcraw', size: 2048 }),
		listingEntry(22, '/Trip/IMG_5.JPG', { size: 1024 }),
		listingEntry(23, '/Trip/IMG_5.NEF.xmp', { mime: 'application/octet-stream', size: 1024 }),
		listingEntry(24, '/Trip/IMG_5.xmp', { mime: 'application/octet-stream', size: 1 }),
		listingEntry(31, '/Trip/IMG_6.NEF', { mime: 'image/x-dcraw', size: 1024 }),
		listingEntry(32, '/Trip/IMG_6.JPG', { size: 1024 }),
	]) as Picture<ListingEntry>[]

	/** A flow over KEEP (marked Keep RAW), DROP and SHARED, where `decide` toggles Keep RAW. */
	function rawFlow(extra: Partial<DeleteFlowContext> = {}) {
		const marked = shallowRef(new Set([KEEP!]))
		const made = flow({
			decisionOf: (picture) => ({ ...UNDECIDED, keepRaw: marked.value.has(picture) }),
			decide: (intent, chosen) => {
				expect(intent).toEqual({ kind: 'keepRaw' })
				const next = new Set(marked.value)
				chosen.forEach((picture) => (next.has(picture) ? next.delete(picture) : next.add(picture)))
				marked.value = next
			},
			...extra,
		})
		made.pictures.value = [KEEP!, DROP!, SHARED!]
		return { ...made, marked }
	}

	// spec: DELETE-003.1, DELETE-003.4, DELETE-003.6
	it('opens on the view, follows a Keep RAW toggle and plans only each RAW with its own sidecar and the JPEG it leaves', async () => {
		const { deleting, pictures, plans } = rawFlow()

		expect(deleting.rawRemovable.value).toBe(2)
		deleting.removeRaws()
		expect(deleting.rawRemoval.value).toMatchObject({ removed: [DROP, SHARED], kept: [KEEP] })

		deleting.toggleKeepRaw(SHARED!)
		expect(deleting.rawRemoval.value).toMatchObject({ removed: [DROP], kept: [KEEP, SHARED] })
		expect(deleting.rawRemovable.value).toBe(1)

		await deleting.confirm()

		expect(plans[0]!.pictures).toEqual([{ id: 21, folder: '/Trip', files: [{ fileId: 21, etag: 'etag-21' }, { fileId: 23, etag: 'etag-23' }], bytes: 3072, keep: [22] }])
		deleting.takeOut([{ fileId: 21, result: 'trashed' }, { fileId: 23, result: 'trashed' }])
		expect(pictures.value[1]).toMatchObject({ rendered: { fileId: 22 }, raw: null, sidecars: [{ fileId: 24 }] })
	})

	// spec: DELETE-003.17
	it('removes only the RAWs of the chosen pictures, skipping Keep RAW, and counts what it skips', async () => {
		const { deleting, plans } = rawFlow()

		expect(deleting.rawRemovableOf([KEEP!, DROP!])).toBe(1)
		expect(deleting.rawRemovableOf([KEEP!])).toBe(0)
		deleting.removeRawsOf([])
		expect(deleting.dialog.value).toBeNull()
		deleting.removeRawsOf([KEEP!, DROP!])
		expect(deleting.rawRemoval.value).toMatchObject({ removed: [DROP], kept: [KEEP], rejected: 0, singles: 0 })

		await deleting.confirm()

		expect(idsOf(plans[0]!.pictures)).toEqual([[21, 23]])
	})

	// spec: DELETE-003.11
	it('leaves out a RAW marked Keep RAW while its folder was checked', async () => {
		const made = rawFlow({
			check: async (chosen) => {
				made.marked.value = new Set([KEEP!, DROP!])
				return { passed: chosen, skipped: [] }
			},
		})
		made.deleting.removeRaws()

		await made.deleting.confirm()

		expect(idsOf(made.plans[0]!.pictures)).toEqual([[31]])
		expect(made.plans[0]!.skipped.map(({ picture, reason }) => [picture.id, reason])).toEqual([[21, 'notRemovable']])
	})

	// spec: DELETE-003.5
	it('has no removal without its summary open', () => {
		const { deleting } = rawFlow()

		deleting.summarise([KEEP!])

		expect(deleting.rawRemoval.value).toBeNull()
	})
})

describe('failureReason', () => {
	/** One text per result value the run can show; the record fails to compile for a value left out. */
	const WORDS: Record<TrashFailure, string> = {
		notFound: 'File is gone or no longer a photo; reload the folder',
		changed: 'File changed since the folder was listed; reload the folder, then delete again',
		notPermitted: 'You may not delete this file',
		noTrashBin: 'No trash bin on this storage',
		tooLarge: 'Larger than the trash bin allows',
		locked: 'File is locked (another process is writing to it)',
		skipped: 'Not tried, because another file of this photo failed',
		failed: 'Could not move the file to the trash bin',
		decisionChanged: 'No longer rejected; it stays in its folder',
		keeperChanged: 'The photo to keep changed; it stays in its folder',
		notOrphaned: 'Its photo is back, so the sidecar stays',
		version: 'It is a digiKam version, or its edit history could not be read; it stays in its folder',
		noAnswer: noAnswerText(),
		notSent: 'Not sent: an earlier request failed',
		notAccepted: 'The server did not take the delete, so nothing moved',
		unreachable: 'Could not reach the server, so the delete did not start',
		notStarted: 'honeycomb could not send the delete, so nothing moved',
		trashBinOff: 'The Nextcloud trash bin is off, and honeycomb deletes only into the trash bin',
		flagsSaving: 'Your flags are still saving, so nothing was deleted. Try again in a moment',
		stoppedFirst: 'Stopped before it was sent',
		protected: 'Deleting and moving is turned off by the administrator',
	}

	// spec: DELETE-005.50
	it.each(Object.entries(WORDS) as [TrashFailure, string][])('words %s', (result, reason) => {
		expect(failureReason(result)).toBe(reason)
	})

	// spec: DELETE-005.50
	it('gives no two results the same words, so the generic text stands for `failed` alone', () => {
		expect(new Set(Object.values(WORDS)).size).toBe(Object.keys(WORDS).length)
	})

	// spec: DELETE-005.50
	it('answers a result this client does not know as failed', () => {
		expect(serverFailure('somethingNew')).toBe('failed')
		expect(serverFailure('keeperChanged')).toBe('keeperChanged')
	})
})
