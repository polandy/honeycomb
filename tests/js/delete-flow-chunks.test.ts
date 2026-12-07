// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { ListingEntry } from '../../src/logic/listing.ts'
import type { Picture } from '../../src/logic/pairing.ts'
import type { TrashResponseFile } from '../../src/logic/trash-report.ts'
// @vitest-environment happy-dom
import type { FreshCheck } from '../../src/trash/delete-flow.ts'

import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RequestTimeoutError } from '../../src/logic/timed-request.ts'
import { logger } from '../../src/shared/logger.ts'
import { allTrashed, flow, OTHER, PAIR, SINGLE } from './delete-fixtures.ts'

const ONE_PICTURE = { pictures: 1, files: 500 }

afterEach(() => vi.restoreAllMocks())

describe('useDeleteFlow: requests in chunks', () => {
	// spec: DELETE-002.13
	it('sends whole pictures a chunk per request and shows how many photos were sent', async () => {
		const pending: (() => void)[] = []
		const { deleting, pictures, sent, toasts } = flow((request) => new Promise<TrashResponseFile[][]>((resolve) => {
			pending.push(() => void allTrashed(request).then(resolve))
		}), ONE_PICTURE)

		deleting.summarise([PAIR!, SINGLE!])
		const done = deleting.confirm()
		expect(deleting.progress.value).toEqual({ done: 0, total: 2 })
		await flushPromises()
		expect(deleting.progress.value).toEqual({ done: 0, total: 2 })
		pending.shift()!()
		await flushPromises()
		expect(deleting.progress.value).toEqual({ done: 1, total: 2 })
		pending.shift()!()
		await done

		expect(sent).toEqual([[[{ fileId: 2, etag: 'etag-2' }, { fileId: 1, etag: 'etag-1' }]], [[{ fileId: 4, etag: 'etag-4' }]]])
		expect(pictures.value).toEqual([OTHER])
		expect(deleting.progress.value).toBeNull()
		expect(toasts).toEqual(['Moved 2 photos · 3 files · 4 kB freed to the Nextcloud trash bin'])
	})

	// spec: DELETE-002.13
	it('shows 0 of the pressed total while it writes the waiting sidecars and checks the photos, then counts the photos that passed', async () => {
		let checked = () => {}
		const check = async (chosen: readonly Picture<ListingEntry>[]) => new Promise<FreshCheck>((resolve) => {
			checked = () => resolve({ passed: chosen.slice(1), skipped: [{ picture: chosen[0]!, reason: 'changed' }] })
		})
		const pending: (() => void)[] = []
		const { deleting } = flow((request) => new Promise<TrashResponseFile[][]>((resolve) => {
			pending.push(() => void allTrashed(request).then(resolve))
		}), undefined, async () => {}, check)

		deleting.continueToSummary()
		const done = deleting.confirm()
		await flushPromises()
		expect([deleting.busy.value, deleting.run.value?.phase]).toEqual([true, 'preparing'])
		checked()
		await flushPromises()
		expect(deleting.progress.value).toEqual({ done: 0, total: 1 })
		pending.shift()!()
		await done
		expect([deleting.busy.value, deleting.progress.value]).toEqual([false, null])
	})

	// spec: DELETE-002.14
	it('keeps what the first chunk trashed, leaves the rest whole and reports it when a later request fails', async () => {
		const error = vi.spyOn(logger, 'error').mockImplementation(() => {})
		const answers = [allTrashed, () => Promise.reject(new Error('Gateway Timeout'))]
		const { deleting, pictures, sent, toasts } = flow((request) => answers.shift()!(request), ONE_PICTURE)

		deleting.summarise([PAIR!, SINGLE!, OTHER!])
		await deleting.confirm()

		expect(sent).toHaveLength(2)
		expect(pictures.value).toEqual([SINGLE, OTHER])
		const dialog = deleting.dialog.value
		expect(dialog?.kind === 'report' && dialog.report.failed.map(({ file, result }) => [file.entry.fileId, result])).toEqual([[4, 'failed'], [5, 'notSent']])
		expect(toasts).toEqual(['Moved 2 files to trash · 1 failed · 1 not sent'])
		expect(error).toHaveBeenCalledWith('Stopped the delete after a failed request', expect.objectContaining({ error: expect.any(Error) }))
		expect(deleting.progress.value).toBeNull()
	})

	// spec: DELETE-002.13, DELETE-002.40
	it('sends the first picture alone and the next requests at once, without waiting for the first answer', async () => {
		const pending: (() => void)[] = []
		const { deleting, sent } = flow((request) => new Promise<TrashResponseFile[][]>((resolve) => {
			pending.push(() => void allTrashed(request).then(resolve))
		}))

		deleting.summarise([PAIR!, SINGLE!, OTHER!])
		const done = deleting.confirm()
		await flushPromises()

		expect(sent.map((request) => request.length)).toEqual([1, 2])
		expect(deleting.progress.value).toEqual({ done: 0, total: 3 })
		pending[1]!()
		await flushPromises()
		expect(deleting.progress.value).toEqual({ done: 2, total: 3 })
		pending[0]!()
		await done
		expect(deleting.progress.value).toBeNull()
	})

	// spec: DELETE-002.41
	it('keeps what a parallel request trashed when an earlier one fails and lists the failed files', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => {})
		const answers = [() => Promise.reject(new Error('Bad Gateway')), allTrashed]
		const { deleting, pictures, toasts } = flow((request) => answers.shift()!(request), { pictures: 1, files: 500, inFlight: 2 })

		deleting.summarise([PAIR!, SINGLE!, OTHER!])
		await deleting.confirm()

		expect(pictures.value).toEqual([PAIR, OTHER])
		const dialog = deleting.dialog.value
		expect(dialog?.kind === 'report' && dialog.report.failed.map(({ file, result }) => [file.entry.fileId, result])).toEqual([[2, 'failed'], [1, 'failed'], [5, 'notSent']])
		expect(toasts).toEqual(['Moved 1 file to trash · 2 failed · 1 not sent'])
	})

	// spec: DELETE-002.33
	it('reports the files of a request that timed out as no answer, offers to reload the folder and reloads on it', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => {})
		const answers = [allTrashed, () => Promise.reject(new RequestTimeoutError(90_000))]
		const { deleting, sent, toasts, actions, reloads } = flow((request) => answers.shift()!(request), ONE_PICTURE)

		deleting.summarise([PAIR!, SINGLE!, OTHER!])
		await deleting.confirm()

		const dialog = deleting.dialog.value
		expect(sent).toHaveLength(2)
		expect(dialog?.kind === 'report' && dialog.report.failed.map(({ file, result }) => [file.entry.fileId, result])).toEqual([[4, 'noAnswer'], [5, 'notSent']])
		expect(toasts).toEqual(['Moved 2 files to trash · 1 failed · 1 not sent'])
		expect(actions).toEqual(['Reload folder'])

		deleting.reload()

		expect(reloads).toHaveLength(1)
		expect(deleting.dialog.value).toBeNull()
	})

	// spec: DELETE-002.33
	it('sends a retry of the not-sent files like any failed ones', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => {})
		const answers = [allTrashed, () => Promise.reject(new Error('Gateway Timeout')), allTrashed]
		const { deleting, sent } = flow((request) => answers.shift()!(request), ONE_PICTURE)
		deleting.summarise([PAIR!, SINGLE!, OTHER!])
		await deleting.confirm()

		await deleting.retry()

		expect(sent.slice(2).flat(2).map(({ fileId }) => fileId)).toEqual([4, 5])
	})
})
