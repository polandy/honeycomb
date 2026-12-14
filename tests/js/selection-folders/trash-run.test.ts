// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { TrashAnswer } from '../../../src/selection-folders/selection-folders-api.ts'
import type { TrashPair } from '../../../src/selection-folders/trash-plan.ts'
import type { TrashRunDeps } from '../../../src/selection-folders/trash-run.ts'

import { describe, expect, it } from 'vitest'
import { RequestTimeoutError } from '../../../src/logic/timed-request.ts'
import { useCopyTrash } from '../../../src/selection-folders/trash-run.ts'

/** An identical copy `copyId` with a sidecar `copyId + 1000`, of original `copyId + 500`. */
function pair(copyId: number): TrashPair {
	return { folderId: 100, copyId, path: `/sel/${copyId}.jpg`, copyClass: 'identical', copy: [{ fileId: copyId, etag: `e${copyId}` }, { fileId: copyId + 1000, etag: 'x' }], original: { fileId: copyId + 500, etag: 'o' } }
}

const pairs = (count: number) => Array.from({ length: count }, (_, index) => pair(index + 1))

/** A fake server: every copy file trashed unless `results` names another result for its copy; each file 10 bytes. */
function fake(results: Record<number, string> = {}, overrides: Partial<TrashRunDeps['api']> = {}) {
	const sent: number[][] = []
	const errors: unknown[] = []
	const deps: TrashRunDeps = {
		api: {
			trash: async (chunk) => {
				sent.push(chunk.map((one) => one.copy[0]!.fileId))
				const answer: TrashAnswer = { pairs: chunk.map((one) => one.copy.map((file) => ({ fileId: file.fileId, result: results[one.copy[0]!.fileId] ?? 'trashed' }))), freed: 0 }
				return { ...answer, freed: answer.pairs.flat().filter((file) => file.result === 'trashed').length * 10 }
			},
			...overrides,
		},
	}
	return { deps, sent, errors, onError: (error: unknown) => errors.push(error) }
}

describe('useCopyTrash', () => {
	// spec: SELFOLDERS-005.11
	it('shows the run from the first frame, sends chunks of 5 doubling to 50 copies and ends done with the bytes freed', async () => {
		const { deps, sent, onError } = fake()
		const job = useCopyTrash(deps, onError)

		const running = job.start(pairs(40))
		expect(job.status.value).toBe('running')
		expect(job.place.value).toEqual({ done: 0, total: 40 })
		expect(job.job.row()).toMatchObject({ title: 'Moving copies to trash', status: 'running', done: 0, total: 40, pausable: false })
		await running

		expect(sent.map((chunk) => chunk.length)).toEqual([5, 10, 20, 5])
		expect(job.status.value).toBe('done')
		expect(job.report.value).toEqual({ moved: 40, total: 40, freed: 800, kept: [] })
		expect(job.place.value).toEqual({ done: 40, total: 40 })
	})

	// spec: SELFOLDERS-005.5, SELFOLDERS-005.11
	it('ends partial and lists each kept copy with why', async () => {
		const { deps, onError } = fake({ 2: 'originalChanged', 3: 'notTagged', 4: 'tooLarge' })
		const job = useCopyTrash(deps, onError)

		await job.start(pairs(5))

		expect(job.status.value).toBe('partial')
		expect(job.report.value).toEqual({
			moved: 2,
			total: 5,
			freed: 40,
			kept: [
				{ copyId: 2, path: '/sel/2.jpg', reason: 'originalChanged' },
				{ copyId: 3, path: '/sel/3.jpg', reason: 'notTagged' },
				{ copyId: 4, path: '/sel/4.jpg', reason: 'notMoved' },
			],
		})
	})

	// spec: SELFOLDERS-005.11
	it('ends stopped after the chunk in flight and sends no more', async () => {
		const { deps, sent, onError } = fake()
		const job = useCopyTrash(deps, onError)

		const running = job.start(pairs(20))
		job.stop()
		expect(job.status.value).toBe('stopping')
		await running

		expect(sent).toEqual([[1, 2, 3, 4, 5]])
		expect(job.status.value).toBe('stopped')
		expect(job.report.value).toMatchObject({ moved: 5, total: 20, kept: [] })
	})

	// spec: SELFOLDERS-005.11
	it('ends failed when the first request fails, nothing moved', async () => {
		const failure = new Error('500')
		const { deps, errors, onError } = fake({}, { trash: async () => Promise.reject(failure) })
		const job = useCopyTrash(deps, onError)

		await job.start(pairs(3))

		expect(job.status.value).toBe('failed')
		expect(job.unanswered.value).toBe(false)
		expect(job.report.value).toMatchObject({ moved: 0, total: 3 })
		expect(errors).toEqual([failure])
	})

	// spec: SELFOLDERS-005.11
	it('ends partial when a later request fails, the unsent copies kept', async () => {
		let calls = 0
		const { deps, onError } = fake()
		const answer = deps.api.trash
		const job = useCopyTrash({ api: { trash: async (chunk) => (++calls === 2 ? Promise.reject(new Error('500')) : answer(chunk)) } }, onError)

		await job.start(pairs(7))

		expect(job.status.value).toBe('partial')
		expect(job.report.value?.moved).toBe(5)
		expect(job.report.value?.kept.map((kept) => [kept.copyId, kept.reason])).toEqual([[6, 'unsent'], [7, 'unsent']])
	})

	// spec: SELFOLDERS-005.11
	it('marks a run without an answer in time, which may have run on the server', async () => {
		const { deps, onError } = fake({}, { trash: async () => Promise.reject(new RequestTimeoutError(90_000)) })
		const job = useCopyTrash(deps, onError)

		await job.start(pairs(2))

		expect(job.status.value).toBe('failed')
		expect(job.unanswered.value).toBe(true)
	})

	// spec: SELFOLDERS-005.11
	it('holds the copies in flight while their request runs', async () => {
		let release: () => void = () => {}
		const { deps, onError } = fake()
		const answer = deps.api.trash
		const job = useCopyTrash({ api: { trash: async (chunk) => {
			await new Promise<void>((resolve) => (release = resolve))
			return answer(chunk)
		} } }, onError)

		const running = job.start(pairs(2))
		await Promise.resolve()
		expect([...job.inFlight.value]).toEqual([1, 2])
		release()
		await running

		expect(job.inFlight.value.size).toBe(0)
	})

	// spec: SELFOLDERS-005.11
	it('leaves the job list once dismissed, but not while it runs', async () => {
		const { deps, onError } = fake()
		const job = useCopyTrash(deps, onError)
		expect(job.job.row()).toBeNull()

		const running = job.start(pairs(1))
		job.dismiss()
		expect(job.status.value).toBe('running')
		await running
		job.dismiss()

		expect(job.status.value).toBe('idle')
		expect(job.job.row()).toBeNull()
		job.stop()
		expect(job.status.value).toBe('idle')
	})

	// spec: SELFOLDERS-005.11
	it('does nothing for no copy', async () => {
		const { deps, sent, onError } = fake()
		const job = useCopyTrash(deps, onError)

		await job.start([])

		expect(sent).toEqual([])
		expect(job.status.value).toBe('done')
		expect(job.report.value).toEqual({ moved: 0, total: 0, freed: 0, kept: [] })
	})
})
