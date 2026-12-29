// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision } from '../../../src/logic/decision.ts'

import { describe, expect, it } from 'vitest'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { failedFields, redoIntent, retryPlan, withFailed } from '../../../src/logic/failed-writes.ts'

const PICKED: Decision = { ...UNDECIDED, flag: 'picked' }
const shown = (rows: Record<number, Decision>) => (fileId: number) => rows[fileId] ?? null

describe('failed writes', () => {
	// spec: BROWSE-003.32
	it('decides a taken back value again and writes a lagging sidecar again', () => {
		const taken = failedFields([{ fileId: 1, ...PICKED }], ['flag'], new Map([[1, UNDECIDED]]))
		const lagging = failedFields([{ fileId: 2, ...PICKED }], ['flag'], new Map([[2, PICKED]]))

		const plan = retryPlan(withFailed(withFailed(new Map(), taken), lagging), shown({ 1: UNDECIDED, 2: PICKED }))

		expect(plan).toEqual({ redo: [{ field: 'flag', to: 'picked', fileIds: [1] }], rewrite: [{ fields: ['flag'], fileIds: [2] }] })
	})

	// spec: BROWSE-003.32
	it('leaves a value changed since, and a photo not listed, alone', () => {
		const failed = withFailed(new Map(), [
			...failedFields([{ fileId: 1, ...PICKED }, { fileId: 3, ...PICKED }], ['flag'], new Map([[1, UNDECIDED], [3, UNDECIDED]])),
			...failedFields([{ fileId: 2, ...PICKED }], ['flag'], new Map([[2, PICKED]])),
		])

		const plan = retryPlan(failed, shown({ 1: PICKED, 2: UNDECIDED }))

		expect(plan).toBeNull()
	})

	// spec: BROWSE-003.32
	it('keeps the newest failure of a file and field, and groups equal values', () => {
		const first = failedFields([{ fileId: 1, ...UNDECIDED, rating: 2 }], ['rating'], new Map([[1, UNDECIDED]]))
		const newer = failedFields([{ fileId: 1, ...UNDECIDED, rating: 4 }, { fileId: 2, ...UNDECIDED, rating: 4 }], ['rating'], new Map())

		const plan = retryPlan(withFailed(withFailed(new Map(), first), newer), shown({ 1: UNDECIDED, 2: UNDECIDED }))

		expect(plan?.redo).toEqual([{ field: 'rating', to: 4, fileIds: [1, 2] }])
	})

	// spec: BROWSE-003.32
	it('writes each file only its own lagging fields', () => {
		const rated: Decision = { ...PICKED, rating: 2 }
		const failed = withFailed(new Map(), [
			...failedFields([{ fileId: 1, ...rated }], ['flag'], new Map([[1, rated]])),
			...failedFields([{ fileId: 2, ...rated }], ['rating'], new Map([[2, rated]])),
		])

		expect(retryPlan(failed, shown({ 1: rated, 2: rated }))?.rewrite).toEqual([{ fields: ['flag'], fileIds: [1] }, { fields: ['rating'], fileIds: [2] }])
	})

	// spec: BROWSE-003.32, XMP-003.43
	it('writes no flag to a sidecar once flags are not written through', () => {
		const failed = withFailed(new Map(), failedFields([{ fileId: 1, ...PICKED }], ['flag'], new Map([[1, PICKED]])))

		expect(retryPlan(failed, shown({ 1: PICKED }), () => false)).toBeNull()
	})

	// spec: BROWSE-003.32
	it.each([
		['flag', 'rejected', { kind: 'flag', flag: 'rejected' }],
		['rating', 0, { kind: 'rating', rating: 0 }],
		['colourLabel', null, { kind: 'colourLabel', colourLabel: null }],
		['keepRaw', true, { kind: 'keepRaw' }],
	] as const)('decides %s again as the intent of its value', (field, to, intent) => {
		expect(redoIntent(field, to)).toEqual(intent)
	})
})
