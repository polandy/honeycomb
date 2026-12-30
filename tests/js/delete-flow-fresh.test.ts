// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { Picture } from '../../src/logic/pairing.ts'
import type { FreshCheck } from '../../src/trash/delete-flow.ts'

import { describe, expect, it } from 'vitest'
import { DEFAULT_PAIRING_SETTINGS, SEPARATE_SUBFOLDERS } from '../../src/logic/pairing.ts'
import { skipReason } from '../../src/trash/trash-text.ts'
import { flow, idsOf, OTHER, PAIR, SINGLE } from './delete-fixtures.ts'
import { listingEntry, pictureOf, picturesOf } from './logic/listing-entries.ts'

const SUBFOLDERS = { ...DEFAULT_PAIRING_SETTINGS, folderMode: { kind: SEPARATE_SUBFOLDERS, rawSubfolder: 'RAW', renderedSubfolder: 'JPEG' } } as const

const FRESH_PAIR = pictureOf(...[PAIR!.raw!, PAIR!.rendered!], listingEntry(3, '/Trip/IMG_1.CR3.xmp', { size: 100 }))

describe('useDeleteFlow, deleting by decision', () => {
	// spec: DELETE-002.26, DELETE-002.28
	it('lists the review\'s pictures afresh after the flush and plans the fresh files, the changed photo left out', async () => {
		const steps: string[] = []
		const checked: unknown[] = []
		const { deleting, plans } = flow({
			flush: async () => {
				steps.push('flush')
			},
			check: async (pictures: readonly Picture<ListingEntry>[], decisionFlow: string): Promise<FreshCheck> => {
				steps.push('check')
				checked.push([pictures, decisionFlow])
				return { passed: [PAIR!], skipped: [{ picture: OTHER!, reason: 'changed' }] }
			},
		})

		deleting.continueToSummary()
		await deleting.confirm()

		expect(steps).toEqual(['flush', 'check'])
		expect(checked).toEqual([[[PAIR, OTHER], 'rejects']])
		expect(idsOf(plans[0]!.pictures)).toEqual([[2, 1]])
		expect(plans[0]!.pictures[0]).not.toHaveProperty('flag')
		expect(plans[0]!.skipped.map(({ picture, reason }) => [picture.id, reason])).toEqual([[5, 'changed']])
	})

	// spec: DELETE-002.26
	it('sends the files of the fresh listing, a sidecar made since included', async () => {
		const made = flow({
			check: async () => {
				made.flags.set(FRESH_PAIR, 'rejected')
				return { passed: [FRESH_PAIR], skipped: [] }
			},
		})

		made.deleting.continueToSummary()
		await made.deleting.confirm()

		expect(made.plans[0]!.pictures[0]!.files).toEqual([{ fileId: 2, etag: 'etag-2' }, { fileId: 1, etag: 'etag-1' }, { fileId: 3, etag: 'etag-3' }])
		expect(made.plans[0]!.names.get(3)).toBe('IMG_1.CR3.xmp')
	})

	// spec: DELETE-002.49
	it('leaves out a reject rescued while its folder was listed again', async () => {
		const made = flow({
			check: async (pictures) => {
				made.flags.set(PAIR, 'unflagged')
				return { passed: pictures, skipped: [] }
			},
		})

		made.deleting.continueToSummary()
		await made.deleting.confirm()

		expect(idsOf(made.plans[0]!.pictures)).toEqual([[5]])
		expect(made.plans[0]!.skipped.map(({ picture, reason }) => [picture.id, reason])).toEqual([[1, 'notRejected']])
	})

	// spec: DELETE-002.16, DELETE-002.27
	it('plans nothing when every picture is skipped', async () => {
		const { deleting, plans } = flow({ check: async (pictures) => ({ passed: [], skipped: pictures.map((picture) => ({ picture, reason: 'unlisted' })) }) })

		deleting.continueToSummary()
		await deleting.confirm()

		expect(plans[0]!.pictures).toEqual([])
		expect(plans[0]!.skipped.map(({ reason }) => reason)).toEqual(['unlisted', 'unlisted'])
	})

	// spec: DELETE-002.17
	it('deletes the chosen pictures without the check', async () => {
		const checked: unknown[] = []
		const { deleting, plans } = flow({
			check: async (pictures) => {
				checked.push(pictures)
				return { passed: [], skipped: [] }
			},
		})

		deleting.summarise([SINGLE!])
		await deleting.confirm()

		expect(checked).toEqual([])
		expect(idsOf(plans[0]!.pictures)).toEqual([[4]])
	})

	// spec: DELETE-002.13
	it('reads the open listing once for a delete of any size', async () => {
		const many = picturesOf(Array.from({ length: 50 }, (_, index) => listingEntry(index + 1, `/Trip/IMG_${index + 1}.JPG`)))
		let reads = 0
		const { deleting, plans } = flow({
			pictures: () => {
				reads += 1
				return many
			},
			flush: async () => {
				reads = 0
			},
		})
		deleting.summarise(many)
		await deleting.confirm()

		expect([plans[0]!.pictures.length, reads]).toEqual([50, 1])
	})

	// spec: DELETE-001.27
	it('names the JPEG each RAW leaves behind and, in separate subfolders, the subfolder names of the mode', async () => {
		const pairs = picturesOf([
			listingEntry(1, '/Trip/RAW/IMG_1.CR3', { mime: 'image/x-dcraw' }),
			listingEntry(2, '/Trip/JPEG/IMG_1.JPG'),
			listingEntry(6, '/Trip/RAW/IMG_2.CR3', { mime: 'image/x-dcraw' }),
			listingEntry(7, '/Trip/JPEG/IMG_2.JPG'),
		], SUBFOLDERS)
		const apart = flow({ pairing: () => SUBFOLDERS })
		apart.pictures.value = pairs
		apart.deleting.removeRaws()
		await apart.deleting.confirm()
		expect(apart.plans[0]!.pictures.map(({ id, keep, subfolders }) => [id, keep, subfolders])).toEqual([[1, [2], ['RAW', 'JPEG']], [6, [7], ['RAW', 'JPEG']]])

		const together = flow()
		together.pictures.value = [FRESH_PAIR]
		together.deleting.removeRaws()
		await together.deleting.confirm()
		expect(together.plans[0]!.pictures[0]).toMatchObject({ id: 1, keep: [2] })
		expect(together.plans[0]!.pictures[0]).not.toHaveProperty('subfolders')
	})
})

// spec: DELETE-002.16
describe('skipReason', () => {
	it.each([
		['changed', 'Its files changed since the folder was listed; reload the folder'],
		['unlisted', 'Its folder could not be listed again'],
		['notRejected', 'No longer rejected'],
		['notRemovable', 'Now rejected, kept with Keep RAW or without its JPEG'],
		['decided', 'Its flag changed after you chose Delete'],
		['jpegSidecar', 'The JPEG sidecar could not be written, so the RAW stays'],
	] as const)('words %s', (reason, text) => {
		expect(skipReason(reason)).toBe(text)
	})
})
