// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { COUNTS, cullOn, page } from './immich-cull-fixtures.ts'

describe('useImmichCull adopting ratings', () => {
	// spec: IMMICH-004.29
	it('shows a rating kept from Immich on a loaded asset with no save and no undo step, and moves the counts', async () => {
		const { cull, assets, counts, saves, toast } = cullOn()
		cull.open('andy-phone')
		assets[0]!.answer(page(['a1', 'a2']))
		counts[0]!.answer(COUNTS)
		await flushPromises()
		const [first, second] = cull.pictures.value

		cull.adopt([{ assetId: 'a1', rating: 3 }, { assetId: 'unloaded', rating: 2 }])

		expect(cull.decisionOf(first!)).toMatchObject({ rating: 3, flag: 'unflagged' })
		expect(cull.decisionOf(second!).rating).toBe(0)
		expect(cull.counts.value!.ratings[3]).toBe(1)
		expect(cull.decidedAssets.value).toEqual(new Map([['a1', expect.objectContaining({ rating: 3 })]]))
		cull.undo()
		expect(cull.decisionOf(first!).rating).toBe(3)
		expect(saves).toEqual([])
		expect(toast.show).not.toHaveBeenCalled()
	})
})

describe('useImmichCull restoring from the trash', () => {
	// spec: IMMICH-004.33
	it('shows the restored assets unflagged and not pending with no save, and moves the counts', async () => {
		const { cull, assets, counts, saves } = cullOn()
		cull.open('andy-phone')
		assets[0]!.answer(page(['a1', 'a2']))
		counts[0]!.answer(COUNTS)
		await flushPromises()
		const [first, second] = cull.pictures.value
		cull.decide({ kind: 'flag', flag: 'rejected' }, [first!])
		cull.decide({ kind: 'rating', rating: 2 }, [first!])
		const rejected = cull.counts.value!.flags.rejected
		const saved = saves.length

		cull.restored(new Map([['a1', { flag: 'unflagged', rating: 2, immichRating: null }], ['unloaded', { flag: 'unflagged', rating: 0, immichRating: null }]]))

		expect(cull.decisionOf(first!)).toMatchObject({ flag: 'unflagged', rating: 2 })
		expect(cull.pendingOf(first!)).toBe(false)
		expect(cull.decisionOf(second!).flag).toBe('unflagged')
		expect(cull.counts.value!.flags.rejected).toBe(rejected - 1)
		expect(saves).toHaveLength(saved)
	})
	// spec: IMMICH-004.33
	it('keeps a pick made since the trash, written as the server saved it, and not pending', async () => {
		const { cull, assets, counts } = cullOn()
		cull.open('andy-phone')
		assets[0]!.answer(page(['a1']))
		counts[0]!.answer(COUNTS)
		await flushPromises()
		const [first] = cull.pictures.value
		cull.decide({ kind: 'flag', flag: 'picked' }, [first!])
		cull.decide({ kind: 'rating', rating: 4 }, [first!])

		cull.restored(new Map([['a1', { flag: 'unflagged', rating: 2, immichRating: 2 }]]))

		expect(cull.decisionOf(first!)).toMatchObject({ flag: 'picked', rating: 4 })
		expect(cull.pendingOf(first!)).toBe(false)
	})
})
