// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { QueuedPicture } from '../../../src/logic/delete-queue.ts'
import type { RejectFolder } from '../../../src/logic/library-rejects.ts'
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

function setup(api: Partial<LibraryRejectsApi> = {}) {
	const full: LibraryRejectsApi = {
		list: vi.fn(async (root: string) => ({ folders: LIBRARY[root] ?? [], truncated: false })),
		saveFlags: vi.fn(async (items: readonly RescueFlag[]) => ({ saved: items.map((item) => item.fileId), skipped: [] })),
		...api,
	}
	const toastError = vi.fn()
	const startDelete = vi.fn()
	const flow = useLibraryRejects(full, { toastError, startDelete })
	return { flow, api: full, toastError, startDelete }
}

/** The queued picture of a single JPEG `fileId` in `folder`. */
function queued(folder: string, fileId: number, etag = `e${fileId}`): QueuedPicture {
	return { id: fileId, folder, files: [{ fileId, etag }], bytes: MB }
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

	// spec: DELETE-005.11, DELETE-005.23
	it('hands the chosen pictures, members and sidecars, to the background job and closes the dialog at once', async () => {
		const { flow, startDelete } = setup()
		await flow.start(LEVEL_START)
		flow.toReview()
		flow.toSummary()

		flow.move()

		expect(flow.step.value).toBe('closed')
		expect(startDelete).toHaveBeenCalledTimes(1)
		const [pictures, names] = startDelete.mock.calls[0]!
		expect(pictures).toEqual([queued('/Photos/Alps', 100), queued('/Photos/Alps', 101), queued('/Photos/Alps', 102), queued('/Photos/Beach', 200), queued('/Photos/Beach', 201)])
		expect(names.get(201)).toBe('IMG_201.JPG')
	})

	// spec: DELETE-005.8, DELETE-005.11
	it('leaves a rescued picture out and sends the sidecars with their picture', async () => {
		const withSidecar = folder(11, '/Photos/Alps', 2, 100)
		const sidecarPicture = { ...withSidecar.pictures[1]!, sidecars: [{ fileId: 900, name: 'IMG_101.xmp', size: 2, etag: 'x900' }] }
		const { flow, startDelete } = setup({ list: vi.fn(async () => ({ folders: [{ ...withSidecar, pictures: [withSidecar.pictures[0]!, sidecarPicture] }, folder(15, '/Photos/Zoo', 1, 600)], truncated: false })) })
		await flow.start({ ...LEVEL_START, roots: ['/Photos'] })
		await flow.toggleRescue(withSidecar.pictures[0]!)
		flow.toReview()
		flow.toSummary()

		flow.move()

		expect(startDelete.mock.calls[0]![0]).toEqual([
			{ id: 101, folder: '/Photos/Alps', files: [{ fileId: 101, etag: 'e101' }, { fileId: 900, etag: 'x900' }], bytes: MB + 2 },
			queued('/Photos/Zoo', 600),
		])
	})

	// spec: DELETE-005.29
	it('lists the failed pictures afresh for Try again, with new ETags, leaving out one no longer rejected', async () => {
		const list = vi.fn(async (root: string) => ({ folders: LIBRARY[root] ?? [], truncated: false }))
		const { flow } = setup({ list })
		await flow.start(LEVEL_START)
		list.mockImplementation(async (root: string) => ({ folders: root === '/Photos' ? [folder(11, '/Photos/Alps', 2, 100, { pictures: [{ members: [{ fileId: 101, name: 'IMG_101.JPG', size: MB, etag: 'fresh' }], sidecars: [] }] })] : [], truncated: false }))

		const relisted = await flow.relist([queued('/Photos/Alps', 101), queued('/Photos/Alps', 102)])

		expect(list).toHaveBeenCalledTimes(4)
		expect(list).toHaveBeenLastCalledWith('/Archive', '', true)
		expect(relisted).toEqual([queued('/Photos/Alps', 101, 'fresh')])
	})

	// spec: DELETE-005.29
	it('lists nothing again before the dialog was opened', async () => {
		const { flow, api } = setup()

		expect(await flow.relist([queued('/Photos/Alps', 101)])).toEqual([])
		expect(api.list).not.toHaveBeenCalled()
	})
})
