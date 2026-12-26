// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ScanApi } from '../../../src/selection-folders/scan-run.ts'
import type { ScanState, ScanStatus } from '../../../src/selection-folders/selection-folders-api.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { useSelectionFolderScan } from '../../../src/selection-folders/scan-run.ts'
import { latest, scanStatus } from './selection-folders-fixtures.ts'

const TOTAL = 4

/** A status at `done` of 4 in the match pass, or the ended scan. */
function at(done: number, state: ScanState = done >= TOTAL ? 'done' : 'running', scanId = 'scan1'): ScanStatus {
	const finished = state === 'done' || state === 'stopped'
	return scanStatus({ scanId, state, stopped: state === 'stopped', pass: state === 'done' ? 'done' : 'match', done: finished, scannedAt: state === 'done' ? 9 : null, copies: TOTAL, finished: done >= 2 ? [100] : [], passes: { library: { done: 3, total: 3 }, copies: { done: 4, total: 4 }, match: { done, total: TOTAL } } })
}

/** A server that keeps the run and every call; `next` holds or fails the next requests of a kind, and a wait ends by hand. */
function fakeServer(first: ScanStatus | null = null) {
	const calls: string[] = []
	const next: { run: (() => Promise<unknown>)[], current: (() => Promise<unknown>)[], start: (() => Promise<unknown>)[], pause: (() => Promise<unknown>)[] } = { run: [], current: [], start: [], pause: [] }
	const waits: { seconds: number, end: () => void }[] = []
	const server = { run: first, busy: false }
	const place = () => server.run!.passes.match.done
	const ask = (name: string, state: ScanState) => async (scanId: string) => {
		calls.push(`${name} ${scanId}`)
		server.run = at(place(), state)
		return server.run
	}
	const api: ScanApi = {
		start: async (folderIds) => {
			calls.push(`start ${folderIds.join(',')}`)
			await next.start.shift()?.()
			server.run = at(0)
			return server.run
		},
		run: async (scanId) => {
			calls.push(`run ${scanId}`)
			if (server.run?.state === 'running' && !server.busy) {
				server.run = at(place() + 1)
			}
			const answer = server.run!
			await next.run.shift()?.()
			return answer
		},
		pause: async (scanId) => {
			await next.pause.shift()?.()
			return ask('pause', 'paused')(scanId)
		},
		resume: ask('resume', 'running'),
		stop: ask('stop', 'stopped'),
		current: async () => {
			calls.push('current')
			await next.current.shift()?.()
			return server.run
		},
		dismiss: async () => {
			calls.push('dismiss')
		},
		latest: async () => {
			calls.push('latest')
			return { ...latest(), scan: server.run }
		},
		wait: (seconds) => new Promise<void>((resolve) => {
			waits.push({ seconds, end: resolve })
		}),
	}
	const errors: unknown[] = []
	const unsent: string[] = []
	const scan = useSelectionFolderScan(api, (error) => errors.push(error), (kind) => unsent.push(kind))
	/** Ends the newest wait. */
	const wake = async () => {
		waits.at(-1)!.end()
		await flushPromises()
	}
	return { api, calls, next, waits, server, scan, errors, unsent, wake, count: (call: string) => calls.filter((each) => each.startsWith(call)).length }
}

const failure = new Error('offline')
const fail = () => Promise.reject(failure)

/** A promise settled by hand, so a test holds a request in flight. */
function gate() {
	let open!: () => void
	const promise = new Promise<void>((resolve) => {
		open = resolve
	})
	return { hold: () => promise, open }
}

describe('a scan this page started', () => {
	// spec: SELFOLDERS-002.14
	it('moves it on chunk after chunk without a wait and reads the finished folders while it runs', async () => {
		const { scan, calls, waits } = fakeServer()

		const running = scan.start([100, 200])
		expect(scan.status.value).toBe('running')
		await running

		expect(calls.filter((call) => call !== 'latest')).toEqual(['start 100,200', 'run scan1', 'run scan1', 'run scan1', 'run scan1'])
		expect(calls.indexOf('latest', calls.indexOf('run scan1'))).toBeLessThan(calls.lastIndexOf('run scan1'))
		expect(calls.at(-1)).toBe('latest')
		expect(waits).toEqual([])
		expect(scan.job.row()).toEqual({ title: 'Selection folder scan', status: 'done', done: 4, total: 4, detail: '', pausable: true, resumable: false })
	})

	// spec: SELFOLDERS-002.15
	it('shows Pausing until the chunk in flight ends, sends no chunk while paused and goes on from there', async () => {
		const { scan, next, count, waits, wake } = fakeServer()
		const chunk = gate()
		next.run.push(chunk.hold)
		const running = scan.start([100])
		await flushPromises()

		scan.job.pause!()
		await flushPromises()
		expect(scan.status.value).toBe('pausing')
		chunk.open()
		await flushPromises()
		expect(scan.status.value).toBe('paused')
		expect(scan.place.value).toEqual({ pass: 'match', level: 1, done: 1, total: 4 })
		expect(waits.map((wait) => wait.seconds)).toEqual([30])
		await wake()
		expect([count('run'), scan.status.value]).toEqual([1, 'paused'])

		scan.job.resume!()
		expect(scan.status.value).toBe('running')
		await running
		expect(scan.status.value).toBe('done')
		expect(count('run')).toBe(4)
	})

	// spec: SELFOLDERS-002.15
	it('stops after the chunk in flight, also from a pause', async () => {
		const { scan, next, count } = fakeServer()
		const chunk = gate()
		next.run.push(chunk.hold)
		const running = scan.start([100])
		await flushPromises()

		scan.job.stop()
		scan.job.stop()
		expect(scan.status.value).toBe('stopping')
		chunk.open()
		await running
		expect([count('run'), count('stop'), scan.status.value]).toEqual([1, 1, 'stopped'])

		const paused = fakeServer(at(1, 'paused'))
		const attached = paused.scan.attach()
		await flushPromises()
		paused.scan.stop()
		await attached
		expect([paused.count('run'), paused.scan.status.value]).toEqual([0, 'stopped'])
	})

	// spec: SELFOLDERS-002.15
	it('sends a Stop pressed before the start answered to the scan that start made', async () => {
		const { scan, next, calls } = fakeServer(at(TOTAL, 'done', 'old'))
		await scan.reload()
		const start = gate()
		next.start.push(start.hold)

		const running = scan.start([100])
		scan.stop()
		expect(scan.status.value).toBe('stopping')
		start.open()
		await running

		expect(calls.filter((call) => call.startsWith('stop'))).toEqual(['stop scan1'])
		expect(scan.status.value).toBe('stopped')
	})

	// spec: SELFOLDERS-002.15
	it('sends a Pause pressed before the very first start answered, and none when that start failed', async () => {
		const { scan, next, count, unsent } = fakeServer()
		next.start.push(fail)
		const failed = scan.start([100])
		scan.pause()
		await failed
		await flushPromises()
		expect([scan.status.value, count('pause'), unsent]).toEqual(['failed', 0, []])

		const start = gate()
		next.start.push(start.hold)
		scan.start([100]).catch(() => undefined)
		scan.pause()
		start.open()
		await flushPromises()
		expect([scan.status.value, count('pause')]).toEqual(['paused', 1])
	})

	// spec: SELFOLDERS-002.15
	it('sends a Stop after the Pause still on its way, and shows the later one', async () => {
		const { scan, next, calls } = fakeServer()
		const chunk = gate()
		const pause = gate()
		next.run.push(chunk.hold)
		next.pause.push(pause.hold)
		const running = scan.start([100])
		await flushPromises()

		scan.pause()
		scan.stop()
		chunk.open()
		await flushPromises()
		expect(scan.status.value).toBe('stopping')
		pause.open()
		await running

		expect(calls.filter((call) => /pause|stop/.test(call))).toEqual(['pause scan1', 'stop scan1'])
		expect(scan.status.value).toBe('stopped')
	})

	// spec: SELFOLDERS-002.15
	it('says so and goes on when the Pause does not reach the server', async () => {
		const { scan, next, errors, unsent } = fakeServer()
		const chunk = gate()
		next.run.push(chunk.hold)
		next.pause.push(fail)
		const running = scan.start([100])
		await flushPromises()

		scan.pause()
		chunk.open()
		await running

		expect([errors, unsent, scan.status.value]).toEqual([[failure], ['pause'], 'done'])
	})

	// spec: SELFOLDERS-002.15
	it('says so when a Resume or a Stop does not reach the server, and stays paused', async () => {
		const { scan, api, server, unsent, count } = fakeServer(at(1, 'paused'))
		Object.assign(api, { resume: fail, stop: fail })
		scan.attach().catch(() => undefined)
		await flushPromises()

		scan.job.resume!()
		await flushPromises()
		scan.job.stop()
		await flushPromises()

		expect([unsent, scan.status.value, server.run?.state, count('run')]).toEqual([['resume', 'stop'], 'paused', 'paused', 0])
	})

	// spec: SELFOLDERS-002.14
	it('keeps the newer result when an older look at it answers late', async () => {
		const { scan, api, server } = fakeServer()
		const late = gate()
		const read = api.latest
		let looks = 0
		Object.assign(api, { latest: async () => {
			const answer = await read()
			if (looks++ === 0) {
				await late.hold()
			}
			return answer
		} })

		const running = scan.start([100])
		await flushPromises()
		expect(scan.latest.value?.scan).toEqual(server.run)
		late.open()
		await running

		expect([scan.latest.value?.scan?.state, looks > 1]).toEqual(['done', true])
	})

	// spec: SELFOLDERS-002.40
	it('starts nothing while its run is on, and lists a failed start', async () => {
		const { scan, next, count, errors } = fakeServer()
		const chunk = gate()
		next.run.push(chunk.hold)
		const running = scan.start([100])
		await flushPromises()
		await scan.start([200])
		expect(count('start')).toBe(1)
		chunk.open()
		await running

		next.start.push(fail)
		await scan.start([200])
		expect([errors, scan.status.value, scan.broken.value]).toEqual([[failure], 'failed', null])
		expect(scan.job.row()).toMatchObject({ status: 'failed', resumable: false })
	})
})

describe('a scan the server already has', () => {
	// spec: SELFOLDERS-002.16
	it('is taken over when the app opens and moved on to its end', async () => {
		const { scan, calls } = fakeServer(at(2))

		const attached = scan.attach()
		await flushPromises()
		await attached

		expect(calls).toEqual(['current', 'run scan1', 'run scan1', 'latest'])
		expect(scan.job.row()).toMatchObject({ status: 'done', done: 4, total: 4 })
	})

	// spec: SELFOLDERS-002.16
	it.each([
		['running', 'running', false],
		['pausing', 'pausing', false],
		['paused', 'paused', false],
		['stopping', 'stopping', false],
		['stopped', 'stopped', false],
		['done', 'done', false],
		['failed', 'failed', true],
	] as const)('shows the row of a %s run', async (state, status, resumable) => {
		const { scan, server } = fakeServer(at(3, state))
		server.busy = true

		scan.attach().catch(() => undefined)
		await flushPromises()

		expect(scan.job.row()).toEqual({ title: 'Selection folder scan', status, done: 3, total: 4, detail: '', pausable: true, resumable })
	})

	// spec: SELFOLDERS-002.41
	it('keeps an ended run listed until Dismiss, which the server hears; a running one stays', async () => {
		const ended = fakeServer(at(4))
		await ended.scan.attach()
		expect(ended.calls).toEqual(['current'])
		ended.scan.job.dismiss()
		expect([ended.scan.job.row(), ended.calls]).toEqual([null, ['current', 'dismiss']])
		ended.scan.job.dismiss()
		expect(ended.count('dismiss')).toBe(1)

		const running = fakeServer(at(1))
		running.server.busy = true
		running.scan.attach().catch(() => undefined)
		await flushPromises()
		running.scan.job.dismiss()
		expect([running.scan.status.value, running.count('dismiss')]).toEqual(['running', 0])
	})

	// spec: SELFOLDERS-002.41
	it('takes the row away at the next look once another device dismissed it', async () => {
		const { scan, server } = fakeServer(at(4))
		await scan.attach()
		expect(scan.job.row()).toMatchObject({ status: 'done' })

		server.run = null
		await scan.attach()

		expect([scan.job.row(), scan.status.value, scan.scan.value?.scanId]).toEqual([null, 'idle', 'scan1'])
	})

	// spec: SELFOLDERS-002.41
	it('keeps a row dismissed here away when an older look answers late', async () => {
		const { scan, next } = fakeServer(at(4))
		await scan.attach()
		const look = gate()
		next.current.push(look.hold)

		const looking = scan.attach()
		scan.dismiss()
		look.open()
		await looking

		expect(scan.job.row()).toBeNull()
	})

	// spec: SELFOLDERS-002.16
	it('takes over at the next look what another device started meanwhile, with its result', async () => {
		const { scan, server, count } = fakeServer(at(4))
		await scan.attach()

		server.run = at(4, 'done', 'scan2')
		await scan.attach()
		expect([scan.scan.value?.scanId, scan.latest.value?.scan?.scanId, count('run')]).toEqual(['scan2', 'scan2', 0])

		server.run = at(3)
		await scan.attach()
		expect([scan.status.value, count('run')]).toEqual(['done', 1])
	})

	/** A page that read the scan at one of four photos and gave up on the server after three failed requests. */
	async function lostPage() {
		const page = fakeServer(at(1))
		page.server.busy = true
		page.next.run.push(fail, fail, fail)
		await page.scan.reload()
		await flushPromises()
		await page.wake()
		await page.wake()
		expect([page.scan.broken.value, page.scan.latest.value?.scan?.passes.match.done]).toEqual(['lost', 1])
		return page
	}

	// spec: SELFOLDERS-002.41
	it('reads the result of its own scan that ended elsewhere while the page had lost the server', async () => {
		const { scan, server } = await lostPage()

		server.run = at(4)
		await scan.attach()

		expect([scan.status.value, scan.broken.value, scan.latest.value?.scan]).toEqual(['done', null, at(4)])
	})

	// spec: SELFOLDERS-002.41
	it('reads the result of its own scan that ended and was dismissed elsewhere, and offers no Resume', async () => {
		const { scan, api, server } = await lostPage()

		server.run = null
		Object.assign(api, { latest: async () => ({ ...latest(), scan: at(4) }) })
		await scan.attach()

		expect([scan.status.value, scan.broken.value, scan.scan.value, scan.latest.value?.scan]).toEqual(['idle', null, at(4), at(4)])
	})

	// spec: SELFOLDERS-002.41
	it('keeps a scan started while the result of a dismissed one is still being read', async () => {
		const { scan, api, server } = await lostPage()
		const late = gate()
		const read = api.latest
		server.run = null
		server.busy = false
		Object.assign(api, { latest: async () => {
			await late.hold()
			return { ...latest(), scan: at(4) }
		} })
		const looking = scan.attach()
		await flushPromises()

		Object.assign(api, { latest: read, start: async () => {
			server.run = at(0, 'running', 'scan2')
			return server.run
		}, run: () => new Promise(() => undefined) })
		scan.start([100]).catch(() => undefined)
		await flushPromises()
		late.open()
		await looking

		expect([scan.status.value, scan.scan.value?.scanId]).toEqual(['running', 'scan2'])
	})

	// spec: SELFOLDERS-002.41
	it('reads the result of a failed scan another device resumed to its end', async () => {
		const { scan, server } = fakeServer(at(2, 'failed'))
		await scan.attach()
		await scan.reload()
		expect(scan.broken.value).toBe('failed')

		server.run = at(4)
		await scan.attach()

		expect([scan.status.value, scan.broken.value, scan.latest.value?.scan]).toEqual(['done', null, at(4)])
	})

	// spec: SELFOLDERS-002.41
	it('reads the result of a scan that ended elsewhere when the page had none, and reads it once', async () => {
		const { scan, server, count } = fakeServer()
		await scan.reload()
		expect(scan.latest.value?.scan).toBeNull()

		server.run = at(4)
		await scan.attach()
		expect([scan.status.value, scan.latest.value?.scan]).toEqual(['done', at(4)])

		await scan.attach()
		expect(count('latest')).toBe(2)
	})

	// spec: SELFOLDERS-002.40
	it('keeps a failed start shown at the next look', async () => {
		const { scan, next, count } = fakeServer()
		next.start.push(fail)
		await scan.start([100])

		await scan.attach()

		expect([scan.status.value, count('current')]).toEqual(['failed', 0])
	})

	// spec: SELFOLDERS-001.6
	it('shows no row without a run and reports a failed look', async () => {
		const none = fakeServer()
		await none.scan.attach()
		expect([none.scan.status.value, none.scan.place.value, none.scan.job.row()]).toEqual(['idle', null, null])

		none.next.current.push(fail)
		await none.scan.attach()
		expect([none.scan.status.value, none.errors]).toEqual(['idle', [failure]])
	})

	// spec: SELFOLDERS-002.36
	it('waits while another worker holds it, then shows what that one did', async () => {
		const { scan, server, waits, wake, count } = fakeServer(at(1))
		server.busy = true
		const attached = scan.attach()
		await flushPromises()
		expect([count('run'), waits.map((wait) => wait.seconds)]).toEqual([1, [5]])

		server.run = at(4)
		await wake()
		await attached

		expect([scan.status.value, scan.place.value?.done]).toEqual(['done', 4])
	})

	// spec: SELFOLDERS-002.15
	it('goes on when another device resumes it, and leaves when that one dismissed it', async () => {
		const { scan, server, wake, count } = fakeServer(at(3, 'paused'))
		const attached = scan.attach()
		await flushPromises()
		expect(count('run')).toBe(0)
		server.run = at(3)
		await wake()
		await attached
		expect(scan.status.value).toBe('done')

		const gone = fakeServer(at(3, 'paused'))
		const left = gone.scan.attach()
		await flushPromises()
		gone.server.run = null
		await gone.wake()
		await left
		expect([gone.scan.status.value, gone.scan.scan.value]).toEqual(['idle', null])
	})

	// spec: SELFOLDERS-002.16
	it('is taken over by a load of the page too, by one worker only', async () => {
		const { scan, next, count } = fakeServer(at(1))
		const chunk = gate()
		next.run.push(chunk.hold)

		await scan.reload()
		await scan.reload()
		await flushPromises()
		expect([scan.load.value, scan.status.value, count('run')]).toEqual(['ready', 'running', 1])
		await scan.attach()
		expect(count('run')).toBe(1)
		chunk.open()
		await flushPromises()

		expect([scan.status.value, count('run')]).toEqual(['done', 3])
	})
})

describe('a scan that broke', () => {
	// spec: SELFOLDERS-002.38
	it('offers Resume after a failure the server tells, and goes on from its place', async () => {
		const { scan, calls } = fakeServer(at(3, 'failed'))
		await scan.attach()
		expect([scan.status.value, scan.broken.value]).toEqual(['failed', 'failed'])

		await scan.job.resume!()
		await flushPromises()

		expect(calls).toEqual(['current', 'resume scan1', 'run scan1', 'latest'])
		expect([scan.status.value, scan.broken.value]).toEqual(['done', null])
	})

	// spec: SELFOLDERS-002.16
	it('offers Resume for a scan left without a run, which has no row', async () => {
		const { scan } = fakeServer(at(3, 'failed'))
		await scan.reload()
		expect([scan.status.value, scan.broken.value, scan.job.row()]).toEqual(['idle', 'interrupted', null])

		await scan.resume()

		expect([scan.status.value, scan.broken.value]).toEqual(['done', null])
	})

	// spec: SELFOLDERS-002.38
	it('gives up after the third request in a row without an answer, and Resume tries again', async () => {
		const { scan, next, waits, wake, errors } = fakeServer(at(1))
		next.run.push(fail, fail, fail)
		const attached = scan.attach()
		await flushPromises()
		await wake()
		expect(scan.status.value).toBe('running')
		await wake()
		await attached
		expect(waits.map((wait) => wait.seconds)).toEqual([5, 5])
		expect(errors).toEqual([failure, failure, failure])
		expect([scan.status.value, scan.broken.value]).toEqual(['failed', 'lost'])

		await scan.resume()
		expect(scan.status.value).toBe('done')
	})

	// spec: SELFOLDERS-002.38
	it('forgets the lost requests once a chunk comes through', async () => {
		const { scan, next, wake } = fakeServer(at(0))
		const pass = async () => undefined
		next.run.push(fail, fail, pass, fail, fail)
		const attached = scan.attach()
		for (let failed = 0; failed < 4; failed++) {
			await flushPromises()
			await wake()
		}
		await attached

		expect(scan.status.value).toBe('done')
	})

	// spec: SELFOLDERS-001.5
	it('reports a failed load, and stays broken when Resume fails', async () => {
		const { scan, api, errors, unsent } = fakeServer(at(1, 'failed'))
		await scan.attach()
		Object.assign(api, { resume: fail, latest: fail })

		await scan.resume()
		await scan.reload()

		expect([scan.status.value, scan.load.value, scan.loadFailed.value]).toEqual(['failed', 'failed', true])
		expect([errors, unsent]).toEqual([[failure, failure], ['resume']])
	})
})

describe('with nothing on', () => {
	// spec: SELFOLDERS-002.15
	it('ignores Pause, Stop, Resume and Dismiss', async () => {
		const { scan, calls } = fakeServer()

		scan.pause()
		scan.stop()
		scan.dismiss()
		await scan.resume()

		expect([scan.status.value, calls]).toEqual(['idle', []])
	})
})
