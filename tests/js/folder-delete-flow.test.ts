// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderDeleteApi } from '../../src/folders/folder-delete-flow.ts'
import type { FolderContentsCount } from '../../src/folders/folder-delete.ts'
import type { ToastAction } from '../../src/shared/toast.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { useFolderDelete } from '../../src/folders/folder-delete-flow.ts'

const COUNTS: FolderContentsCount = { photos: 412, pairs: 206, sidecars: 206, others: 3, subfolders: 4, bytes: 1024, picked: 18, shares: 0 }
const TRIP = { fileId: 7, path: '/Photos/2019/Trip', name: 'Trip' }

function setup(answers: Partial<FolderDeleteApi> = {}) {
	const api: FolderDeleteApi = {
		count: vi.fn(async () => COUNTS),
		trash: vi.fn(async () => ({ status: 200, body: { result: 'trashed' } })),
		restore: vi.fn(async () => ({ status: 200, body: { result: 'restored' } })),
		childId: vi.fn(async () => 9),
		...answers,
	}
	const toast = { show: vi.fn<(text: string, action?: ToastAction | null, offer?: ToastAction) => () => void>(() => () => {}), showError: vi.fn<(text: string, action?: ToastAction | null, details?: readonly string[]) => () => void>(() => () => {}) }
	const context = { toast, refresh: vi.fn(async () => {}), openTrashBin: vi.fn() }
	return { api, toast, context, flow: useFolderDelete(api, context) }
}

describe('Delete folder: the confirm', () => {
	// spec: DELETE-007.2
	it('counts what is in the folder', async () => {
		const { api, flow } = setup()

		await flow.ask(TRIP)

		expect(api.count).toHaveBeenCalledWith(7)
		expect(flow.asking.value).toMatchObject({ target: TRIP, counts: COUNTS, failed: false, ticked: false })
	})

	// spec: DELETE-007.2
	it('finds the id of a level without a row first', async () => {
		const { api, flow } = setup()

		await flow.ask({ fileId: null, path: '/Photos/2019', name: '2019' })

		expect(api.childId).toHaveBeenCalledWith('/Photos/2019')
		expect(api.count).toHaveBeenCalledWith(9)
	})

	// spec: DELETE-007.2
	it('says the count failed and counts again by Try again', async () => {
		const count = vi.fn<FolderDeleteApi['count']>().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(COUNTS)
		const { flow } = setup({ count })

		await flow.ask(TRIP)
		expect(flow.asking.value).toMatchObject({ counts: null, failed: true })
		await flow.countAgain()
		expect(flow.asking.value).toMatchObject({ counts: COUNTS, failed: false })
	})

	// spec: DELETE-007.3
	it('sends nothing for a shared folder until the tick is set', async () => {
		const { api, flow } = setup({ count: vi.fn(async () => ({ ...COUNTS, shares: 2 })) })
		await flow.ask(TRIP)

		await flow.confirm()
		expect(api.trash).not.toHaveBeenCalled()
		flow.tick(true)
		await flow.confirm()
		expect(api.trash).toHaveBeenCalledWith(7)
	})
})

describe('Delete folder: the outcome', () => {
	// spec: DELETE-007.4
	it('closes, reads the list again, names the trashed folder and offers Restore and Open trash bin', async () => {
		const { context, flow, toast } = setup()
		await flow.ask(TRIP)

		await flow.confirm()

		expect(flow.asking.value).toBeNull()
		expect(flow.trashed.value).toBe('/Photos/2019/Trip')
		expect(context.refresh).toHaveBeenCalledOnce()
		const [text, restore, open] = toast.show.mock.calls[0]!
		expect([text, restore?.label, open?.label]).toEqual(['Moved Trip to trash', 'Restore', 'Open trash bin'])
		open!.run()
		expect(context.openTrashBin).toHaveBeenCalledOnce()
	})

	// spec: DELETE-007.5
	it('restores the folder and reads the list again', async () => {
		const { api, context, flow, toast } = setup()
		await flow.ask(TRIP)
		await flow.confirm()

		toast.show.mock.calls[0]![1]!.run()
		await flushPromises()

		expect(api.restore).toHaveBeenCalledWith(7)
		expect(toast.show.mock.calls[1]![0]).toBe('Restored Trip')
		expect(context.refresh).toHaveBeenCalledTimes(2)
	})

	// spec: DELETE-007.5
	it('says why a restore failed, with Open trash bin', async () => {
		const { flow, toast } = setup({ restore: vi.fn(async () => ({ status: 409, body: { error: 'conflict' } })) })
		await flow.ask(TRIP)
		await flow.confirm()

		await flow.restore(TRIP.name, 7)

		expect(toast.showError).toHaveBeenCalledWith('A folder Trip is in its place again; restore it in the trash bin', expect.objectContaining({ label: 'Open trash bin' }))
	})

	// spec: DELETE-007.7
	it('lists the files that stayed of a partial delete', async () => {
		const { flow, toast } = setup({ trash: vi.fn(async () => ({ status: 207, body: { result: 'partial', stayed: ['/Photos/2019/Trip/a.NEF', '/Photos/2019/Trip/b.NEF'] } })) })
		await flow.ask(TRIP)

		await flow.confirm()

		expect(toast.showError).toHaveBeenCalledWith('Moved part of Trip to trash; 2 files stayed', expect.objectContaining({ label: 'Open trash bin' }), ['/Photos/2019/Trip/a.NEF', '/Photos/2019/Trip/b.NEF'])
		expect(flow.trashed.value).toBeNull()
	})

	// spec: DELETE-007.6
	it('says why a refused folder stays, and reads the list again for a folder that is gone', async () => {
		const { context, flow, toast } = setup({ trash: vi.fn(async () => ({ status: 403, body: { error: 'notPermitted' } })) })
		await flow.ask(TRIP)
		await flow.confirm()
		expect(toast.showError).toHaveBeenCalledWith('You may not delete Trip')
		expect(flow.asking.value).toBeNull()
		expect(context.refresh).not.toHaveBeenCalled()

		const gone = setup({ trash: vi.fn(async () => ({ status: 404, body: { error: 'notFound' } })) })
		await gone.flow.ask(TRIP)
		await gone.flow.confirm()
		expect(gone.toast.showError).toHaveBeenCalledWith('Trip is no longer there')
		expect(gone.context.refresh).toHaveBeenCalledOnce()
	})

	// spec: DELETE-007.6
	it('says a request without an answer failed', async () => {
		const { flow, toast } = setup({ trash: vi.fn(async () => Promise.reject(new Error('offline'))) })
		await flow.ask(TRIP)

		await flow.confirm()

		expect(toast.showError).toHaveBeenCalledWith('Could not move Trip to trash')
	})

	// spec: DELETE-007.2
	it('cancels without a request', async () => {
		const { api, flow } = setup()
		await flow.ask(TRIP)

		flow.cancel()

		expect(flow.asking.value).toBeNull()
		expect(api.trash).not.toHaveBeenCalled()
	})
})
