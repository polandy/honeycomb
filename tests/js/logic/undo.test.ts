// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision } from '../../../src/logic/decision.ts'

import { describe, expect, it } from 'vitest'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { applyStep, clearEntry, NO_HISTORY, pickRestEntry, pushUndo, recordStep, redoStep, reductionEntry, seriesStep, stepFileId, tagStep, UNDO_LIMIT, undoEntry, undoStep } from '../../../src/logic/undo.ts'
import { listingEntry, pictureOf } from './listing-entries.ts'

const PAIR = pictureOf(listingEntry(1, '/P/A.JPG'), listingEntry(2, '/P/A.NEF', { mime: 'image/x-dcraw' }))
const JPEG = pictureOf(listingEntry(3, '/P/B.JPG'))
const decided = (fields: Partial<Decision>): Decision => ({ ...UNDECIDED, ...fields })

describe('undoEntry', () => {
	// spec: KEYS-001.11
	it('names the pictures the change alters, with the rows it writes and the rows that put them back', () => {
		const entry = undoEntry([
			{ picture: PAIR, decision: decided({ flag: 'picked', rating: 2 }) },
			{ picture: JPEG, decision: decided({ flag: 'rejected' }) },
		], { flag: 'rejected' })

		expect(entry).toEqual({
			kind: 'decision',
			change: { flag: 'rejected' },
			names: ['A'],
			after: [{ fileId: 1, ...decided({ flag: 'rejected', rating: 2 }) }, { fileId: 2, ...decided({ flag: 'rejected', rating: 2 }) }],
			before: [{ fileId: 1, ...decided({ flag: 'picked', rating: 2 }) }, { fileId: 2, ...decided({ flag: 'picked', rating: 2 }) }],
		})
	})

	// spec: KEYS-001.11
	it('names only the pairs for Keep RAW', () => {
		const entry = undoEntry([{ picture: PAIR, decision: UNDECIDED }, { picture: JPEG, decision: UNDECIDED }], { keepRaw: true })

		expect(entry?.names).toEqual(['A'])
	})

	// spec: KEYS-001.11
	it('is null when the change alters nothing', () => {
		expect(undoEntry([{ picture: JPEG, decision: decided({ rating: 3 }) }], { rating: 3 })).toBeNull()
	})
})

describe('pickRestEntry', () => {
	const C = pictureOf(listingEntry(4, '/P/C.JPG'))

	// spec: KEYS-001.13
	it('counts as rejected only the others that were not rejected before', () => {
		const entry = pickRestEntry({ picture: JPEG, decision: decided({ flag: 'picked' }) }, [{ picture: PAIR, decision: decided({ flag: 'rejected' }) }, { picture: C, decision: UNDECIDED }])

		expect(entry).toMatchObject({ kind: 'pickRest', rejected: 1, names: ['C'] })
	})

	// spec: SERIES-001.9
	it('picks the one picture and rejects the rest in one step that puts back every flag', () => {
		const entry = pickRestEntry(
			{ picture: JPEG, decision: UNDECIDED },
			[{ picture: PAIR, decision: decided({ rating: 2 }) }, { picture: C, decision: decided({ flag: 'picked' }) }],
		)

		expect(entry).toEqual({
			kind: 'pickRest',
			rejected: 2,
			names: ['B', 'A', 'C'],
			after: [
				{ fileId: 3, ...decided({ flag: 'picked' }) },
				{ fileId: 1, ...decided({ flag: 'rejected', rating: 2 }) },
				{ fileId: 2, ...decided({ flag: 'rejected', rating: 2 }) },
				{ fileId: 4, ...decided({ flag: 'rejected' }) },
			],
			before: [
				{ fileId: 3, ...UNDECIDED },
				{ fileId: 1, ...decided({ rating: 2 }) },
				{ fileId: 2, ...decided({ rating: 2 }) },
				{ fileId: 4, ...decided({ flag: 'picked' }) },
			],
		})
	})

	// spec: SERIES-001.9
	it('leaves out what already stands and is null when nothing changes', () => {
		const picked = { picture: JPEG, decision: decided({ flag: 'picked' }) }

		expect(pickRestEntry(picked, [{ picture: C, decision: UNDECIDED }])?.names).toEqual(['C'])
		expect(pickRestEntry(picked, [{ picture: C, decision: decided({ flag: 'rejected' }) }])).toBeNull()
	})
})

describe('reductionEntry', () => {
	const C = pictureOf(listingEntry(4, '/P/C.JPG'))
	const D = pictureOf(listingEntry(5, '/P/D.JPG'))

	// spec: SERIES-008.5
	it('picks the sharpest of each series and rejects the rest in one step that puts back every flag', () => {
		const entry = reductionEntry([
			{ picked: { picture: JPEG, decision: UNDECIDED }, rest: [{ picture: PAIR, decision: decided({ rating: 2 }) }] },
			{ picked: { picture: C, decision: decided({ flag: 'picked' }) }, rest: [{ picture: D, decision: UNDECIDED }] },
		])

		expect(entry).toEqual({
			kind: 'reduction',
			series: 2,
			rejected: 2,
			names: ['B', 'A', 'D'],
			after: [
				{ fileId: 3, ...decided({ flag: 'picked' }) },
				{ fileId: 1, ...decided({ flag: 'rejected', rating: 2 }) },
				{ fileId: 2, ...decided({ flag: 'rejected', rating: 2 }) },
				{ fileId: 5, ...decided({ flag: 'rejected' }) },
			],
			before: [
				{ fileId: 3, ...UNDECIDED },
				{ fileId: 1, ...decided({ rating: 2 }) },
				{ fileId: 2, ...decided({ rating: 2 }) },
				{ fileId: 5, ...UNDECIDED },
			],
		})
	})

	it('is null when nothing changes', () => {
		expect(reductionEntry([])).toBeNull()
		expect(reductionEntry([{ picked: { picture: JPEG, decision: decided({ flag: 'picked' }) }, rest: [{ picture: C, decision: decided({ flag: 'rejected' }) }] }])).toBeNull()
	})
})

describe('tagStep', () => {
	const tagged = new Map([['A', ['Sunrise']], ['B', []]])
	const tagsOf = (picture: { baseName: string }) => tagged.get(picture.baseName)!

	// spec: TAGS-003.10
	it('keeps the tag change and the pictures it alters', () => {
		const step = tagStep([PAIR, JPEG], tagsOf, { added: ['Sunrise'], removed: [] })

		expect(step).toEqual({ kind: 'tags', change: { added: ['Sunrise'], removed: [] }, names: ['B'], pictures: [JPEG] })
	})

	// spec: TAGS-003.10
	it('is null when the change alters nothing', () => {
		expect(tagStep([PAIR], tagsOf, { added: ['Sunrise'], removed: [] })).toBeNull()
	})
})

describe('seriesStep', () => {
	// spec: SERIES-005.10, SERIES-005.13
	it('keeps the edit, the names of the pictures it acts on and its rows', () => {
		const change = { after: [{ fileId: 3, place: 'keptOut' as const }], before: [{ fileId: 3, place: 'loose' as const }] }

		expect(seriesStep('remove', [JPEG], change, 1)).toEqual({ kind: 'series', edit: 'remove', names: ['B'], series: 1, ...change })
	})
})

describe('applyStep', () => {
	const calls: string[] = []
	const effect = (step: { kind: string }, back: boolean) => {
		calls.push(`${step.kind} ${back}`)
	}
	const effects = { decision: effect, pickRest: effect, reduction: effect, tags: effect, series: effect, edit: effect }

	it('hands each step to the effect of its kind, forward or back', () => {
		const tags = tagStep([JPEG], () => [], { added: ['Sunrise'], removed: [] })!
		const decision = undoEntry([{ picture: JPEG, decision: UNDECIDED }], { flag: 'picked' })!
		const pickRest = pickRestEntry({ picture: PAIR, decision: UNDECIDED }, [{ picture: JPEG, decision: UNDECIDED }])!

		applyStep(effects, tags, false)
		applyStep(effects, decision, true)
		applyStep(effects, pickRest, false)
		applyStep(effects, seriesStep('dissolve', [JPEG], { after: [], before: [] }, 1), true)

		expect(calls).toEqual(['tags false', 'decision true', 'pickRest false', 'series true'])
	})
})

describe('pushUndo', () => {
	// spec: KEYS-001.11
	it('adds the entry last and keeps the most recent steps only', () => {
		const entry = undoEntry([{ picture: JPEG, decision: UNDECIDED }], { rating: 1 })!
		const full = Array.from({ length: UNDO_LIMIT }, (_, at) => ({ ...entry, names: [String(at)] }))

		expect(pushUndo([], entry)).toEqual([entry])
		const pushed = pushUndo(full, entry)
		expect(pushed).toHaveLength(UNDO_LIMIT)
		expect(pushed[0]!.names).toEqual(['1'])
		expect(pushed.at(-1)).toBe(entry)
		expect(UNDO_LIMIT).toBe(50)
	})
})

describe('undo and redo steps', () => {
	const step = (rating: number) => undoEntry([{ picture: JPEG, decision: UNDECIDED }], { rating })!

	// spec: KEYS-001.10
	it('moves a step to redo on undo and back on redo', () => {
		const recorded = recordStep(recordStep(NO_HISTORY, step(1)), step(2))
		const undone = undoStep(recorded)!
		expect(undone.entry).toEqual(step(2))
		expect(undone.history).toEqual({ done: [step(1)], undone: [step(2)] })
		const redone = redoStep(undone.history)!
		expect(redone.entry).toEqual(step(2))
		expect(redone.history).toEqual({ done: [step(1), step(2)], undone: [] })
	})

	// spec: KEYS-001.10
	it('has nothing to undo or redo on empty stacks', () => {
		expect(undoStep(NO_HISTORY)).toBeNull()
		expect(redoStep(NO_HISTORY)).toBeNull()
	})

	// spec: KEYS-001.11
	it('clears redo on a new decision', () => {
		const undone = undoStep(recordStep(NO_HISTORY, step(1)))!.history
		expect(redoStep(recordStep(undone, step(3)))).toBeNull()
	})

	it('keeps the limit on redo', () => {
		const full = { done: Array.from({ length: UNDO_LIMIT }, (_, at) => step(at % 6)), undone: [step(5)] }
		expect(redoStep(full)!.history.done).toHaveLength(UNDO_LIMIT)
	})
})

describe('clearEntry', () => {
	// spec: GRID-001.22
	it('resets the flag and Keep RAW of a pair and only the flag of a single, as one step', () => {
		const entry = clearEntry([
			{ picture: PAIR, decision: decided({ flag: 'picked', keepRaw: true, rating: 2 }) },
			{ picture: JPEG, decision: decided({ flag: 'rejected', keepRaw: true }) },
		])

		expect(entry).toEqual({
			kind: 'decision',
			change: { flag: 'unflagged', keepRaw: false },
			names: ['A', 'B'],
			after: [{ fileId: 1, ...decided({ rating: 2 }) }, { fileId: 2, ...decided({ rating: 2 }) }, { fileId: 3, ...decided({ keepRaw: true }) }],
			before: [{ fileId: 1, ...decided({ flag: 'picked', keepRaw: true, rating: 2 }) }, { fileId: 2, ...decided({ flag: 'picked', keepRaw: true, rating: 2 }) }, { fileId: 3, ...decided({ flag: 'rejected', keepRaw: true }) }],
		})
	})

	// spec: GRID-001.22
	it('is null when nothing is flagged', () => {
		expect(clearEntry([{ picture: JPEG, decision: decided({ rating: 3 }) }])).toBeNull()
	})
})

describe('stepFileId', () => {
	// spec: LOUPE-002.25
	it('gives the first file a step of decisions changed, null for a tag or series step', () => {
		expect(stepFileId(undoEntry([{ picture: JPEG, decision: UNDECIDED }, { picture: PAIR, decision: UNDECIDED }], { flag: 'rejected' })!)).toBe(3)
		expect(stepFileId(pickRestEntry({ picture: PAIR, decision: UNDECIDED }, [{ picture: JPEG, decision: UNDECIDED }])!)).toBe(1)
		expect(stepFileId(tagStep([JPEG], () => [], { added: ['Sunrise'], removed: [] })!)).toBeNull()
	})
})
