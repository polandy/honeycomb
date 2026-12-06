// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { WrittenState } from '../../src/logic/immich-write-plan.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { COUNTS, cullOn } from './immich-cull-fixtures.ts'
import { immichEntry } from './logic/immich-fixtures.ts'

const WRITTEN_PICK: WrittenState = { flag: 'picked', rating: 2, immichRating: 2 }

describe('useImmichCull pending assets', () => {
	// spec: IMMICH-004.32
	it('judges an asset pending by the decision shown now against what was last written, and by the write\'s results', async () => {
		const { cull, assets, counts } = cullOn()
		cull.open('andy-phone')
		assets[0]!.answer({
			entries: [immichEntry('written', { flag: 'picked', rating: 2, written: WRITTEN_PICK }), immichEntry('decided', { flag: 'picked' }), immichEntry('undecided')],
			nextCursor: null,
			previousCursor: null,
		})
		counts[0]!.answer(COUNTS)
		await flushPromises()
		const [written, decided, undecided] = cull.pictures.value
		const pending = () => cull.pictures.value.map(cull.pendingOf)

		expect(pending()).toEqual([false, true, false])
		cull.decide({ kind: 'rating', rating: 4 }, [written!])
		cull.decide({ kind: 'flag', flag: 'picked' }, [undecided!])
		expect(pending()).toEqual([true, true, true])
		cull.decide({ kind: 'rating', rating: 2 }, [written!])
		expect(pending()).toEqual([false, true, true])

		cull.wrote(new Map<string, WrittenState>([['decided', { flag: 'picked', rating: 0, immichRating: null }], ['unloaded', WRITTEN_PICK]]))
		expect(pending()).toEqual([false, false, true])
		expect(cull.pendingOf(decided!)).toBe(false)
	})

	// spec: IMMICH-004.44
	it('names each asset\'s write state: pending, written or nothing to write', async () => {
		const { cull, assets, counts } = cullOn()
		cull.open('andy-phone')
		assets[0]!.answer({
			entries: [immichEntry('written', { flag: 'picked', rating: 2, written: WRITTEN_PICK }), immichEntry('decided', { flag: 'picked' }), immichEntry('undecided')],
			nextCursor: null,
			previousCursor: null,
		})
		counts[0]!.answer(COUNTS)
		await flushPromises()
		const [written, , undecided] = cull.pictures.value
		const states = () => cull.pictures.value.map(cull.writeStateOf)

		expect(states()).toEqual(['written', 'pending', 'nothing'])
		cull.decide({ kind: 'rating', rating: 4 }, [written!])
		cull.decide({ kind: 'flag', flag: 'rejected' }, [undecided!])
		expect(states()).toEqual(['pending', 'pending', 'pending'])
	})

	// spec: IMMICH-004.32
	it('forgets the write\'s results when another connection opens', async () => {
		const { cull, assets, counts } = cullOn()
		cull.wrote(new Map<string, WrittenState>([['decided', { flag: 'picked', rating: 0, immichRating: null }]]))
		cull.open('andy-phone')
		assets[0]!.answer({ entries: [immichEntry('decided', { flag: 'picked' })], nextCursor: null, previousCursor: null })
		counts[0]!.answer(COUNTS)
		await flushPromises()

		expect(cull.pictures.value.map(cull.pendingOf)).toEqual([true])
	})

	// spec: IMMICH-004.35
	it('drops the assets moved to the Immich trash from the grid and asks the counts again', async () => {
		const { cull, assets, counts } = cullOn()
		cull.open('andy-phone')
		assets[0]!.answer({ entries: [immichEntry('kept'), immichEntry('trashed'), immichEntry('other')], nextCursor: null, previousCursor: null })
		counts[0]!.answer(COUNTS)
		await flushPromises()

		cull.removeAssets(new Set(['trashed', 'unloaded']))
		await flushPromises()

		expect(cull.list.value.entries.map(({ assetId }) => assetId)).toEqual(['kept', 'other'])
		expect(counts).toHaveLength(2)
	})
})
