// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { RejectFolder } from '../../../src/logic/library-rejects.ts'
import type { TrashRequestFile, TrashResponseFile } from '../../../src/logic/trash-report.ts'
import type { LibraryRejectsApi, RejectsStart, RescueFlag } from '../../../src/trash/library-rejects-flow.ts'

import { describe, expect, it, vi } from 'vitest'
import { useLibraryRejects } from '../../../src/trash/library-rejects-flow.ts'

const MB = 1024 * 1024

/** A folder of single JPEG rejects with ids from `first`. */
function folder(fileId: number, path: string, count: number, first: number, overrides: Partial<RejectFolder> = {}): RejectFolder {
	const pictures = Array.from({ length: count }, (_, index) => ({ members: [{ fileId: first + index, name: `IMG_${first + index}.JPG`, size: MB, etag: `e${first + index}` }], sidecars: [] }))
	return { fileId, path, done: false, shared: false, writable: true, pictures, ...overrides }
}

const LIBRARY: Record<string, RejectFolder[]> = {
	'/Photos': [
		folder(11, '/Photos/Alps', 3, 100),
		folder(12, '/Photos/Beach', 2, 200, { done: true }),
		folder(13, '/Photos/Lena', 1, 300, { shared: true }),
		folder(14, '/Photos/Locked', 1, 400, { writable: false }),
	],
	'/Archive': [folder(21, '/Archive/Old', 4, 500)],
}

const LEVEL_START: RejectsStart = { scope: 'level', folder: null, level: { path: '/Photos', name: 'Photos' }, roots: ['/Photos', '/Archive'] }

/** A trash endpoint that answers every file with `results[fileId]`, trashed by default. */
function trashAnswering(results: Record<number, string> = {}) {
	return vi.fn(async (chunk: readonly (readonly TrashRequestFile[])[]): Promise<TrashResponseFile[][]> => chunk.map((picture) => picture.map(({ fileId }) => ({ fileId, result: results[fileId] ?? (picture[0]!.permanent ? 'deleted' : 'trashed') }))))
}

function setup(api: Partial<LibraryRejectsApi> = {}, permanentDelete = true) {
	const full: LibraryRejectsApi = {
		list: vi.fn(async (root: string) => ({ folders: LIBRARY[root] ?? [], truncated: false })),
		trash: trashAnswering(),
		restore: vi.fn(async (pictures: readonly (readonly number[])[]) => pictures.map((picture) => picture.map((fileId) => ({ fileId, result: 'restored' })))),
		saveFlags: vi.fn(async (items: readonly RescueFlag[]) => ({ saved: items.map((item) => item.fileId), skipped: [] })),
		...api,
	}
	const toast = vi.fn()
	const toastError = vi.fn()
	const refresh = vi.fn(async () => {})
	const flow = useLibraryRejects(full, { toast, toastError, refresh, permanentDelete: () => permanentDelete })
	return { flow, api: full, toast, toastError, refresh }
}

describe('useLibraryRejects', () => {
	// spec: DELETE-005.7
	it('lists every root once and counts the scopes, leaving out shared and read-only folders by default', async () => {
		const { flow, api } = setup()

		await flow.start(LEVEL_START)

		expect(api.list).toHaveBeenCalledTimes(2)
		expect(api.list).toHaveBeenCalledWith('/Photos', '', true)
		expect(flow.step.value).toBe('scope')
		expect(flow.scope.value).toBe('level')
		expect(flow.scopePhotos('level')).toBe(5)
		expect(flow.scopePhotos('library')).toBe(9)
		expect(flow.sharedFolders.value).toEqual(['Lena'])
		expect(flow.readOnlyFolders.value).toEqual(['Locked'])
		expect(flow.notDonePhotos.value).toBe(3)

		flow.includeShared.value = true
		expect(flow.scopePhotos('level')).toBe(6)
		flow.onlyDone.value = true
		expect(flow.scopePhotos('level')).toBe(2)
	})

	// spec: DELETE-005.7
	it('says so when the listing failed, and lists again on retry', async () => {
		const list = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ folders: LIBRARY['/Photos'], truncated: true })
		const { flow } = setup({ list })

		await flow.start({ ...LEVEL_START, roots: ['/Photos'] })
		expect(flow.step.value).toBe('failed')

		await flow.retry()
		expect(flow.step.value).toBe('scope')
		expect(flow.truncated.value).toBe(true)
	})

	// spec: DELETE-005.8
	it('rescues a picture as unflagged, rejects it again on a second tap, and counts without the rescued one', async () => {
		const { flow, api } = setup()
		await flow.start({ ...LEVEL_START, scope: 'folder', folder: { path: '/Photos/Alps', name: 'Alps' } })
		flow.toReview()
		const picture = flow.choice.value.chosen[0]!.pictures[0]!

		await flow.toggleRescue(picture)
		expect(api.saveFlags).toHaveBeenLastCalledWith([{ fileId: 100, flag: 'unflagged', keepRaw: false }])
		expect(flow.rescued.value.has(100)).toBe(true)
		expect(flow.summary.value.photos).toBe(2)

		await flow.toggleRescue(picture)
		expect(api.saveFlags).toHaveBeenLastCalledWith([{ fileId: 100, flag: 'rejected', keepRaw: false }])
		expect(flow.summary.value.photos).toBe(3)
	})

	// spec: DELETE-005.8
	it('keeps the picture rejected and says so when the rescue cannot be saved', async () => {
		const { flow, toastError } = setup({ saveFlags: vi.fn().mockRejectedValue(new Error('offline')) })
		await flow.start(LEVEL_START)

		await flow.toggleRescue(flow.choice.value.chosen[0]!.pictures[0]!)

		expect(flow.rescued.value.size).toBe(0)
		expect(toastError).toHaveBeenCalledWith('Could not save the photo; it stays rejected.')
	})

	// spec: DELETE-005.8
	it('keeps the picture rejected when the server skips a member of the rescue', async () => {
		const { flow, toastError } = setup({ saveFlags: vi.fn(async () => ({ saved: [], skipped: [{ fileId: 100, reason: 'notPermitted' }] })) })
		await flow.start(LEVEL_START)

		await flow.toggleRescue(flow.choice.value.chosen[0]!.pictures[0]!)

		expect(flow.rescued.value.size).toBe(0)
		expect(toastError).toHaveBeenCalledWith('Could not save the photo; it stays rejected.')
	})

	// spec: DELETE-005.10
	it('asks for the typed word for the whole library only, and goes back step by step', async () => {
		const { flow } = setup()
		await flow.start(LEVEL_START)
		flow.toReview()
		flow.toSummary()
		expect(flow.canMove.value).toBe(true)

		flow.back()
		flow.back()
		expect(flow.step.value).toBe('scope')
		flow.scope.value = 'library'
		flow.toReview()
		flow.toSummary()
		expect(flow.typedNeeded.value).toBe(true)
		expect(flow.canMove.value).toBe(false)
		flow.typed.value = 'delete'
		expect(flow.canMove.value).toBe(true)
	})

	// spec: DELETE-005.11, DELETE-005.15
	it('moves the chosen pictures with expect rejected, and Close toasts what moved with Restore', async () => {
		const { flow, api, toast, refresh } = setup()
		await flow.start(LEVEL_START)
		flow.toReview()
		flow.toSummary()

		await flow.move()

		expect(api.trash).toHaveBeenCalled()
		expect(vi.mocked(api.trash).mock.calls.every(([, expect]) => expect === 'rejected')).toBe(true)
		expect(vi.mocked(api.trash).mock.calls.flatMap(([chunk]) => chunk.map((picture) => picture[0]!.fileId))).toEqual([100, 101, 102, 200, 201])
		expect(flow.step.value).toBe('result')
		expect(flow.result.value).toMatchObject({ moved: 5, files: 5, bytes: 5 * MB, stayed: 0, notMoved: 0, stopped: false, problems: [] })

		await flow.done()
		expect(flow.step.value).toBe('closed')
		expect(toast).toHaveBeenCalledWith('Moved 5 photos · 5 MB to the Nextcloud trash bin', expect.objectContaining({ label: 'Restore' }))
		expect(refresh).toHaveBeenCalled()
	})

	// spec: DELETE-005.12
	it('marks the result stopped when Stop was pressed during the run', async () => {
		let stop = (): void => {}
		const trash = vi.fn(async (chunk: readonly (readonly TrashRequestFile[])[]) => {
			stop()
			return chunk.map((picture) => picture.map(({ fileId }) => ({ fileId, result: 'trashed' })))
		})
		const { flow } = setup({ trash })
		stop = () => flow.stop()
		await flow.start({ ...LEVEL_START, roots: ['/Archive'], level: null, scope: 'library' })
		flow.toReview()
		flow.toSummary()

		await flow.move()

		expect(trash).toHaveBeenCalledTimes(1)
		expect(flow.stopping.value).toBe(true)
		expect(flow.result.value).toMatchObject({ moved: 1, notMoved: 3, stopped: true })
	})

	// spec: DELETE-005.13
	it('counts the photos that stayed and names the files that failed', async () => {
		const { flow } = setup({ trash: trashAnswering({ 100: 'decisionChanged', 101: 'locked' }) })
		await flow.start({ ...LEVEL_START, scope: 'folder', folder: { path: '/Photos/Alps', name: 'Alps' } })
		flow.toReview()
		flow.toSummary()

		await flow.move()

		expect(flow.result.value).toMatchObject({ moved: 1, stayed: 1, problems: [{ name: 'IMG_101.JPG', reason: 'File is locked (another process is writing to it)' }] })
	})

	// spec: DELETE-005.14
	it('asks before deleting for good what the trash bin would not keep, and sends it permanent on confirm', async () => {
		const trash = trashAnswering({ 101: 'noTrashBin' })
		trash.mockImplementation(async (chunk) => chunk.map((picture) => picture.map(({ fileId, permanent }) => ({ fileId, result: permanent ? 'deleted' : fileId === 101 ? 'noTrashBin' : 'trashed' }))))
		const { flow } = setup({ trash })
		await flow.start({ ...LEVEL_START, scope: 'folder', folder: { path: '/Photos/Alps', name: 'Alps' } })
		flow.toReview()
		flow.toSummary()

		await flow.move()
		expect(flow.step.value).toBe('permanent')
		expect(flow.unkept.value).toEqual([{ name: 'IMG_101.JPG', reason: 'No trash bin on this storage' }])

		await flow.confirmPermanent()
		expect(trash).toHaveBeenLastCalledWith([[{ fileId: 101, etag: 'e101', permanent: true }]], 'rejected')
		expect(flow.step.value).toBe('result')
		expect(flow.result.value).toMatchObject({ moved: 3, problems: [] })
	})

	// spec: DELETE-005.14
	it('keeps what the trash bin would not keep when the warning is cancelled or delete for good is off', async () => {
		const trash = trashAnswering({ 101: 'tooLarge' })
		const { flow } = setup({ trash })
		await flow.start({ ...LEVEL_START, scope: 'folder', folder: { path: '/Photos/Alps', name: 'Alps' } })
		flow.toReview()
		flow.toSummary()
		await flow.move()

		flow.skipPermanent()
		expect(flow.step.value).toBe('result')
		expect(flow.result.value).toMatchObject({ moved: 2, problems: [{ name: 'IMG_101.JPG', reason: 'Larger than the trash bin allows' }] })

		const off = setup({ trash: trashAnswering({ 101: 'tooLarge' }) }, false)
		await off.flow.start({ ...LEVEL_START, scope: 'folder', folder: { path: '/Photos/Alps', name: 'Alps' } })
		off.flow.toReview()
		off.flow.toSummary()
		await off.flow.move()
		expect(off.flow.step.value).toBe('result')
	})

	// spec: DELETE-005.15
	it('says a failed request in the result and moves nothing more', async () => {
		const { flow } = setup({ trash: vi.fn().mockRejectedValue(new Error('offline')) })
		await flow.start({ ...LEVEL_START, scope: 'folder', folder: { path: '/Photos/Alps', name: 'Alps' } })
		flow.toReview()
		flow.toSummary()

		await flow.move()

		expect(flow.result.value).toMatchObject({ moved: 0, notMoved: 3, failed: true })
	})

	// spec: DELETE-005.19
	it('restores what moved and toasts it, naming the photos that could not come back', async () => {
		const restore = vi.fn(async (pictures: readonly (readonly number[])[]) => pictures.map((picture) => picture.map((fileId) => ({ fileId, result: fileId === 102 ? 'conflict' : 'restored' }))))
		const { flow, api, toast, refresh } = setup({ restore })
		await flow.start({ ...LEVEL_START, scope: 'folder', folder: { path: '/Photos/Alps', name: 'Alps' } })
		flow.toReview()
		flow.toSummary()
		await flow.move()

		await flow.restore()

		expect(api.restore).toHaveBeenCalledWith([[100], [101], [102]])
		expect(toast).toHaveBeenCalledWith('Restored 2 photos from the trash bin; they are rejected again', null, undefined, ['IMG_102.JPG: A file of that name is in its place'])
		expect(flow.step.value).toBe('closed')
		expect(refresh).toHaveBeenCalled()
	})

	// spec: DELETE-005.19
	it('says so when the restore fails, and closes', async () => {
		const { flow, toastError } = setup({ restore: vi.fn().mockRejectedValue(new Error('offline')) })
		await flow.start({ ...LEVEL_START, scope: 'folder', folder: { path: '/Photos/Alps', name: 'Alps' } })
		flow.toReview()
		flow.toSummary()
		await flow.move()

		await flow.restore()

		expect(toastError).toHaveBeenCalledWith('Could not restore the photos; they are still in the Nextcloud trash bin.')
		expect(flow.step.value).toBe('closed')
	})

	// spec: DELETE-005.15
	it('closes without a toast when nothing moved', async () => {
		const { flow, toast } = setup({ trash: trashAnswering({ 100: 'changed', 101: 'changed', 102: 'changed' }) })
		await flow.start({ ...LEVEL_START, scope: 'folder', folder: { path: '/Photos/Alps', name: 'Alps' } })
		flow.toReview()
		flow.toSummary()
		await flow.move()

		await flow.done()

		expect(toast).not.toHaveBeenCalled()
		flow.close()
		expect(flow.step.value).toBe('closed')
	})
})
