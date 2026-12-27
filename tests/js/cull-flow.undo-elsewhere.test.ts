// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { stored } from './app-cull.ts'
import { sidecarServer } from './sidecar-server-fake.ts'

type Visit = ReturnType<ReturnType<typeof sidecarServer>['visit']>

/** Runs the step and waits for its sidecar write. */
async function written(visit: Visit, step: () => void) {
	step()
	await visit.sidecars.flush()
	await flushPromises()
}

const rate = ({ cull, picture }: Visit, rating: number) => cull.decide({ kind: 'rating', rating }, [picture()])
const label = ({ cull, picture }: Visit) => cull.decide({ kind: 'colourLabel', colourLabel: 'red' }, [picture()])

describe('useCull: undo of a field another program changed', () => {
	// spec: XMP-003.61
	it('leaves the other program\'s rating, reports the picture and shows what the sidecar states', async () => {
		const server = sidecarServer({})
		const visit = server.visit()
		await flushPromises()
		await written(visit, () => rate(visit, 3))
		server.changeElsewhere({ rating: 5 })

		await written(visit, () => visit.cull.undo())

		expect(server.stated().rating).toBe(5)
		expect(visit.failures.map(({ path, reason, stated: values }) => [path, reason, values])).toEqual([['/Trip/B/IMG_2.JPG.xmp', 'changedElsewhere', { rating: 5 }]])
		expect(visit.shown().rating).toBe(5)
		expect(visit.cull.writesNotSaved.value).toBe(true)
	})

	// spec: XMP-003.61
	it('takes the step back when the other program changed another field only', async () => {
		const server = sidecarServer({})
		const visit = server.visit()
		await flushPromises()
		await written(visit, () => rate(visit, 3))
		server.changeElsewhere({ colourLabel: 'red' })

		await written(visit, () => visit.cull.undo())

		expect(server.stated()).toMatchObject({ rating: 0, colourLabel: 'red' })
		expect(visit.failures).toEqual([])
	})

	// spec: XMP-003.61
	it('writes the other fields waiting beside the undo, and leaves only the changed one', async () => {
		const server = sidecarServer({})
		const visit = server.visit()
		await flushPromises()
		await written(visit, () => rate(visit, 3))
		server.changeElsewhere({ rating: 5 })

		await written(visit, () => {
			visit.cull.undo()
			label(visit)
		})

		expect(server.stated()).toMatchObject({ rating: 5, colourLabel: 'red' })
		expect(visit.failures).toHaveLength(1)
		expect(visit.shown()).toMatchObject({ rating: 5, colourLabel: 'red' })
	})

	// spec: XMP-003.61
	it('writes a new rating given after the undo over the other program\'s', async () => {
		const server = sidecarServer({})
		const visit = server.visit()
		await flushPromises()
		await written(visit, () => rate(visit, 3))
		server.changeElsewhere({ rating: 5 })

		await written(visit, () => {
			visit.cull.undo()
			rate(visit, 4)
		})

		expect(server.stated().rating).toBe(4)
		expect(visit.failures).toEqual([])
	})

	// spec: XMP-003.61
	it('writes nothing over the other program\'s rating when the step and its undo wait together', async () => {
		const server = sidecarServer({ rating: 1 })
		const visit = server.visit()
		await flushPromises()
		server.changeElsewhere({ rating: 5 })

		await written(visit, () => {
			rate(visit, 3)
			visit.cull.undo()
		})

		expect(server.stated().rating).toBe(5)
		expect(visit.shown().rating).toBe(5)
		expect(visit.failures.map(({ reason }) => reason)).toEqual(['changedElsewhere'])
	})

	// spec: XMP-003.61
	it.each(['one by one', 'bundled'])('leaves the other program\'s rating after a label was merged over it, undone %s', async (how) => {
		const server = sidecarServer({})
		const visit = server.visit()
		await flushPromises()
		await written(visit, () => rate(visit, 3))
		server.changeElsewhere({ rating: 5 })
		await written(visit, () => label(visit))
		expect(server.stated()).toMatchObject({ rating: 5, colourLabel: 'red' })

		if (how === 'bundled') {
			await written(visit, () => {
				visit.cull.undo()
				visit.cull.undo()
			})
		} else {
			await written(visit, () => visit.cull.undo())
			expect(visit.failures).toEqual([])
			await written(visit, () => visit.cull.undo())
		}

		expect(server.stated()).toMatchObject({ rating: 5, colourLabel: null })
		expect(visit.shown()).toMatchObject({ rating: 5, colourLabel: null })
		expect(visit.failures.map(({ reason, stated: values }) => [reason, values])).toEqual([['changedElsewhere', { rating: 5 }]])
	})

	// spec: XMP-003.61
	it('leaves the other program\'s rating when an edit read the changed sidecar first', async () => {
		const server = sidecarServer({})
		const visit = server.visit()
		await flushPromises()
		await written(visit, () => rate(visit, 3))
		server.changeElsewhere({ rating: 5 })
		await visit.readEdit(visit.picture(), { width: 6000, height: 4000 }, { kind: 'rendered' }, 1, {})

		await written(visit, () => visit.cull.undo())

		expect(server.stated().rating).toBe(5)
		expect(visit.failures.map(({ reason }) => reason)).toEqual(['changedElsewhere'])
	})

	// spec: XMP-003.61
	it('leaves the other program\'s rating at a second undo too', async () => {
		const server = sidecarServer({})
		const visit = server.visit()
		await flushPromises()
		await written(visit, () => rate(visit, 3))
		await written(visit, () => rate(visit, 4))
		server.changeElsewhere({ rating: 5 })

		await written(visit, () => visit.cull.undo())
		await written(visit, () => visit.cull.undo())

		expect(server.stated().rating).toBe(5)
		expect(visit.shown().rating).toBe(5)
		expect(visit.failures).toHaveLength(2)
	})

	// spec: XMP-003.61
	it('takes back a rating given over the other program\'s after a label was merged', async () => {
		const server = sidecarServer({})
		const visit = server.visit()
		await flushPromises()
		await written(visit, () => rate(visit, 3))
		server.changeElsewhere({ rating: 5 })
		await written(visit, () => label(visit))
		await written(visit, () => rate(visit, 4))

		await written(visit, () => visit.cull.undo())

		expect(server.stated()).toMatchObject({ rating: 3, colourLabel: 'red' })
		expect(visit.failures).toEqual([])
	})

	// spec: XMP-003.61
	it('counts no undo the sidecar did not take, but the step written beside it', async () => {
		const server = sidecarServer({})
		const visit = server.visit()
		await flushPromises()
		await written(visit, () => rate(visit, 3))
		server.changeElsewhere({ rating: 5 })

		await written(visit, () => {
			visit.cull.undo()
			label(visit)
		})

		expect(server.saves.at(-1)!.map((item) => ('counts' in item ? item.counts : null))).toEqual([{ colour_labels_set: 1 }])
	})

	// spec: XMP-003.61
	it('undoes two steps against a sidecar nobody else touched, bundled and one by one', async () => {
		const server = sidecarServer({ rating: 1 })
		const visit = server.visit()
		await flushPromises()
		await written(visit, () => rate(visit, 3))
		await written(visit, () => rate(visit, 4))

		await written(visit, () => {
			visit.cull.undo()
			visit.cull.undo()
		})
		expect(server.stated().rating).toBe(1)
		await written(visit, () => visit.cull.redo())
		expect(server.stated().rating).toBe(3)
		await written(visit, () => visit.cull.undo())

		expect(server.stated().rating).toBe(1)
		expect(visit.failures).toEqual([])
	})
})

describe('useCull: failed sidecar writes on one picture', () => {
	const NONE = [stored(1, 'unflagged')]

	// spec: XMP-008.28
	it('shows the rating from before both when two writes fail', async () => {
		const server = sidecarServer({}, NONE)
		const visit = server.visit()
		await flushPromises()
		server.state.mode = 'fail'

		await written(visit, () => {
			rate(visit, 3)
			rate(visit, 5)
		})

		expect(visit.shown().rating).toBe(0)
	})

	// spec: XMP-008.28
	it('shows the rating from before both when the second comes while the first save is pending', async () => {
		const server = sidecarServer({ rating: 1 }, NONE)
		const visit = server.visit()
		await flushPromises()
		const answer = server.hold()
		rate(visit, 3)
		visit.sidecars.leave(null)
		await flushPromises()
		expect(server.saves).toHaveLength(1)
		rate(visit, 5)
		visit.sidecars.leave(null)
		server.state.mode = 'fail'
		answer('fail')
		await flushPromises()

		expect(server.saves).toHaveLength(2)
		expect(visit.shown().rating).toBe(1)
	})

	// spec: XMP-008.28
	it('goes back to the first rating when that one was saved and only the second failed', async () => {
		const server = sidecarServer({ rating: 1 }, NONE)
		const visit = server.visit()
		await flushPromises()
		const answer = server.hold()
		rate(visit, 3)
		visit.sidecars.leave(null)
		await flushPromises()
		rate(visit, 5)
		visit.sidecars.leave(null)
		server.state.mode = 'fail'
		answer('answer')
		await flushPromises()

		expect(server.stated().rating).toBe(3)
		expect(visit.shown().rating).toBe(3)
	})

	// spec: XMP-008.28
	it('keeps a second rating that was saved after the first failed, and goes back to it later', async () => {
		const server = sidecarServer({ rating: 1 }, NONE)
		const visit = server.visit()
		await flushPromises()
		const answer = server.hold()
		rate(visit, 3)
		visit.sidecars.leave(null)
		await flushPromises()
		rate(visit, 5)
		visit.sidecars.leave(null)
		answer('fail')
		await flushPromises()

		expect(visit.shown().rating).toBe(5)
		expect(server.stated().rating).toBe(5)
		server.state.mode = 'fail'
		await written(visit, () => rate(visit, 2))
		expect(visit.shown().rating).toBe(5)
	})

	// spec: XMP-008.28
	it('takes each field back on its own', async () => {
		const server = sidecarServer({ rating: 1 }, NONE)
		const visit = server.visit()
		await flushPromises()
		server.state.mode = 'fail'
		await written(visit, () => {
			rate(visit, 3)
			label(visit)
			rate(visit, 4)
		})

		expect(visit.shown()).toMatchObject({ rating: 1, colourLabel: null })
	})
})
