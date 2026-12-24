// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { StatedEdit } from '../../../src/edit/picture-edits.ts'
import type { EditWrite } from '../../../src/logic/xmp/edit-merge.ts'

import { describe, expect, it } from 'vitest'
import { usePictureEdits } from '../../../src/edit/picture-edits.ts'
import { deferred, exposed, photo, writeOf } from './edit-fakes.ts'

const OLD = writeOf(exposed(0.5))
const NEW = writeOf(exposed(1))

/** Known edits over a read the test answers. */
function editsOf(answers: (EditWrite | null | Promise<EditWrite | null>)[], isStated = true) {
	let stated: StatedEdit | null = isStated ? { text: 'old', edit: null } : null
	const reads: string[] = []
	const edits = usePictureEdits({ read: async (picture) => {
		reads.push(picture.baseName)
		return answers.shift() ?? null
	}, statedOf: () => stated })
	return { edits, reads, state: (next: StatedEdit | null) => void (stated = next) }
}

describe('usePictureEdits', () => {
	// spec: EDIT-004.9
	it('knows an edit once it is read, and says before that one is expected', async () => {
		const { edits, reads } = editsOf([OLD])
		const picture = photo(1)
		expect([edits.editOf(picture), edits.isExpected(picture)]).toEqual([null, true])

		await Promise.all([edits.load(picture), edits.load(picture)])
		await edits.load(picture)

		expect([edits.editOf(picture), edits.isExpected(picture)]).toEqual([OLD, false])
		expect(reads).toEqual(['IMG_1'])
	})

	it('has none for a neutral edit, a photo without one and one whose sidecar cannot be read', async () => {
		const { edits } = editsOf([writeOf(exposed(0)), writeOf(null), null])
		for (const picture of [photo(1), photo(2), photo(3)]) {
			await edits.load(picture)
			expect([edits.editOf(picture), edits.isExpected(picture)]).toEqual([null, false])
		}
		expect(editsOf([], false).edits.isExpected(photo(4))).toBe(false)
	})

	it('reads a photo again once the folder is listed anew, showing the known edit meanwhile', async () => {
		const answer = deferred<EditWrite | null>()
		const { edits, reads } = editsOf([OLD, answer.promise])
		await edits.load(photo(1))

		const again = edits.load(photo(1))
		expect(edits.editOf(photo(1))).toEqual(OLD)
		answer.resolve(NEW)
		await again

		expect(edits.editOf(photo(1))).toEqual(NEW)
		expect(reads).toHaveLength(2)
	})

	// spec: EDIT-004.19
	it('keeps the foreign settings of the last read through a save and a reset', async () => {
		const { edits } = editsOf([{ ...writeOf(null), foreign: ['crs:Look'] } as EditWrite])
		const picture = photo(1)
		expect(edits.foreignOf(picture)).toEqual([])

		await edits.load(picture)
		edits.put(picture, NEW)
		edits.keep(picture, NEW)
		edits.keep(picture, writeOf(null))

		expect(edits.foreignOf(picture)).toEqual(['crs:Look'])
		expect(edits.editOf(picture)).toBeNull()
	})

	// spec: EDIT-004.13
	it('shows an edit put in at once and the one before when it is taken back', async () => {
		const { edits } = editsOf([OLD])
		const picture = photo(1)
		await edits.load(picture)

		edits.put(picture, NEW)
		expect(edits.editOf(picture)).toEqual(NEW)
		edits.takeBack(picture)

		expect(edits.editOf(picture)).toEqual(OLD)
	})

	it('keeps an edit put in while an older read is still on its way', async () => {
		const answer = deferred<EditWrite | null>()
		const { edits } = editsOf([answer.promise])
		const picture = photo(1)
		const reading = edits.load(picture)

		edits.put(picture, NEW)
		answer.resolve(OLD)
		await reading

		expect(edits.editOf(picture)).toEqual(NEW)
	})

	it('reads again what may have changed in the sidecars after a write that failed in part', async () => {
		const { edits, reads } = editsOf([OLD, NEW])
		const picture = photo(1)
		await edits.load(picture)

		await edits.reload(picture)

		expect(edits.editOf(picture)).toEqual(NEW)
		expect(reads).toHaveLength(2)
	})

	// spec: EDIT-001.16
	it('shows what the cache states without a read, and what it states anew over an edit read before', async () => {
		const { edits, reads, state } = editsOf([NEW])
		const picture = photo(1)
		state({ text: 'old', edit: OLD })
		expect([edits.editOf(picture), edits.isExpected(picture), edits.isEdited(picture), reads]).toEqual([OLD, false, true, []])

		await edits.load(picture)
		expect(edits.editOf(picture)).toEqual(NEW)
		const outside = writeOf(exposed(-2))
		state({ text: 'outside', edit: outside })
		expect(edits.editOf(picture)).toEqual(outside)
		state(null)
		expect([edits.editOf(picture), edits.isEdited(picture)]).toEqual([null, false])
	})

	it('keeps the edit the cache states when the sidecar cannot be read', async () => {
		const { edits, state } = editsOf([null])
		state({ text: 'old', edit: OLD })

		await edits.load(photo(1))

		expect(edits.editOf(photo(1))).toEqual(OLD)
	})

	it('reads a photo again whose cached edit changed since and lacks a size', async () => {
		const { edits, reads, state } = editsOf([OLD, NEW])
		const picture = photo(1)
		await edits.load(picture)
		state({ text: 'outside', edit: null })
		expect([edits.editOf(picture), edits.isExpected(picture), edits.isEdited(picture)]).toEqual([null, true, true])

		await edits.load(picture)

		expect([edits.editOf(picture), reads.length]).toEqual([NEW, 2])
	})
})
