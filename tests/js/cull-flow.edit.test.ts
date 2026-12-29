// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CullApi } from '../../src/cull/cull-seams.ts'
import type { EditSettings } from '../../src/logic/edit/schema.ts'
import type { EditWrite } from '../../src/logic/xmp/edit-merge.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { shallowRef } from 'vue'
import { useCull } from '../../src/cull/cull-flow.ts'
import { stepGone } from '../../src/cull/cull-gone.ts'
import { useCullHistory } from '../../src/cull/cull-history.ts'
import { changeText, undoneText } from '../../src/cull/decision-text.ts'
import { DEFAULT_SETTINGS } from '../../src/logic/settings.ts'
import { editStep, stepFileId } from '../../src/logic/undo.ts'
import { ENTRIES, fakeFlags, fakeStorage, NO_SERIES, NO_SIDECARS, NO_TAGS, SAVED_SERIES, SET } from './app-cull.ts'

const write = (settings: EditSettings | null): EditWrite => ({ settings, size: { width: 6, height: 4 }, source: { kind: 'rendered' }, orientation: 1 })
const NONE = write(null)
const BRIGHT = write({ values: { exposure: 1 }, grayscale: false, crop: null })

/** An open cull that records the edit steps it puts into effect. */
async function openCull(isEdited?: CullApi['isEdited']) {
	const effects: [names: readonly string[], back: boolean][] = []
	const settle: ((isDone: boolean) => void)[] = []
	const cull = useCull({
		hashImage: () => new Promise(() => undefined),
		saveVisualHashes: async () => undefined,
		measureImage: async () => ({ sharpness: 0, focusTile: 0 }),
		saveQualityValues: async () => undefined,
		wait: async () => {},
		warmPreviews: async () => undefined,
		flags: fakeFlags().api,
		lookupSeries: NO_SERIES,
		saveSeries: SAVED_SERIES,
		tags: NO_TAGS,
		...(isEdited && { isEdited }),
	}, fakeStorage(), () => DEFAULT_SETTINGS, NO_SIDECARS, undefined, (step, back, settled) => {
		effects.push([step.names, back])
		if (settled !== undefined) {
			settle.push(settled)
		}
	})
	cull.open(SET, ENTRIES)
	await flushPromises()
	const pair = cull.pictures.value.find((picture) => picture.raw !== null)!
	return { cull, effects, settle, pair, step: editStep([{ picture: pair, before: NONE, after: BRIGHT }]) }
}

describe('the note of a history', () => {
	// spec: EDIT-004.13
	it('keeps a step that has already taken effect without applying it, and forgets what redo could put again', () => {
		const applied: [string, boolean][] = []
		const history = useCullHistory<string>((step, back) => applied.push([step, back]))
		history.record('pick')
		history.undo()
		applied.length = 0

		history.note('edit')

		expect(applied).toEqual([])
		expect(history.undoable.value).toBe(true)
		expect(history.redo()).toBeNull()
		expect(history.undo()).toBe('edit')
		expect(applied).toEqual([['edit', true]])
	})
})

describe('an undo that could not be written', () => {
	/** A history whose undos are answered by hand. */
	function answered() {
		const answers: ((isDone: boolean) => void)[] = []
		const history = useCullHistory<string>((_step, _back, settled) => void (settled && answers.push(settled)))
		history.note('pick')
		history.note('edit')
		return { history, answers }
	}

	// spec: EDIT-004.22
	it('is the next step undo takes back again, until another try wrote it', () => {
		const { history, answers } = answered()
		history.undo()

		answers[0]!(false)
		expect(history.undo()).toBe('edit')
		answers[1]!(false)
		answers[1]!(true)

		expect(history.undo()).toBe('pick')
		expect([history.redo(), history.redo(), history.redo()]).toEqual(['pick', 'edit', null])
	})

	// spec: EDIT-004.22
	it('comes back to its place below a step recorded meanwhile', () => {
		const { history, answers } = answered()
		history.undo()
		history.note('rating')

		answers[0]!(false)

		expect([history.undo(), history.undo(), history.undo()]).toEqual(['rating', 'edit', 'pick'])
	})

	// spec: EDIT-004.22
	it('comes back in the order of the steps when two of them failed', () => {
		const { history, answers } = answered()
		history.undo()
		history.undo()

		answers[0]!(false)
		answers[1]!(false)

		expect([history.undo(), history.undo(), history.undo()]).toEqual(['edit', 'pick', null])
	})

	// spec: EDIT-004.22
	it('keeps every step in the order recorded when older ones are redone after the failure', () => {
		const { history, answers } = answered()
		history.note('rating')
		history.undo()
		history.undo()
		history.undo()
		answers[0]!(false)
		history.redo()
		history.redo()
		expect(history.undo()).toBe('rating')
		answers[3]!(false)

		expect([history.undo(), history.undo(), history.undo(), history.undo()]).toEqual(['rating', 'edit', 'pick', null])
	})

	// spec: EDIT-004.22
	it('leaves a step alone that was redone before the answer', () => {
		const { history, answers } = answered()
		history.undo()
		history.redo()

		answers[0]!(true)
		expect(history.redo()).toBeNull()
		answers[0]!(false)

		expect([history.undo(), history.undo(), history.undo()]).toEqual(['edit', 'pick', null])
	})

	// spec: EDIT-004.22
	it('is judged by the latest undo of the step, not by the answer of one before', () => {
		const { history, answers } = answered()
		history.undo()
		history.redo()
		history.undo()

		answers[0]!(false)
		answers[1]!(true)

		expect([history.undo(), history.undo()]).toEqual(['pick', null])
		expect([history.redo(), history.redo(), history.redo()]).toEqual(['pick', 'edit', null])
	})

	// spec: EDIT-004.22
	it('is not put on the redo side by another try once a newer step is recorded', () => {
		const { history, answers } = answered()
		history.undo()
		answers[0]!(false)
		history.note('rating')

		answers[0]!(true)

		expect(history.redo()).toBeNull()
		expect([history.undo(), history.undo(), history.undo()]).toEqual(['rating', 'pick', null])
	})

	// spec: EDIT-004.22
	it('does not come back into the history of another folder', () => {
		const { history, answers } = answered()
		history.undo()
		history.reset()

		answers[0]!(false)

		expect(history.undoable.value).toBe(false)
		expect(history.undo()).toBeNull()
	})

	// spec: EDIT-004.22
	it('is heard by the cull from the edit it hands the step to', async () => {
		const { cull, settle, step } = await openCull()
		cull.note(step)
		cull.undo()
		expect(cull.undoable.value).toBe(false)

		settle[0]!(false)

		expect(cull.undo()).toBe(step)
	})
})

describe('an edit as a step of the cull', () => {
	// spec: EDIT-004.13
	it('is taken back and put again once each, in the order of the other steps', async () => {
		const { cull, effects, pair, step } = await openCull()
		cull.decide({ kind: 'flag', flag: 'picked' }, [pair])
		cull.note(step)
		expect(effects).toEqual([])

		expect(cull.undo()).toBe(step)
		expect(cull.decisionOf(pair).flag).toBe('picked')
		expect(cull.redo()).toBe(step)
		expect(cull.undo()).toBe(step)
		expect(cull.undo()?.kind).toBe('decision')

		expect(effects).toEqual([[['IMG_10'], true], [['IMG_10'], false], [['IMG_10'], true]])
	})

	// spec: EDIT-004.13
	it('is passed over once every file of its photos is gone', async () => {
		const { cull, effects, step } = await openCull()
		cull.note(step)

		cull.removeFiles(new Set([2]))
		expect(stepGone(step, new Set([3]))).toBe(false)
		cull.removeFiles(new Set([3]))

		expect(stepGone(step, new Set([1, 4]))).toBe(true)
		expect(cull.undo()).toBeNull()
		expect(effects).toEqual([])
	})

	// spec: LOUPE-002.25
	it('names the file whose photo the loupe shows again', async () => {
		const { step } = await openCull()

		expect(stepFileId(step)).toBe(2)
		expect(stepFileId(editStep([]))).toBeNull()
	})

	it('has words for its toasts', async () => {
		const { step } = await openCull()

		expect(changeText(step)).toBe('Edited IMG_10')
		expect(undoneText(step)).toBe('Undid: Edited IMG_10')
	})
})

describe('the filter Edited of a cull', () => {
	// spec: EDIT-007.4
	it('lists the edited photos, in the grid and for a loupe that opens on one', async () => {
		const edited = shallowRef<number[]>([])
		const { cull, pair } = await openCull((picture) => edited.value.includes(Number(picture.rendered?.fileId)))
		cull.filters.value = { ...cull.filters.value, edited: new Set(['edited']) }
		expect([cull.view.value, cull.passes(pair)]).toEqual([[], false])

		edited.value = [Number(pair.rendered!.fileId)]

		expect([cull.view.value, cull.passes(pair)]).toEqual([[pair], true])
	})
})
