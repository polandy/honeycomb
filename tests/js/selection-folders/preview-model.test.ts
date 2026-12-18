// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { chipVerdicts, previewOf, withFolder, withPairFlags } from '../../../src/selection-folders/preview-model.ts'
import { latest } from './selection-folders-fixtures.ts'

describe('previewOf', () => {
	// spec: SELFOLDERS-003.1
	it('counts every class over the ticked folders in the bar order', () => {
		const preview = previewOf(latest())

		expect(preview.totals).toEqual({ identical: 1, 're-encoded': 1, edited: 1, 'dng-only': 1, 'no-original': 1 })
		expect([preview.photos, preview.includedFolders]).toEqual([5, 2])
		expect(preview.steps).toEqual({ tag: 5, trash: 2 })
	})

	// spec: SELFOLDERS-003.2
	it('gives every folder its own counts, trip, tag and trip folder', () => {
		const [first, second] = previewOf(latest()).folders

		expect(first!.counts).toEqual({ identical: 1, 're-encoded': 1, edited: 1, 'dng-only': 1, 'no-original': 0 })
		expect([first!.trip, first!.tag, first!.tripFolder]).toEqual(['trip-a-2010', 'Selektion/trip-a-2010', '01-city-a … 03-city-c'])
		expect([second!.trip, second!.tag, second!.tripFolder]).toEqual(['2011', 'Selektion/2011', null])
	})

	// spec: SELFOLDERS-003.3
	it('drops an unticked folder from the totals and the step counts at once', () => {
		const preview = previewOf(withFolder(latest(), 100, { included: false }))

		expect(preview.totals).toEqual({ identical: 0, 're-encoded': 0, edited: 0, 'dng-only': 0, 'no-original': 1 })
		expect(preview.steps).toEqual({ tag: 1, trash: 0 })
		expect(preview.includedFolders).toBe(1)
	})

	// spec: SELFOLDERS-003.10
	it('takes the user\'s own trip over the folder name', () => {
		expect(previewOf(withFolder(latest(), 100, { trip: 'Asia 2009' })).folders[0]!.tag).toBe('Selektion/Asia 2009')
	})

	// spec: SELFOLDERS-003.13
	it('tags a slideshow folder under Diashow and switches the prefix with its kind, keeping the trip', () => {
		const slideshow = { ...latest(), folders: latest().folders.map((folder) => (folder.folderId === 100 ? { ...folder, name: 'Diashow Rom 2015', kind: 'slideshow' as const } : folder)) }
		expect(previewOf(slideshow).folders[0]!.tag).toBe('Diashow/Rom 2015')

		const switched = previewOf(withFolder(withFolder(slideshow, 100, { trip: 'Rom' }), 100, { kind: 'selection' })).folders[0]!
		expect([switched.tag, switched.folder.kind]).toEqual(['Selektion/Rom', 'selection'])
	})

	// spec: SELFOLDERS-003.7, SELFOLDERS-003.8
	it('changes the counts at once for an excluded pair or one marked not a copy', () => {
		expect(previewOf(withPairFlags(latest(), 1, { excluded: true })).steps).toEqual({ tag: 4, trash: 1 })
		const marked = previewOf(withPairFlags(latest(), 2, { notACopy: true }))
		expect(marked.steps).toEqual({ tag: 5, trash: 1 })
		expect(marked.totals['no-original']).toBe(2)
	})
})

describe('chipVerdicts', () => {
	// spec: SELFOLDERS-003.4
	it('shows one class, all, or none', () => {
		const { verdicts } = previewOf(latest()).folders[0]!

		expect(chipVerdicts(verdicts, 'all')).toHaveLength(4)
		expect(chipVerdicts(verdicts, 'edited').map((verdict) => verdict.facts.fileId)).toEqual([3])
		expect(chipVerdicts(verdicts, 'no-original')).toEqual([])
	})
})
