// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SidecarFailure } from '../../../src/logic/sidecar-sync.ts'
import type { EditStep } from '../../../src/logic/undo.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import JobStrip from '../../../src/components/JobStrip.vue'
import { clipOf } from '../../../src/edit/edit-clipboard.ts'
import { logger } from '../../../src/shared/logger.ts'
import { deferred, exposed, failureOf, fakeEditContext, pairOf, photo, sidecarStore, writeOf } from './edit-fakes.ts'

const CLIP = clipOf(writeOf(exposed(1)), 'IMG_9', new Set(['exposure']))

beforeEach(() => {
	vi.restoreAllMocks()
	vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
	vi.spyOn(logger, 'error').mockImplementation(() => undefined)
})

/** A job whose writes wait for `answer`, which gives the reason a write fails for, if any. */
function setup() {
	const waiting: ((failed: readonly SidecarFailure[]) => void)[] = []
	const { context, calls } = fakeEditContext({ write: () => {
		const answer = deferred<readonly SidecarFailure[]>()
		waiting.push(answer.resolve)
		return answer.promise
	} })
	const notes: EditStep[] = []
	const answer = async (failed: readonly SidecarFailure[] = []) => {
		waiting.shift()!(failed)
		await flushPromises()
	}
	const target = { mayWrite: () => true, note: (step: EditStep) => void notes.push(step) }
	const start = (ids: number[], locked: number[] = []) => {
		const pictures = ids.map((id) => photo(id))
		const lockedNames = locked.map((id) => `IMG_${id}`)
		const run = context.pasteJob.start(pictures, CLIP, { ...target, mayWrite: ({ baseName }) => !lockedNames.includes(baseName) })
		return { pictures, run }
	}
	return { job: context.pasteJob, calls, notes, answer, start, target }
}

describe('the paste job', () => {
	// spec: EDIT-006.12
	it('shows its progress from the first frame, then the end with the written and the skipped by name', async () => {
		const { job, answer, start, calls } = setup()
		expect(job.job.row()).toBeNull()
		start([1, 2, 3], [2])

		expect(job.lines.value).toEqual(['Pasting settings…', '0 of 3 photos'])
		expect(job.job.row()).toEqual({ title: 'Paste settings', detail: '0 of 3 photos', status: 'running', done: 0, total: 3, pausable: false })
		expect(job.actions.value).toEqual(['stop', 'hide'])
		await flushPromises()
		await answer()
		expect(job.progress.value).toMatchObject({ done: 2, total: 3 })
		await answer()

		expect(job.phase.value).toBe('done')
		expect(job.lines.value).toEqual(['Settings pasted', '2 written, 1 skipped'])
		expect(job.tone.value).toBe('ok')
		expect(job.panel.value.stayed).toBe('Written: IMG_1, IMG_3. Skipped: IMG_2 (read only).')
		expect(calls.announced).toEqual(['Pasting settings…', 'Settings pasted. 2 written, 1 skipped'])
	})

	// spec: EDIT-006.12
	it('stops after the picture in flight and says how many were done', async () => {
		const { job, answer, start, calls } = setup()
		start([1, 2, 3])
		await flushPromises()
		job.stop()
		expect(job.lines.value[0]).toBe('Stopping…')
		expect(job.active.value).toBe(true)
		await answer()

		expect(job.phase.value).toBe('stopped')
		expect(job.lines.value).toEqual(['Stopped: 1 of 3 photos done', '1 written'])
		expect(calls.writes).toHaveLength(1)
		job.stop()
		expect(job.phase.value).toBe('stopped')
	})

	// spec: EDIT-006.12
	it('refuses a second start while it runs', async () => {
		const { job, answer, start, calls } = setup()
		start([1])
		await flushPromises()
		await start([2, 3]).run
		expect(job.progress.value.total).toBe(1)
		await answer()

		expect(calls.writes.map(([change]) => change!.name)).toEqual(['IMG_1'])
	})

	// spec: EDIT-006.12
	it('goes on after a failed photo, names it, and Try again pastes only onto the failed ones', async () => {
		const { job, answer, start, calls, notes } = setup()
		const { pictures } = start([1, 2])
		await flushPromises()
		await answer([failureOf(pictures[0]!, 'locked')])
		await answer()

		expect(job.phase.value).toBe('partial')
		expect(job.lines.value[1]).toBe('1 written, 1 failed')
		expect(job.panel.value.problems).toEqual(['IMG_1: The sidecar is locked (another process is writing to it)'])
		expect(job.actions.value).toEqual(['restore', 'retry', 'close'])

		const again = job.retry()
		await flushPromises()
		expect(job.progress.value).toMatchObject({ done: 1, total: 2 })
		await answer()
		await again
		expect(calls.writes.map(([change]) => change!.name)).toEqual(['IMG_1', 'IMG_2', 'IMG_1'])
		expect(job.lines.value).toEqual(['Settings pasted', '2 written'])
		expect(notes.map(({ names }) => names)).toEqual([['IMG_2'], ['IMG_1']])
	})

	it('keeps the photos a stopped Try again did not reach among the failed', async () => {
		const { job, answer, start } = setup()
		const { pictures } = start([1, 2])
		await flushPromises()
		await answer([failureOf(pictures[0]!, 'locked')])
		await answer([failureOf(pictures[1]!, 'locked')])
		expect(job.phase.value).toBe('failed')
		expect(job.actions.value).toEqual(['retry', 'close'])

		const again = job.retry()
		await flushPromises()
		job.stop()
		await answer()
		await again

		expect(job.lines.value).toEqual(['Stopped: 2 of 2 photos done', '1 written, 1 failed'])
		expect(job.panel.value.problems).toEqual(['IMG_2: The sidecar is locked (another process is writing to it)'])
	})

	// spec: EDIT-006.12
	it('fails each photo with No connection while offline and offers Try again', async () => {
		vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
		const { job, answer, start } = setup()
		const { pictures } = start([1, 2])
		await flushPromises()
		await answer([failureOf(pictures[0]!, 'unreachable')])
		await answer([failureOf(pictures[1]!, 'unreachable')])

		expect(job.panel.value.problems).toEqual(['IMG_1: No connection', 'IMG_2: No connection'])
		expect(job.actions.value).toContain('retry')
	})

	it('notes no step when nothing was written, and offers no Undo', async () => {
		const { job, start, notes } = setup()
		start([1], [1])
		await flushPromises()

		expect(notes).toEqual([])
		expect(job.actions.value).toEqual(['close'])
		job.close()
		expect(job.phase.value).toBeNull()
	})

	it('hides, comes back for its end, opens and collapses, and cannot be closed while it runs', async () => {
		const { job, answer, start } = setup()
		start([1])
		await flushPromises()
		job.hide()
		job.close()
		expect(job.phase.value).toBe('running')
		expect(job.hidden.value).toBe(true)
		await answer()
		expect(job.hidden.value).toBe(false)
		job.open()
		expect(job.expanded.value).toBe(true)
		job.collapse()
		expect(job.expanded.value).toBe(false)
	})

	// spec: EDIT-006.12
	it('shows in the shared strip and panel', async () => {
		const { job, answer, start } = setup()
		const { pictures } = start([1, 2])
		await flushPromises()
		const wrapper = mount(JobStrip, { props: { job, phone: false } })
		expect(wrapper.text()).toContain('Pasting settings…')
		await wrapper.get('button').trigger('click')
		expect(wrapper.get('[role=dialog]').text()).toContain('0 of 2 photos')
		await answer([failureOf(pictures[0]!, 'locked')])
		await answer()

		expect(wrapper.findAll('footer button').map((button) => button.text())).toEqual(['Undo', 'Try again', 'Close'])
		expect(wrapper.text()).toContain('Try again pastes only onto the photos that failed.')
		expect(wrapper.text()).toContain('Written: IMG_2.')
	})
})

/** A job over sidecars that hold what is written. */
function stored(ids: readonly number[], exposure = 0.2) {
	const pictures = ids.map((id) => pairOf(id))
	const store = sidecarStore(new Map(pictures.flatMap(({ sidecars }) => sidecars.map(({ path }) => [path, writeOf(exposed(exposure))] as const))))
	const { context, calls } = fakeEditContext(store)
	const notes: EditStep[] = []
	const job = context.pasteJob
	return { job, store, calls, notes, pictures, start: () => job.start(pictures, CLIP, { mayWrite: () => true, note: (step) => void notes.push(step) }) }
}
const namesOf = (steps: readonly EditStep[]) => steps.map(({ names }) => names)

describe('Undo of the paste job', () => {
	// spec: EDIT-006.12
	it('is one undo step, writes the former edits of all back and says so once they are written', async () => {
		const { job, store, calls, notes, pictures, start } = stored([1, 3])
		await start()
		expect(namesOf(notes)).toEqual([['IMG_1', 'IMG_3']])

		const undoing = job.restore()
		expect(job.lines.value).toEqual(['Taking the paste back…', '0 of 2 photos'])
		expect([job.phase.value, job.active.value, job.actions.value]).toEqual(['running', true, ['stop', 'hide']])
		expect(calls.jobSaid).toEqual([])
		await undoing

		expect(pictures.map(store.exposures)).toEqual([[0.2, 0.2], [0.2, 0.2]])
		expect(notes.at(-1)!.changes.map(({ before, after }) => [before.settings, after.settings])).toEqual([[exposed(1), exposed(0.2)], [exposed(1), exposed(0.2)]])
		expect(calls.jobSaid).toEqual(['Took the paste back on 2 photos'])
		expect(job.phase.value).toBeNull()
	})

	// spec: EDIT-006.12
	it('leaves a photo edited after the paste as it is and reports it as skipped', async () => {
		const { job, store, calls, notes, pictures, start } = stored([1, 3])
		await start()
		await store.write([{ picture: pictures[1]!, edit: writeOf(exposed(2)) }])
		await job.restore()

		expect(pictures.map(store.exposures)).toEqual([[0.2, 0.2], [2, 2]])
		expect(namesOf(notes).at(-1)).toEqual(['IMG_1'])
		expect([job.phase.value, job.tone.value]).toEqual(['partial', 'warn'])
		expect(job.lines.value).toEqual(['Took the paste back on 1 of 2 photos', '1 taken back, 1 skipped'])
		expect(job.panel.value).toMatchObject({ stayed: 'Taken back: IMG_1. Skipped: IMG_3 (edited since).', note: 'Photos edited after the paste keep that edit.' })
		expect(job.actions.value).toEqual(['close'])
		expect(calls.jobSaid).toEqual([])
		job.close()
		expect(job.phase.value).toBeNull()
	})

	// spec: EDIT-006.12
	it('takes back a pair of which one sidecar was written, without Try again', async () => {
		const { job, store, notes, pictures: [pair], start } = stored([1])
		store.failing.add(pair!.sidecars[1]!.path)
		await start()
		expect(store.exposures(pair!)).toEqual([1, 0.2])
		expect(job.lines.value[1]).toBe('0 written, 1 failed')
		expect(namesOf(notes)).toEqual([['IMG_1']])
		expect(job.actions.value).toEqual(['restore', 'retry', 'close'])
		store.failing.clear()
		await job.restore()

		expect(store.exposures(pair!)).toEqual([0.2, 0.2])
	})

	// spec: EDIT-006.12
	it('takes back a pair to its edit before the paste after Try again', async () => {
		const { job, store, notes, pictures: [pair], start } = stored([1])
		store.failing.add(pair!.sidecars[1]!.path)
		await start()
		await job.retry()
		expect(namesOf(notes)).toEqual([['IMG_1']])
		store.failing.clear()
		await job.retry()
		expect(store.exposures(pair!)).toEqual([1, 1])
		expect(notes.at(-1)!.changes[0]!.before.settings).toEqual(exposed(0.2))
		await job.restore()

		expect(store.exposures(pair!)).toEqual([0.2, 0.2])
	})

	// spec: EDIT-006.12
	it('names a photo it could not take back and offers Undo for that one again', async () => {
		const { job, store, pictures, start } = stored([1, 3])
		await start()
		store.failing.add(pictures[0]!.sidecars[1]!.path)
		await job.restore()
		expect(job.lines.value).toEqual(['Took the paste back on 1 of 2 photos', '1 taken back, 1 failed'])
		expect(job.panel.value.problems).toEqual(['IMG_1: The sidecar is locked (another process is writing to it)'])
		expect(job.panel.value.note).toBe('Undo goes on with the photos that still have the paste.')
		expect(job.actions.value).toEqual(['restore', 'close'])
		store.failing.clear()
		await job.restore()

		expect(pictures.map(store.exposures)).toEqual([[0.2, 0.2], [0.2, 0.2]])
		expect(job.phase.value).toBeNull()
	})

	// spec: EDIT-006.12
	it('stops after the photo in flight, starts nothing meanwhile and goes on with Undo', async () => {
		const { job, store, pictures, start } = stored([1, 3])
		await start()
		const undoing = job.restore()
		job.stop()
		expect(job.lines.value[0]).toBe('Stopping…')
		await Promise.all([undoing, job.restore(), start()])
		expect(job.phase.value).toBe('stopped')
		expect(pictures.map(store.exposures)).toEqual([[0.2, 0.2], [1, 1]])
		expect(job.lines.value).toEqual(['Took the paste back on 1 of 2 photos', '1 taken back'])
		await job.restore()

		expect(pictures.map(store.exposures)).toEqual([[0.2, 0.2], [0.2, 0.2]])
	})
})
