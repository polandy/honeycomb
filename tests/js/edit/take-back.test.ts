// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Crop } from '../../../src/logic/edit/schema.ts'
import type { EditWrite } from '../../../src/logic/xmp/edit-merge.ts'

import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { shallowRef } from 'vue'
import { formerEdit, takeBack } from '../../../src/edit/take-back.ts'
import { mergeEdit, sidecarEdit } from '../../../src/logic/xmp/edit-merge.ts'
import { EMPTY_PACKET } from '../../../src/logic/xmp/model.ts'
import { logger } from '../../../src/shared/logger.ts'
import { deferred, exposed, fakeEditContext, pairOf, photo, sidecarStore, writeOf } from './edit-fakes.ts'

beforeEach(() => {
	vi.restoreAllMocks()
	vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
	vi.spyOn(logger, 'error').mockImplementation(() => undefined)
})

const go = { isStopped: () => false, onAnswer: () => undefined }
/** The edit as its sidecar reads back. */
const readBack = (edit: EditWrite): EditWrite => ({ ...edit, settings: sidecarEdit(mergeEdit(EMPTY_PACKET, edit), edit.size, edit.source, edit.orientation).settings })

describe('formerEdit', () => {
	const CROP: Crop = { cx: 13.37, cy: -7.77, w: 301.3, h: 199.9, angle: 3.3 }

	it.each([1, 5, 6])('knows a pasted edit again after its way through the sidecar, in orientation %i', (orientation) => {
		const before = writeOf(exposed(0.333), orientation)
		const after = writeOf({ values: { exposure: 1.005, saturation: 12 }, grayscale: true, crop: CROP }, orientation)
		expect(formerEdit({ picture: photo(1), before, after }, readBack(after))).toEqual(before)
	})

	it('takes an edit without a change and none at all for the same', () => {
		const before = writeOf(exposed(1))
		expect(formerEdit({ picture: photo(1), before, after: writeOf(null) }, writeOf(exposed(0)))).toEqual(before)
	})

	it('is null for any other edit', () => {
		expect(formerEdit({ picture: photo(1), before: writeOf(null), after: writeOf(exposed(1)) }, writeOf(exposed(1.5)))).toBeNull()
	})

	it('keeps a turn made after a paste that did not turn the photo, and turns the crop with it', () => {
		const before = writeOf({ ...exposed(0.5), crop: { cx: 10, cy: 20, w: 300, h: 200, angle: 0 } })
		const change = { picture: photo(1), before, after: writeOf({ ...exposed(1), crop: before.settings!.crop }) }
		const current = writeOf({ ...exposed(1), crop: { cx: -20, cy: 10, w: 200, h: 300, angle: 0 } }, 6)

		expect(formerEdit(change, current)).toMatchObject({ orientation: 6, settings: { values: { exposure: 0.5 }, crop: { cx: -20, cy: 10, w: 200, h: 300 } } })
	})

	it('is null where the paste turned the photo and it was turned again', () => {
		const change = { picture: photo(1), before: writeOf(null, 1), after: writeOf(null, 6) }
		expect(formerEdit(change, writeOf(null, 3))).toBeNull()
		expect(formerEdit(change, writeOf(null, 6))).toEqual(change.before)
	})
})

describe('takeBack', () => {
	// spec: EDIT-006.12
	it('leaves a photo edited since as it is and names it, and writes the others', async () => {
		const [first, second] = [photo(1), photo(2)]
		const store = sidecarStore(new Map([[first.sidecars[0]!.path, writeOf(exposed(1))], [second.sidecars[0]!.path, writeOf(exposed(1.7))]]))
		const { context, calls } = fakeEditContext(store)
		const changes = [first, second].map((picture) => ({ picture, before: writeOf(exposed(0.2)), after: writeOf(exposed(1)) }))

		const answer = await takeBack(changes, { context, ...go })

		expect([store.exposures(first), store.exposures(second)]).toEqual([[0.2], [1.7]])
		expect(calls.writes.flat().map(({ name }) => name)).toEqual(['IMG_1'])
		expect(answer.taken.map(({ picture, before, after }) => [picture.baseName, before.settings, after.settings])).toEqual([['IMG_1', exposed(1), exposed(0.2)]])
		expect(answer.skipped.map(({ picture, reason }) => [picture.baseName, reason])).toEqual([['IMG_2', 'changed']])
		expect([answer.failed, answer.left]).toEqual([[], []])
	})

	// spec: EDIT-006.12
	it('waits for an edit that is still being saved, so it does not overwrite it', async () => {
		const picture = photo(1)
		const store = sidecarStore(new Map([[picture.sidecars[0]!.path, writeOf(exposed(1))]]))
		const { context, calls } = fakeEditContext(store)
		const saving = deferred<void>()
		const pending = shallowRef(1)
		const taking = takeBack([{ picture, before: writeOf(null), after: writeOf(exposed(1)) }], { context: { ...context, pending, flush: () => saving.promise }, ...go })
		await flushPromises()
		expect(calls.reads).toEqual([])

		store.held.set(picture.sidecars[0]!.path, writeOf(exposed(2)))
		pending.value = 0
		saving.resolve()

		expect((await taking).skipped).toHaveLength(1)
		expect(store.exposures(picture)).toEqual([2])
	})

	// spec: EDIT-006.12
	it('reads again when an edit was saved while it read', async () => {
		const picture = photo(1)
		const store = sidecarStore(new Map([[picture.sidecars[0]!.path, writeOf(exposed(1))]]))
		const pending = shallowRef(0)
		const { context, calls } = fakeEditContext({ ...store, read: async (of) => {
			const answer = await store.read(of)
			if (calls.reads.length === 1) {
				pending.value = 1
			}
			return answer
		} })
		const flush = async () => {
			if (pending.value > 0) {
				store.held.set(picture.sidecars[0]!.path, writeOf(exposed(2)))
				pending.value = 0
			}
		}

		const answer = await takeBack([{ picture, before: writeOf(null), after: writeOf(exposed(1)) }], { context: { ...context, pending, flush }, ...go })

		expect(answer.skipped).toHaveLength(1)
		expect(store.exposures(picture)).toEqual([2])
	})

	// spec: EDIT-006.12
	it('keeps a photo that could not be written or read for another try', async () => {
		const pair = pairOf(1)
		const store = sidecarStore(new Map(pair.sidecars.map(({ path }) => [path, writeOf(exposed(1))])))
		store.failing.add(pair.sidecars[1]!.path)
		const { context } = fakeEditContext(store)
		const change = { picture: pair, before: writeOf(exposed(0.2)), after: writeOf(exposed(1)) }

		const first = await takeBack([change], { context, ...go })
		expect([first.taken, first.failed.map(({ path }) => path), first.left]).toEqual([[], [pair.sidecars[1]!.path], [change]])
		expect(store.exposures(pair)).toEqual([0.2, 1])
		store.failing.clear()
		const second = await takeBack(first.left, { context, ...go })

		expect(second.taken).toHaveLength(1)
		expect(store.exposures(pair)).toEqual([0.2, 0.2])
	})

	// spec: EDIT-006.12
	it('reads a locked sidecar again up to three times', async () => {
		let refusals = 3
		const read = async () => (refusals-- > 0 ? { failed: 'locked' as const } : { edit: writeOf(exposed(1)) })
		const change = { picture: photo(1), before: writeOf(null), after: writeOf(exposed(1)) }
		const { context } = fakeEditContext({ read })
		expect((await takeBack([change], { context, ...go })).taken).toHaveLength(1)

		refusals = 4
		const stuck = await takeBack([change], { context, ...go })

		expect(stuck.failed.map(({ reason }) => reason)).toEqual(['locked'])
		expect(stuck.left).toEqual([change])
	})

	it('leaves the photos after a stop for another try', async () => {
		const { context, calls } = fakeEditContext({ read: async () => ({ edit: writeOf(exposed(1)) }) })
		const changes = [photo(1), photo(2)].map((picture) => ({ picture, before: writeOf(null), after: writeOf(exposed(1)) }))

		const answer = await takeBack(changes, { context, onAnswer: () => undefined, isStopped: () => calls.writes.length > 0 })

		expect(answer.taken.map(({ picture }) => picture.baseName)).toEqual(['IMG_1'])
		expect(answer.left).toEqual([changes[1]])
	})

	it('turns a photo back that the paste turned, and only such a one', async () => {
		const { context, calls } = fakeEditContext({ read: async ({ baseName }) => ({ edit: writeOf(exposed(1), baseName === 'IMG_1' ? 6 : 1) }) })

		await takeBack([
			{ picture: photo(1), before: writeOf(null, 1), after: writeOf(exposed(1), 6) },
			{ picture: photo(2), before: writeOf(null, 1), after: writeOf(exposed(1), 1) },
		], { context, ...go })

		expect(calls.writes.flat().map(({ orientation }) => orientation)).toEqual([1, undefined])
	})
})
