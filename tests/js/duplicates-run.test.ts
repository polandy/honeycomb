// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { DUPLICATES_PAGE, useDuplicatesRun } from '../../src/duplicates/duplicates-run.ts'
import { group, pageOf } from './duplicates-fixtures.ts'

const run = (state: 'idle' | 'running', done: number, total = 100) => ({ state, done, total, phases: [{ phase: 'content' as const, done, total }] })

/** A schedule that keeps its callbacks, so a test fires the next poll by hand. */
function manualSchedule() {
	const pending: (() => void)[] = []
	return {
		schedule: (callback: () => void) => {
			pending.push(callback)
			return () => pending.splice(pending.indexOf(callback), 1)
		},
		pending,
		fire: async () => {
			pending.shift()?.()
			await flushPromises()
		},
	}
}

function setup(answers: ReturnType<typeof run>[]) {
	const queue = [...answers]
	const next = async () => queue.length > 1 ? queue.shift()! : queue[0]!
	const api = {
		groups: vi.fn(async (_offset: number, _limit: number) => pageOf([group('g')])),
		run: vi.fn(next),
		start: vi.fn(async () => run('running', 0)),
		stop: vi.fn(async () => run('idle', 5)),
		dismiss: vi.fn(async (_id: string) => {}),
	}
	const timer = manualSchedule()
	return { api, timer, duplicates: useDuplicatesRun(api, timer.schedule) }
}

describe('useDuplicatesRun', () => {
	// spec: DUPLICATES-004.1
	it('loads the run and the groups when the page opens', async () => {
		const { duplicates, api } = setup([run('idle', 100)])

		duplicates.open()
		await flushPromises()

		expect(duplicates.run.value).toEqual(run('idle', 100))
		expect(duplicates.groups.value).toEqual([group('g')])
		expect(api.groups).toHaveBeenCalledTimes(1)
	})

	// spec: DUPLICATES-002.14
	it('shows the first page at once and adds the next pages in order', async () => {
		const { duplicates, api } = setup([run('idle', 100)])
		let second: (page: ReturnType<typeof pageOf>) => void = () => {}
		api.groups.mockResolvedValueOnce({ groups: [group('g'), group('h')], total: 3 })
		api.groups.mockReturnValueOnce(new Promise((resolve) => {
			second = resolve
		}))

		duplicates.open()
		await flushPromises()
		expect(duplicates.groups.value.map(({ id }) => id)).toEqual(['g', 'h'])
		expect(duplicates.groupsLoaded.value).toBe(true)
		second({ groups: [group('h'), group('i')], total: 3 })
		await flushPromises()

		expect(duplicates.groups.value.map(({ id }) => id)).toEqual(['g', 'h', 'i'])
		expect(api.groups.mock.calls).toEqual([[0, DUPLICATES_PAGE], [2, DUPLICATES_PAGE]])
	})

	// spec: DUPLICATES-002.14
	it('asks for no further page when a page comes empty before the total', async () => {
		const { duplicates, api } = setup([run('idle', 100)])
		api.groups.mockResolvedValueOnce({ groups: [group('g')], total: 5 })
		api.groups.mockResolvedValueOnce({ groups: [], total: 5 })

		duplicates.open()
		await flushPromises()

		expect(duplicates.groups.value.map(({ id }) => id)).toEqual(['g'])
		expect(api.groups).toHaveBeenCalledTimes(2)
	})

	// spec: DUPLICATES-002.14
	it('drops the pages of an older listing once the list is asked for again', async () => {
		const { duplicates, api } = setup([run('idle', 100)])
		let stale: (page: ReturnType<typeof pageOf>) => void = () => {}
		api.groups.mockResolvedValueOnce({ groups: [group('g')], total: 2 })
		api.groups.mockReturnValueOnce(new Promise((resolve) => {
			stale = resolve
		}))
		api.groups.mockResolvedValueOnce(pageOf([group('x')]))
		duplicates.open()
		await flushPromises()

		await duplicates.reload()
		stale({ groups: [group('old')], total: 2 })
		await flushPromises()

		expect(duplicates.groups.value.map(({ id }) => id)).toEqual(['x'])
	})

	// spec: DUPLICATES-002.14
	it('keeps the pages it has and says so when a later page fails', async () => {
		const { duplicates, api } = setup([run('idle', 100)])
		api.groups.mockResolvedValueOnce({ groups: [group('g')], total: 2 })
		api.groups.mockRejectedValueOnce(new Error('down'))

		duplicates.open()
		await flushPromises()

		expect(duplicates.groups.value.map(({ id }) => id)).toEqual(['g'])
		expect(duplicates.problem.value).toBe('load')
	})

	// spec: DUPLICATES-004.2
	it('asks again every poll while it runs and lists the groups again only when the count changed or it ended', async () => {
		const { duplicates, api, timer } = setup([run('running', 10), run('running', 10), run('running', 20), run('idle', 100)])

		duplicates.open()
		await flushPromises()
		await timer.fire()
		expect(api.groups).toHaveBeenCalledTimes(1)
		await timer.fire()
		expect(api.groups).toHaveBeenCalledTimes(2)
		await timer.fire()

		expect(api.run).toHaveBeenCalledTimes(4)
		expect(api.groups).toHaveBeenCalledTimes(3)
		expect(timer.pending).toHaveLength(0)
	})

	it('keeps asking for a running run, and stops asking once it is idle', async () => {
		const { duplicates, timer } = setup([run('running', 10), run('idle', 100)])

		duplicates.open()
		await flushPromises()
		expect(timer.pending).toHaveLength(1)
		await timer.fire()

		expect(timer.pending).toHaveLength(0)
	})

	// spec: DUPLICATES-004.3
	it('starts the run and shows its answer', async () => {
		const { duplicates, api } = setup([run('idle', 0)])
		duplicates.open()
		await flushPromises()

		await duplicates.start()

		expect(api.start).toHaveBeenCalledTimes(1)
		expect(duplicates.run.value?.state).toBe('running')
	})

	// spec: DUPLICATES-004.2
	it('stops the run and shows its answer', async () => {
		const { duplicates, api } = setup([run('running', 5)])
		duplicates.open()
		await flushPromises()

		await duplicates.stop()

		expect(api.stop).toHaveBeenCalledTimes(1)
		expect(duplicates.run.value?.state).toBe('idle')
	})

	it('says so when the run cannot be loaded, and keeps what it had', async () => {
		const { duplicates, api } = setup([run('idle', 1)])
		duplicates.open()
		await flushPromises()
		api.run.mockRejectedValueOnce(new Error('down'))

		await duplicates.refresh()

		expect(duplicates.problem.value).toBe('load')
		expect(duplicates.run.value).toEqual(run('idle', 1))
	})

	it('says so when starting fails', async () => {
		const { duplicates, api } = setup([run('idle', 1)])
		api.start.mockRejectedValueOnce(new Error('down'))

		await duplicates.start()

		expect(duplicates.problem.value).toBe('start')
	})

	// spec: DUPLICATES-004.2
	it('says so when stopping fails, and the job does not end', async () => {
		const { duplicates, api } = setup([run('running', 10)])
		duplicates.open()
		await flushPromises()
		api.stop.mockRejectedValueOnce(new Error('down'))

		await duplicates.stop()

		expect(duplicates.problem.value).toBe('stop')
		expect(duplicates.job.row()).toMatchObject({ status: 'running' })
	})

	// spec: DUPLICATES-004.7
	it('is a job while the run runs, ended when it is idle again, gone once dismissed', async () => {
		const { duplicates, timer } = setup([run('running', 10), run('idle', 100)])

		expect(duplicates.job.row()).toBeNull()
		duplicates.open()
		await flushPromises()
		expect(duplicates.job.kind).toBe('duplicates')
		expect(duplicates.job.row()).toMatchObject({ title: 'Duplicates', status: 'running', done: 10, total: 100 })
		await timer.fire()
		expect(duplicates.job.row()).toMatchObject({ status: 'done' })
		duplicates.job.dismiss()

		expect(duplicates.job.row()).toBeNull()
	})

	// spec: DUPLICATES-004.7
	it('stops from its job row', async () => {
		const { duplicates, api } = setup([run('running', 10)])
		duplicates.open()
		await flushPromises()

		duplicates.job.stop()
		await flushPromises()

		expect(api.stop).toHaveBeenCalledTimes(1)
		expect(duplicates.job.row()).toMatchObject({ status: 'stopped' })
	})

	// spec: DUPLICATES-005.6
	it('dismisses a group at the server and drops it and its choice from the list', async () => {
		const { duplicates, api } = setup([run('idle', 100)])
		api.groups.mockResolvedValue(pageOf([group('g'), group('h')]))
		duplicates.open()
		await flushPromises()
		duplicates.keepAll(group('g'))

		await duplicates.dismiss(group('g'))

		expect(api.dismiss).toHaveBeenCalledWith('g')
		expect(duplicates.groups.value.map((each) => each.id)).toEqual(['h'])
		expect(duplicates.choices.value.has('g')).toBe(false)
	})

	// spec: DUPLICATES-005.6
	it('keeps the group and reports the problem when the dismissal fails', async () => {
		const { duplicates, api } = setup([run('idle', 100)])
		api.dismiss.mockRejectedValue(new Error('down'))
		duplicates.open()
		await flushPromises()

		await duplicates.dismiss(group('g'))

		expect(duplicates.groups.value.map((each) => each.id)).toEqual(['g'])
		expect(duplicates.problem.value).toBe('dismiss')
	})

	// spec: DUPLICATES-005.3, DUPLICATES-005.4, DUPLICATES-005.5
	it('remembers the override of a group for the open run, and never stores it', async () => {
		const { duplicates, api } = setup([run('idle', 100)])
		duplicates.open()
		await flushPromises()
		const g = group('g')

		expect(duplicates.kept(g)).toEqual([0])
		duplicates.toggle(g, 1)
		expect(duplicates.kept(g)).toEqual([0, 1])
		duplicates.toggle(g, 0)
		duplicates.toggle(g, 1)
		expect(duplicates.kept(g)).toEqual([1])
		duplicates.keepInstead(g, 0)
		expect(duplicates.kept(g)).toEqual([0])
		duplicates.keepAll(g)
		expect(duplicates.kept(g)).toEqual([0, 1])
		expect(api.dismiss).not.toHaveBeenCalled()
	})
})
