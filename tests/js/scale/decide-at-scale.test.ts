// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CullWrite } from '../../../src/cull/cull-core.ts'
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'
import type { Filters } from '../../../src/logic/picture-filter.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { useCullSteps } from '../../../src/cull/cull-core.ts'
import { useCullFlags } from '../../../src/cull/cull-flags.ts'
import { useCullView } from '../../../src/cull/cull-view.ts'
import { useCullWrites } from '../../../src/cull/cull-writes.ts'
import { FLAGS, UNDECIDED } from '../../../src/logic/decision.ts'
import { DEFAULT_FILTERS } from '../../../src/logic/picture-filter.ts'
import { pictureIndex } from '../../../src/logic/picture-index.ts'
import { PICTURE_CAP } from '../../../src/logic/picture-order.ts'
import { fakeFlags } from '../app-cull.ts'
import { countedArray, countedMap } from './counted.ts'
import { pairedPictures } from './scale-fixture.ts'

/** The most picture reads one decision may make through the write path, however many pictures are listed. */
const READS_PER_DECISION = 4
/** The most picture reads per decided picture a select-all may make. */
const READS_PER_PICTURE = 4

const listing = pairedPictures(PICTURE_CAP)

/** The folder cull's write path over the counted listing and its index, built once as for a listing: its steps, the flag saves and sidecar writes it sent, and its picture reads. */
function writePath() {
	const pictures = countedArray(listing)
	const index = countedMap(pictureIndex(listing))
	const flags = fakeFlags()
	const sidecarWrites: (readonly Picture<ListingEntry>[])[] = []
	const steps = useCullSteps({
		storedOf: () => UNDECIDED,
		write: (change) => store(change),
		effects: () => undefined,
	})
	const writes = useCullWrites(useCullFlags(flags.api), {
		read: async () => ({ decided: [], tagged: [], rows: new Map() }),
		write: async (written) => {
			sidecarWrites.push(written)
			return { written: written.length, failed: [] }
		},
		writeTags: async () => ({ written: 0, failed: [] }),
	}, { decisions: steps, pictureOf: (fileId) => index.value.get(fileId), writesThrough: () => true, writeFlags: () => true, onFlagsNotSaved: () => undefined, redo: () => undefined })
	/** Hands a step's rows to the writes, as the cull does. */
	function store({ to, before, back }: CullWrite) {
		writes.write(to, before, back ? -1 : 1)
	}
	return { steps, saves: flags.saves, sidecarWrites, pictures, reads: () => pictures.reads() + index.reads() }
}

/** The view of the listing over the write path's steps under the filters, counting the name comparisons and the decisions it asks. */
function viewOn(steps: ReturnType<typeof writePath>['steps'], filters: Filters) {
	let asked = 0
	const compareNames = vi.fn(new Intl.Collator('en', { numeric: true }).compare)
	const view = useCullView({
		pictures: () => listing,
		filters: () => filters,
		sortOrder: () => 'file-name',
		grouped: () => false,
		compareNames,
		decisionOf: (picture) => (asked += 1, steps.decisionOf(picture)),
		tagsOf: () => [],
		isStepped: steps.isStepped,
	})
	return { view, compareNames, asked: () => asked, reset: () => (compareNames.mockClear(), asked = 0) }
}

/** How many maps and sets of at least `size` entries `run` builds from an iterable. */
async function largeCopies(size: number, run: () => Promise<void>): Promise<number> {
	let copies = 0
	const count = (built: { readonly size: number }) => (copies += built.size >= size ? 1 : 0)
	class CountedMap<K, V> extends Map<K, V> {
		constructor(entries?: Iterable<readonly [K, V]> | null) {
			super(entries)
			count(this)
		}
	}
	class CountedSet<T> extends Set<T> {
		constructor(values?: Iterable<T> | null) {
			super(values)
			count(this)
		}
	}
	vi.stubGlobal('Map', CountedMap)
	vi.stubGlobal('Set', CountedSet)
	try {
		await run()
	} finally {
		vi.unstubAllGlobals()
	}
	return copies
}

describe('deciding at the picture cap', () => {
	it('reads a bounded number of pictures to write one decision, not the whole listing', async () => {
		const { steps, saves, sidecarWrites, reads } = writePath()

		steps.decide({ kind: 'flag', flag: 'picked' }, [listing[PICTURE_CAP - 1]!])
		await flushPromises()

		expect(reads()).toBeLessThanOrEqual(READS_PER_DECISION)
		expect(saves).toHaveLength(1)
		expect(sidecarWrites).toEqual([[listing[PICTURE_CAP - 1]]])
	})

	it('sends one flag save and one sidecar write for a select-all, reading each picture a bounded number of times', async () => {
		const { steps, saves, sidecarWrites, pictures, reads } = writePath()

		steps.decide({ kind: 'flag', flag: 'rejected' }, pictures.value)
		await flushPromises()

		expect(reads()).toBeLessThanOrEqual(READS_PER_PICTURE * PICTURE_CAP)
		expect(saves.map((save) => save.length)).toEqual([2 * PICTURE_CAP])
		expect(sidecarWrites.map((written) => written.length)).toEqual([PICTURE_CAP])
	})

	it('copies no map or set of the listing\'s size for one decision after a select-all', async () => {
		const { steps } = writePath()
		const { view } = viewOn(steps, DEFAULT_FILTERS)
		steps.decide({ kind: 'flag', flag: 'picked' }, listing)
		await flushPromises()
		expect(view.value).toHaveLength(PICTURE_CAP)

		const copies = await largeCopies(PICTURE_CAP, async () => {
			steps.decide({ kind: 'rating', rating: 3 }, [listing[0]!])
			expect(view.value).toHaveLength(PICTURE_CAP)
			steps.undo()
			await flushPromises()
		})

		expect(copies).toBe(0)
	})

	it('filters a decision-dependent view again in one pass over the pictures, without sorting', () => {
		const { steps } = writePath()
		const { view, compareNames, asked, reset } = viewOn(steps, DEFAULT_FILTERS)
		expect(view.value).toHaveLength(PICTURE_CAP)
		reset()

		steps.decide({ kind: 'flag', flag: 'rejected' }, [listing[PICTURE_CAP - 1]!])

		expect(view.value).toHaveLength(PICTURE_CAP)
		expect(asked()).toBeLessThanOrEqual(PICTURE_CAP)
		expect(compareNames).not.toHaveBeenCalled()
	})

	it('leaves the view untouched by a decision when no filter looks at decisions', () => {
		const { steps } = writePath()
		const { view, compareNames, asked, reset } = viewOn(steps, { ...DEFAULT_FILTERS, flags: new Set(FLAGS) })
		const shown = view.value
		reset()

		steps.decide({ kind: 'flag', flag: 'rejected' }, [listing[0]!])

		expect(view.value).toBe(shown)
		expect(asked()).toBe(0)
		expect(compareNames).not.toHaveBeenCalled()
	})
})
