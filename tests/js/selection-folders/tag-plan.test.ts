// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { previewOf, withFolder, withPairFlags } from '../../../src/selection-folders/preview-model.ts'
import { tagPlan } from '../../../src/selection-folders/tag-plan.ts'
import { copyFacts, latest, member } from './selection-folders-fixtures.ts'

const TAG = 'Selektion/trip-a-2010'

describe('tagPlan', () => {
	// spec: SELFOLDERS-004.1
	it('tags the originals, the edited copy with Derivative, and the copy without an original', () => {
		const plan = tagPlan(previewOf(latest()).folders)

		expect(plan.targets.map(({ folderId, fileId, tags }) => [folderId, fileId, tags])).toEqual([
			[100, 10, [TAG]],
			[100, 11, [TAG]],
			[100, 12, [TAG]],
			[100, 3, [TAG, 'Derivative']],
			[100, 13, [TAG]],
			[200, 5, ['Selektion/2011']],
		])
		expect(plan.targets.find((target) => target.fileId === 3)?.path).toBe('/Photos/selektion-trip-a-2010/018-IMG_3355.jpg')
	})

	// spec: SELFOLDERS-004.1
	it('leaves out unticked folders and excluded pairs, and tags an original shared by two copies once', () => {
		const shared = withPairFlags(latest(), 2, { excluded: true })
		const both = { ...shared, copies: [...shared.copies, copyFacts({ fileId: 6, members: [member(6, '/Photos/selektion-trip-a-2010/020-IMG_3107.jpg', 'same')] })] }

		const plan = tagPlan(previewOf(withFolder(both, 200, { included: false })).folders)

		expect(plan.targets.map(({ fileId }) => fileId)).toEqual([10, 12, 3, 13])
	})

	// spec: SELFOLDERS-004.4
	it('counts each line of the confirm over the distinct photos', () => {
		expect(tagPlan(previewOf(latest()).folders).lines).toEqual({ originals: 2, edited: 2, dngOnly: 1, noOriginal: 1 })
	})

	// spec: SELFOLDERS-004.4
	it('is empty without a ticked folder', () => {
		expect(tagPlan(previewOf({ ...latest(), folders: latest().folders.map((folder) => ({ ...folder, included: false })) }).folders)).toEqual({ targets: [], lines: { originals: 0, edited: 0, dngOnly: 0, noOriginal: 0 }, kinds: [] })
	})

	// spec: SELFOLDERS-004.1
	it('keeps the tag of a user-edited trip', () => {
		const plan = tagPlan(previewOf(withFolder(latest(), 100, { trip: 'Asia 2009' })).folders)

		expect(plan.targets[0]?.tags).toEqual(['Selektion/Asia 2009'])
	})

	// spec: SELFOLDERS-004.12
	it('tags a slideshow folder under Diashow and names the kinds it tags, selection first', () => {
		const mixed = withFolder(latest(), 100, { kind: 'slideshow' })

		const plan = tagPlan(previewOf(mixed).folders)

		expect(plan.targets.map(({ fileId, tags }) => [fileId, tags[0]])).toEqual([[10, 'Diashow/trip-a-2010'], [11, 'Diashow/trip-a-2010'], [12, 'Diashow/trip-a-2010'], [3, 'Diashow/trip-a-2010'], [13, 'Diashow/trip-a-2010'], [5, 'Selektion/2011']])
		expect(plan.targets.find((target) => target.fileId === 3)?.tags).toEqual(['Diashow/trip-a-2010', 'Derivative'])
		expect(plan.kinds).toEqual(['selection', 'slideshow'])
		expect(tagPlan(previewOf(withFolder(mixed, 200, { included: false })).folders).kinds).toEqual(['slideshow'])
		expect(tagPlan(previewOf(latest()).folders).kinds).toEqual(['selection'])
	})
})
