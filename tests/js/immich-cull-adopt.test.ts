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
		expect(cull.counts.value!.ratings).toEqual({ 3: 1 })
		expect(cull.decidedAssets.value).toEqual(new Map([['a1', expect.objectContaining({ rating: 3 })]]))
		cull.undo()
		expect(cull.decisionOf(first!).rating).toBe(3)
		expect(saves).toEqual([])
		expect(toast.show).not.toHaveBeenCalled()
	})
})
