// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Filters } from '../../src/logic/picture-filter.ts'

import { describe, expect, it, vi } from 'vitest'
import { shallowRef } from 'vue'
import { useCullSteps } from '../../src/cull/cull-core.ts'
import { useCullView } from '../../src/cull/cull-view.ts'
import { FLAGS, UNDECIDED } from '../../src/logic/decision.ts'
import { DEFAULT_FILTERS, filterPictures } from '../../src/logic/picture-filter.ts'
import { sortPictures } from '../../src/logic/picture-order.ts'
import { listingEntry, picturesOf } from './logic/listing-entries.ts'

const pictures = picturesOf([
	listingEntry(1, '/Q/c.jpg'),
	listingEntry(2, '/P/b.jpg'),
	listingEntry(3, '/P/b.NEF'),
	listingEntry(4, '/P/a.jpg'),
	listingEntry(5, '/Q/a.jpg'),
])
const EVERY_FLAG: Filters = { ...DEFAULT_FILTERS, flags: new Set(FLAGS) }

/** The view of the pictures over fresh steps, under filters the test sets, with a counted name comparer. */
function viewOn(initial: Filters) {
	const steps = useCullSteps({ storedOf: () => UNDECIDED, write: () => undefined, effects: () => undefined })
	const filters = shallowRef(initial)
	const compareNames = vi.fn(new Intl.Collator('en', { numeric: true }).compare)
	const view = useCullView({
		pictures: () => pictures,
		filters: () => filters.value,
		sortOrder: () => 'file-name',
		grouped: () => true,
		compareNames,
		decisionOf: steps.decisionOf,
		tagsOf: () => [],
		isStepped: steps.isStepped,
	})
	return { steps, filters, compareNames, view }
}

describe('useCullView', () => {
	it('shows the pictures that pass, in the order sorting them after filtering gives', () => {
		const { steps, filters, compareNames, view } = viewOn(DEFAULT_FILTERS)
		steps.put([{ fileId: 5, ...UNDECIDED, flag: 'rejected' }, { fileId: 4, ...UNDECIDED, flag: 'picked' }])

		expect(view.value).toEqual(sortPictures(filterPictures(pictures, steps.decisionOf, () => [], DEFAULT_FILTERS), 'file-name', compareNames, true))
		filters.value = { ...DEFAULT_FILTERS, flags: new Set(['picked']) }
		expect(view.value.map(({ baseName, folder }) => `${folder}/${baseName}`)).toEqual(['/P/a'])
	})

	it('drops a picture the moment its decision leaves a flag filter, without sorting again', () => {
		const { steps, compareNames, view } = viewOn({ ...DEFAULT_FILTERS, flags: new Set(['picked']) })
		const [picture] = pictures

		steps.decide({ kind: 'flag', flag: 'picked' }, [picture!])
		expect(view.value).toEqual([picture])
		compareNames.mockClear()
		steps.decide({ kind: 'flag', flag: 'picked' }, [picture!])

		expect(view.value).toEqual([])
		expect(compareNames).not.toHaveBeenCalled()
	})

	it('keeps the view as it was through a decision while no filter looks at decisions', () => {
		const { steps, compareNames, view } = viewOn(EVERY_FLAG)
		const shown = view.value
		compareNames.mockClear()

		steps.decide({ kind: 'flag', flag: 'rejected' }, pictures)

		expect(view.value).toBe(shown)
		expect(compareNames).not.toHaveBeenCalled()
	})

	// spec: GRID-002.14
	it('keeps a picture rejected by a step under the default flags, not one read as rejected', () => {
		const { steps, view } = viewOn(DEFAULT_FILTERS)
		const [stepped, read] = pictures

		steps.decide({ kind: 'flag', flag: 'rejected' }, [stepped!])
		steps.put([{ fileId: read!.rendered!.fileId, ...UNDECIDED, flag: 'rejected' }])

		expect(view.value).toContain(stepped)
		expect(view.value).not.toContain(read)
	})
})
