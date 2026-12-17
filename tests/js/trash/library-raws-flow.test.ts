// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { RawFolder } from '../../../src/logic/library-raws.ts'
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'
import type { LibraryRawsApi } from '../../../src/trash/library-raws-flow.ts'
import type { RejectsStart, RescueFlag } from '../../../src/trash/library-rejects-flow.ts'

import { describe, expect, it, vi } from 'vitest'
import { useLibraryRaws } from '../../../src/trash/library-raws-flow.ts'
import { MB, rawFolder, rawPair } from '../logic/raw-folders.ts'

const LIBRARY: Record<string, RawFolder[]> = {
	'/Photos': [
		rawFolder(11, '/Photos/Alps', [rawPair(100), rawPair(110, { keepRaw: true }), rawPair(120)]),
		rawFolder(12, '/Photos/Beach', [rawPair(200)]),
		rawFolder(13, '/Photos/Lena', [rawPair(300)], { shared: true }),
		rawFolder(14, '/Photos/Locked', [rawPair(400)], { writable: false }),
	],
	'/Archive': [rawFolder(21, '/Archive/Old', [rawPair(500)])],
}

const LEVEL: RejectsStart = { scope: 'level', folder: null, level: { path: '/Photos', name: 'Photos' }, roots: ['/Photos', '/Archive'] }
const ALPS: RejectsStart = { ...LEVEL, scope: 'folder', folder: { path: '/Photos/Alps', name: 'Alps' } }

type Check = (pictures: readonly Picture<ListingEntry>[]) => Promise<{ passed: Picture<ListingEntry>[], skipped: { picture: Picture<ListingEntry>, reason: 'jpegSidecar' }[] }>

function setup(api: Partial<LibraryRawsApi> = {}, check: Check = async (pictures) => ({ passed: [...pictures], skipped: [] })) {
	const full: LibraryRawsApi = {
		list: vi.fn(async (root: string) => ({ folders: LIBRARY[root] ?? [], truncated: root === '/Archive' })),
		saveFlags: vi.fn(async (items: readonly RescueFlag[]) => ({ saved: items.map((item) => item.fileId), skipped: [] })),
		keepRaws: vi.fn(async () => ({})),
		...api,
	}
	const options = { toastError: vi.fn(), startDelete: vi.fn(), refresh: vi.fn(), check: vi.fn(check) }
	return { flow: useLibraryRaws(full, options), api: full, ...options }
}

describe('useLibraryRaws', () => {
	// spec: DELETE-006.7
	it('lists every root once, counts the scopes and leaves out shared and read-only folders', async () => {
		const { flow, api } = setup()

		await flow.start(LEVEL)

		expect(api.list).toHaveBeenCalledTimes(2)
		expect(api.list).toHaveBeenCalledWith('/Photos', '', true)
		expect(flow.step.value).toBe('scope')
		expect(flow.truncated.value).toBe(true)
		expect(flow.scopePhotos('level')).toBe(3)
		expect(flow.scopePhotos('library')).toBe(4)
		expect(flow.hasPlace('folder')).toBe(false)
		expect(flow.hasPlace('library')).toBe(true)
		flow.setIncludeShared(true)
		expect(flow.scopePhotos('level')).toBe(4)
		flow.chooseScope('library')
		flow.toTable()
		expect(flow.table.value.map(({ folder, why }) => [folder.path, why])).toEqual([['/Photos/Alps', null], ['/Photos/Beach', null], ['/Photos/Lena', null], ['/Photos/Locked', 'readOnly'], ['/Archive/Old', null]])
	})

	// spec: DELETE-006.7, DELETE-006.9
	it('drops an unchecked folder and asks for the typed word for the whole library', async () => {
		const { flow, startDelete } = setup()
		await flow.start(LEVEL)
		flow.chooseScope('library')
		flow.toTable()
		flow.toggleFolder(12)
		flow.toggleFolder(21)
		flow.toggleFolder(21)
		flow.toSummary()

		expect(flow.summary.value.photos).toBe(3)
		expect(flow.typedNeeded.value).toBe(true)
		expect(flow.canRemove.value).toBe(false)
		flow.setTyped('Remove')
		expect(flow.canRemove.value).toBe(true)
		await flow.remove()

		expect(startDelete.mock.calls[0]?.[0].map((picture: { id: number }) => picture.id)).toEqual([100, 120, 500])
		expect(startDelete.mock.calls[0]?.[0][0]).toEqual({ id: 100, folder: '/Photos/Alps', files: [{ fileId: 100, etag: 'r100' }], bytes: 20 * MB, keep: [101] })
		expect(startDelete.mock.calls[0]?.[1].get(100)).toBe('IMG_100.CR3')
		expect(flow.step.value).toBe('closed')
		flow.back()
		expect(flow.step.value).toBe('table')
		flow.back()
		expect(flow.step.value).toBe('scope')
	})

	// spec: DELETE-006.8
	it('opens a row at the review of its folder, toggles Keep RAW on both members and removes the rest', async () => {
		const { flow, api, startDelete, check } = setup()
		await flow.start(ALPS)

		expect(flow.step.value).toBe('review')
		expect(flow.single.value).toBe(true)
		expect(flow.reviewed.value?.path).toBe('/Photos/Alps')
		expect(flow.typedNeeded.value).toBe(false)
		await flow.toggleKeepRaw(rawPair(120))
		expect(api.saveFlags).toHaveBeenCalledWith([{ fileId: 120, flag: 'picked', keepRaw: true }, { fileId: 121, flag: 'picked', keepRaw: true }])
		await flow.toggleKeepRaw(LIBRARY['/Photos']![0]!.pictures[1]!)
		expect(flow.summary.value.photos).toBe(2)
		await flow.remove()

		expect(check).not.toHaveBeenCalled()
		expect(startDelete.mock.calls[0]?.[0].map((picture: { id: number }) => picture.id)).toEqual([100, 110])
	})

	// spec: DELETE-006.8
	it('keeps the toggle as it was and says so when the save fails or a member is skipped', async () => {
		const { flow, toastError } = setup({ saveFlags: vi.fn(async () => ({ skipped: [1] })) })
		await flow.start(ALPS)

		await flow.toggleKeepRaw(rawPair(100))

		expect(flow.summary.value.photos).toBe(2)
		expect(toastError).toHaveBeenCalledWith('Could not save Keep RAW; the RAW is still to decide.')
		expect(flow.busy.value).toBe(false)
	})

	// spec: DELETE-006.11
	it('seeds the JPEG sidecars first and leaves a pair whose seed failed with its RAW', async () => {
		const seeded = rawFolder(31, '/Photos/Seed', [rawPair(600, {}, true), rawPair(610, {}, true), rawPair(620)])
		const { flow, startDelete, toastError, check } = setup({ list: vi.fn(async () => ({ folders: [seeded], truncated: false })) }, async (pictures) => ({ passed: [pictures[0]!], skipped: [{ picture: pictures[1]!, reason: 'jpegSidecar' }] }))
		await flow.start({ ...ALPS, folder: { path: '/Photos/Seed', name: 'Seed' }, roots: ['/Photos'] })

		await flow.remove()

		expect(check.mock.calls[0]?.[0].map((picture) => picture.raw?.fileId)).toEqual([600, 610])
		expect(startDelete.mock.calls[0]?.[0].map((picture: { id: number, folder: string }) => [picture.id, picture.folder])).toEqual([[620, '/Photos/Seed'], [600, '/Photos/Seed']])
		expect(toastError).toHaveBeenCalledWith('1 photo kept its RAW: it changed or its JPEG sidecar could not be written.')
	})

	// spec: DELETE-006.10
	it('keeps every RAW of the folder, closes and reloads the list; a failure says so and stays', async () => {
		const { flow, api, refresh } = setup()
		await flow.start(ALPS)

		await flow.keepAll()

		expect(api.keepRaws).toHaveBeenCalledWith(11)
		expect(flow.step.value).toBe('closed')
		expect(refresh).toHaveBeenCalledTimes(1)
		const failing = setup({ keepRaws: vi.fn(async () => Promise.reject(new Error('down'))) })
		await failing.flow.start(ALPS)
		await failing.flow.keepAll()
		expect(failing.flow.step.value).toBe('review')
		expect(failing.toastError).toHaveBeenCalledWith('Could not keep the RAWs; the folder stays under RAWs to decide.')
	})

	// spec: DELETE-006.4
	it('fails the listing visibly, also for a row whose folder the listing lacks, and tries again', async () => {
		const list = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue({ folders: [], truncated: false })
		const { flow } = setup({ list })

		await flow.start(LEVEL)
		expect(flow.step.value).toBe('failed')
		await flow.retry()
		expect(flow.step.value).toBe('scope')
		await flow.start(ALPS)
		expect(flow.step.value).toBe('failed')
		await flow.keepAll()
		await flow.remove()
		expect(list).toHaveBeenCalledTimes(6)
	})

	// spec: DELETE-006.8
	it('reviews a folder from the table and sends nothing while nothing goes', async () => {
		const { flow, startDelete } = setup()
		await flow.start(LEVEL)
		flow.toTable()
		flow.review(12)
		expect(flow.step.value).toBe('review')
		expect(flow.reviewed.value?.path).toBe('/Photos/Beach')
		flow.close()
		const empty = setup({ list: vi.fn(async () => ({ folders: [], truncated: false })) })
		await empty.flow.start(LEVEL)
		await empty.flow.remove()
		expect(empty.startDelete).not.toHaveBeenCalled()
		expect(startDelete).not.toHaveBeenCalled()
		await flow.retry()
	})
})
