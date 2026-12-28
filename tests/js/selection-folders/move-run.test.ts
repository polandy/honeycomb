// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { MoveResponseFile } from '../../../src/logic/move-report.ts'
import type { MoveRunDeps } from '../../../src/selection-folders/move-run.ts'
import type { MovePhoto } from '../../../src/selection-folders/trip-move-plan.ts'

import { describe, expect, it } from 'vitest'
import { RequestTimeoutError } from '../../../src/logic/timed-request.ts'
import { useSelectionMove } from '../../../src/selection-folders/move-run.ts'

/** A photo `leadId` with a sidecar `leadId + 1000`, from `/sel` to `/Trips/A`. */
function photo(leadId: number): MovePhoto {
	return {
		folderId: 200,
		leadId,
		path: `/sel/${leadId}.jpg`,
		files: [{ fileId: leadId, etag: `e${leadId}`, path: `/Trips/A/${leadId}.jpg` }, { fileId: leadId + 1000, etag: 'x', path: `/Trips/A/${leadId}.jpg.xmp` }],
		from: [`/sel/${leadId}.jpg`, `/sel/${leadId}.jpg.xmp`],
	}
}

const photos = (count: number) => Array.from({ length: count }, (_, index) => photo(index + 1))

/** A fake server: every file moves to its path with new id `fileId + 5000`, unless `results` names another result for the photo's lead. */
function fake(results: Record<number, string> = {}, overrides: Partial<MoveRunDeps['api']> = {}) {
	const sent: number[][] = []
	const errors: unknown[] = []
	const deps: MoveRunDeps = {
		api: {
			move: async (chunk) => {
				sent.push(chunk.map((files) => files[0]!.fileId))
				return chunk.map((files): MoveResponseFile[] => files.map((file) => {
					const result = results[files[0]!.fileId] ?? 'moved'
					return result === 'moved' ? { fileId: file.fileId, result, replaced: false, path: file.path, newFileId: file.fileId + 5000, etag: `n${file.fileId}` } : { fileId: file.fileId, result, replaced: false }
				}))
			},
			...overrides,
		},
	}
	return { deps, sent, errors, onError: (error: unknown) => errors.push(error) }
}

describe('useSelectionMove', () => {
	// spec: SELFOLDERS-006.4
	it('shows the run from the first frame, sends chunks of 5 then 10 photos and ends done', async () => {
		const { deps, sent, onError } = fake()
		const job = useSelectionMove(deps, onError)

		const running = job.start(photos(40))
		expect(job.status.value).toBe('running')
		expect(job.job.row()).toMatchObject({ title: 'Moving photos', status: 'running', done: 0, total: 40, pausable: false })
		await running

		expect(sent.map((chunk) => chunk.length)).toEqual([5, 10, 10, 10, 5])
		expect(job.status.value).toBe('done')
		expect(job.report.value).toMatchObject({ moved: 40, total: 40, kept: [] })
		expect(job.job.kind).toBe('selection-folders-move')
	})

	// spec: SELFOLDERS-006.4
	it('keeps what Undo needs: each moved file at its new id and etag, back to where it came from', async () => {
		const { deps, onError } = fake()
		const job = useSelectionMove(deps, onError)

		await job.start(photos(2))

		expect(job.report.value?.undo).toEqual([
			[{ fileId: 5001, etag: 'n1', path: '/sel/1.jpg' }, { fileId: 6001, etag: 'n1001', path: '/sel/1.jpg.xmp' }],
			[{ fileId: 5002, etag: 'n2', path: '/sel/2.jpg' }, { fileId: 6002, etag: 'n1002', path: '/sel/2.jpg.xmp' }],
		])
	})

	// spec: SELFOLDERS-006.5
	it('ends partial and names a photo whose name is taken, and any other photo that stayed', async () => {
		const { deps, onError } = fake({ 2: 'exists', 3: 'locked' })
		const job = useSelectionMove(deps, onError)

		await job.start(photos(4))

		expect(job.status.value).toBe('partial')
		expect(job.report.value).toMatchObject({
			moved: 2,
			total: 4,
			kept: [{ leadId: 2, path: '/sel/2.jpg', reason: 'nameTaken' }, { leadId: 3, path: '/sel/3.jpg', reason: 'failed' }],
		})
		expect(job.report.value?.undo.map((files) => files[0]!.fileId)).toEqual([5001, 5004])
	})

	// spec: SELFOLDERS-006.5
	it('names a taken name when only the sidecar meets one and the photo itself was skipped', async () => {
		const { deps, onError } = fake({}, { move: async (chunk) => chunk.map((files) => [{ fileId: files[0]!.fileId, result: 'skipped', replaced: false }, { fileId: files[1]!.fileId, result: 'exists', replaced: false }]) })
		const job = useSelectionMove(deps, onError)

		await job.start(photos(1))

		expect(job.report.value).toMatchObject({ moved: 0, kept: [{ leadId: 1, path: '/sel/1.jpg', reason: 'nameTaken' }], undo: [] })
	})

	// spec: SELFOLDERS-006.5
	it('counts a photo as moved only when all its files moved', async () => {
		const { deps, onError } = fake({}, { move: async (chunk) => chunk.map((files) => [{ fileId: files[0]!.fileId, result: 'moved', replaced: false, path: files[0]!.path, newFileId: 7000, etag: 'n' }, { fileId: files[1]!.fileId, result: 'exists', replaced: false }]) })
		const job = useSelectionMove(deps, onError)

		await job.start(photos(1))

		expect(job.status.value).toBe('partial')
		expect(job.report.value).toMatchObject({ moved: 0, kept: [{ leadId: 1, reason: 'nameTaken' }] })
		expect(job.report.value?.undo).toEqual([[{ fileId: 7000, etag: 'n', path: '/sel/1.jpg' }]])
	})

	// spec: SELFOLDERS-006.4
	it('ends stopped after the chunk in flight and sends no more', async () => {
		const { deps, sent, onError } = fake()
		const job = useSelectionMove(deps, onError)

		const running = job.start(photos(20))
		job.stop()
		expect(job.status.value).toBe('stopping')
		await running

		expect(sent).toEqual([[1, 2, 3, 4, 5]])
		expect(job.status.value).toBe('stopped')
		expect(job.report.value).toMatchObject({ moved: 5, total: 20 })
	})

	// spec: SELFOLDERS-006.4
	it('ends failed when the first request fails and partial when a later one does, the unsent photos kept', async () => {
		const failure = new Error('500')
		const first = fake({}, { move: async () => Promise.reject(failure) })
		const failed = useSelectionMove(first.deps, first.onError)
		await failed.start(photos(3))

		let calls = 0
		const later = fake()
		const answer = later.deps.api.move
		const partial = useSelectionMove({ api: { move: async (chunk) => (++calls === 2 ? Promise.reject(new Error('500')) : answer(chunk)) } }, later.onError)
		await partial.start(photos(7))

		expect(failed.status.value).toBe('failed')
		expect(failed.unanswered.value).toBe(false)
		expect(first.errors).toEqual([failure])
		expect(partial.status.value).toBe('partial')
		expect(partial.report.value?.kept.map((kept) => [kept.leadId, kept.reason])).toEqual([[6, 'unsent'], [7, 'unsent']])
	})

	// spec: SELFOLDERS-006.4
	it('marks a run without an answer in time', async () => {
		const { deps, onError } = fake({}, { move: async () => Promise.reject(new RequestTimeoutError(90_000)) })
		const job = useSelectionMove(deps, onError)

		await job.start(photos(2))

		expect(job.unanswered.value).toBe(true)
	})

	// spec: SELFOLDERS-006.4
	it('holds the photos in flight while their request runs and lets an ended job leave the list', async () => {
		let release: () => void = () => {}
		const { deps, onError } = fake()
		const answer = deps.api.move
		const job = useSelectionMove({ api: { move: async (chunk) => {
			await new Promise<void>((resolve) => (release = resolve))
			return answer(chunk)
		} } }, onError)
		expect(job.job.row()).toBeNull()

		const running = job.start(photos(2))
		await Promise.resolve()
		expect([...job.inFlight.value]).toEqual([1, 2])
		job.dismiss()
		expect(job.status.value).toBe('running')
		release()
		await running
		job.dismiss()

		expect(job.inFlight.value.size).toBe(0)
		expect(job.status.value).toBe('idle')
		job.stop()
		expect(job.status.value).toBe('idle')
	})

	// spec: SELFOLDERS-006.4
	it('puts the moved photos back with Undo and reports how many came back', async () => {
		const { deps, sent, onError } = fake({ 2: 'exists' })
		const job = useSelectionMove(deps, onError)
		await job.start(photos(3))
		sent.length = 0

		const undone = await job.undo()

		expect(sent).toEqual([[5001, 5003]])
		expect(undone).toEqual({ moved: 2, failed: 0 })
	})

	// spec: SELFOLDERS-006.4
	it('counts the photos Undo could not put back and survives a failed request', async () => {
		const { deps, onError, errors } = fake()
		const job = useSelectionMove(deps, onError)
		await job.start(photos(2))
		const failure = new Error('500')
		const broken = useSelectionMove({ api: { move: async (chunk) => (chunk[0]![0]!.fileId > 5000 ? Promise.reject(failure) : deps.api.move(chunk)) } }, onError)
		await broken.start(photos(2))

		const undone = await broken.undo()

		expect(undone).toEqual({ moved: 0, failed: 2 })
		expect(errors).toEqual([failure])
		expect(await useSelectionMove(deps, onError).undo()).toEqual({ moved: 0, failed: 0 })
	})

	// spec: SELFOLDERS-006.4
	it('does nothing for no photo', async () => {
		const { deps, sent, onError } = fake()
		const job = useSelectionMove(deps, onError)

		await job.start([])

		expect(sent).toEqual([])
		expect(job.status.value).toBe('done')
	})
})
