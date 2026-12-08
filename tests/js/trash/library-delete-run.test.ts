// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { TrashExpectation, TrashRequestFile, TrashResponseFile } from '../../../src/logic/trash-report.ts'

import { describe, expect, it, vi } from 'vitest'
import { runLibraryDelete } from '../../../src/trash/library-delete-run.ts'

/** Pictures of one file each, ids 1..n. */
function pictures(count: number): TrashRequestFile[][] {
	return Array.from({ length: count }, (_, index) => [{ fileId: index + 1, etag: `e${index + 1}` }])
}

/** A trash endpoint that answers every file with `results[fileId]`, trashed by default. */
function endpoint(results: Record<number, string> = {}) {
	return vi.fn(async (chunk: readonly (readonly TrashRequestFile[])[], _expect: TrashExpectation): Promise<TrashResponseFile[][]> => chunk.map((picture) => picture.map(({ fileId }) => ({ fileId, result: results[fileId] ?? 'trashed' }))))
}

describe('runLibraryDelete', () => {
	// spec: DELETE-005.11
	it('sends whole pictures in chunks within the limits, every one with expect rejected, and counts them', async () => {
		const trash = endpoint()
		const progress = vi.fn()

		const outcome = await runLibraryDelete(pictures(25), { trash, stopped: () => false, progress })

		expect(trash.mock.calls.every(([, expect]) => expect === 'rejected')).toBe(true)
		expect(trash.mock.calls.map(([chunk]) => chunk.length)).toEqual([1, 2, 4, 8, 10])
		expect(outcome).toMatchObject({ moved: 25, stayed: 0, failed: [], unkept: [], notMoved: 0, stopped: false, error: null })
		expect(progress).toHaveBeenLastCalledWith(25, 25)
	})

	// spec: DELETE-005.12
	it('sends no further chunk once stopped and counts the photos not moved', async () => {
		let stop = false
		const trash = vi.fn(async (chunk: readonly (readonly TrashRequestFile[])[]) => {
			stop = true
			return endpoint()(chunk, 'rejected')
		})

		const outcome = await runLibraryDelete(pictures(25), { trash, stopped: () => stop, progress: () => {} }, { first: 1, pictures: 10, files: 500, inFlight: 1 })

		expect(trash).toHaveBeenCalledTimes(1)
		expect(outcome).toMatchObject({ moved: 1, notMoved: 24, stopped: true })
	})

	// spec: DELETE-005.13, DELETE-005.14
	it('counts the photos that stayed, the failed files and the files the trash bin would not keep', async () => {
		const outcome = await runLibraryDelete(pictures(5), { trash: endpoint({ 2: 'decisionChanged', 3: 'changed', 4: 'tooLarge', 5: 'locked' }), stopped: () => false, progress: () => {} })

		expect(outcome).toMatchObject({ moved: 1, stayed: 2, unkept: [4], failed: [{ fileId: 5, result: 'locked' }], notMoved: 0 })
	})

	// spec: DELETE-005.11
	it('ends with the error of a failed request and counts the pictures it left', async () => {
		const error = new Error('offline')
		const trash = vi.fn().mockResolvedValueOnce([[{ fileId: 1, result: 'trashed' }]]).mockRejectedValue(error)

		const outcome = await runLibraryDelete(pictures(3), { trash, stopped: () => false, progress: () => {} }, { first: 1, pictures: 1, files: 500, inFlight: 1 })

		expect(outcome).toMatchObject({ moved: 1, notMoved: 2, error, stopped: false })
		expect(outcome.answers).toEqual([[{ fileId: 1, result: 'trashed' }]])
	})

	// spec: DELETE-005.11
	it('sends nothing for no pictures', async () => {
		const trash = endpoint()

		await expect(runLibraryDelete([], { trash, stopped: () => false, progress: () => {} })).resolves.toMatchObject({ moved: 0, notMoved: 0, answers: [] })
		expect(trash).not.toHaveBeenCalled()
	})
})
