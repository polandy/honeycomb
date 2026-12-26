// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CopyJob } from '../../src/api/index.ts'
import type { CopyJobHooks } from '../../src/copy/copy-job.ts'

import { describe, expect, it, vi } from 'vitest'
import { copyPhase, failedPhotos, useCopyJob } from '../../src/copy/copy-job.ts'

function job(fields: Partial<CopyJob> = {}): CopyJob {
	return {
		id: 3,
		state: 'running',
		reason: null,
		target: '/Sorted',
		what: 'whole',
		conflict: 'suffix',
		writeDecisions: false,
		total: 4,
		counts: { pending: 4, copied: 0, skipped: 0, failed: 0, undone: 0 },
		halfCopy: false,
		photos: [],
		createdAt: 1,
		updatedAt: 1,
		...fields,
	}
}
const counts = (fields: Partial<CopyJob['counts']>) => ({ pending: 0, copied: 0, skipped: 0, failed: 0, undone: 0, ...fields })

/** Hooks whose `get` answers the jobs in turn. */
function hooksOf(answers: CopyJob[], extra: Partial<CopyJobHooks> = {}) {
	const queue = [...answers]
	let seen = 0
	const hooks = {
		list: vi.fn<CopyJobHooks['list']>(async () => []),
		get: vi.fn<CopyJobHooks['get']>(async () => queue.shift()!),
		stop: vi.fn<CopyJobHooks['stop']>(async () => job({ state: 'stopping' })),
		undo: vi.fn(async () => job({ state: 'undoing', counts: counts({ copied: 2 }) })),
		wait: vi.fn(async () => {}),
		seen: { get: () => seen, set: (id: number) => { seen = id } },
		toast: vi.fn<CopyJobHooks['toast']>(),
		error: vi.fn<CopyJobHooks['error']>(),
		openFolder: vi.fn<CopyJobHooks['openFolder']>(),
		retry: vi.fn<CopyJobHooks['retry']>(async () => {}),
		retryable: () => true,
	}
	return { ...hooks, ...extra } as typeof hooks
}

describe('copyPhase', () => {
	// spec: MOVE-006.34
	it('tells done, partial and failed by the counts of a done job', () => {
		expect(copyPhase(job({ state: 'done', counts: counts({ copied: 4 }) }))).toBe('done')
		expect(copyPhase(job({ state: 'done', counts: counts({ copied: 3, failed: 1 }) }))).toBe('partial')
		expect(copyPhase(job({ state: 'done', counts: counts({ failed: 4 }) }))).toBe('failed')
		expect(copyPhase(job({ state: 'done', counts: counts({ skipped: 4 }) }))).toBe('done')
		expect(copyPhase(job({ state: 'stopped' }))).toBe('stopped')
		expect(copyPhase(job({ state: 'undone' }))).toBe('undone')
	})
})

describe('failedPhotos', () => {
	// spec: MOVE-006.34
	it('names each failed photo by its failed file with the reason, and a photo with no failed file by its first', () => {
		const photos = [
			{ pictureId: 7, result: 'failed', files: [{ fileId: 7, name: 'A.RAF', result: 'skipped', reason: 'skipped' }, { fileId: 8, name: 'A.JPG', result: 'failed', reason: 'changed' }] },
			{ pictureId: 9, result: 'copied', files: [{ fileId: 9, name: 'B.RAF', result: 'copied' }] },
			{ pictureId: 11, result: 'failed', files: [{ fileId: 11, name: 'C.RAF', result: 'skipped' }] },
			{ pictureId: 13, result: 'failed', files: [] },
			{ pictureId: 15, result: 'failed', files: [{ fileId: 15, name: '', result: 'failed', reason: 'notFound' }] },
			{ pictureId: 17, result: 'failed', files: [{ fileId: 17, name: '', result: 'failed', reason: 'notFound' }, { fileId: 18, name: 'D.JPG', result: 'skipped' }] },
		]

		expect(failedPhotos(job({ photos }))).toEqual([
			{ id: 7, name: 'A.JPG', reason: 'File changed since the folder was listed' },
			{ id: 11, name: 'C.RAF', reason: 'Could not copy the file' },
			{ id: 13, name: '13', reason: 'Could not copy the file' },
			{ id: 15, name: '15', reason: 'File is gone or no longer a photo; reload the folder' },
			{ id: 17, name: 'D.JPG', reason: 'File is gone or no longer a photo; reload the folder' },
		])
		expect(failedPhotos(job({ photos }), (id) => (id === 15 ? 'IMG_0015.jpg' : null)).find((photo) => photo.id === 15)?.name).toBe('IMG_0015.jpg')
	})
})

describe('useCopyJob', () => {
	// spec: MOVE-006.32
	it('asks the server until the job ends, then toasts with Undo and Open folder', async () => {
		const hooks = hooksOf([job({ counts: counts({ pending: 2, copied: 2 }) }), job({ state: 'done', counts: counts({ copied: 4 }) })])
		const state = useCopyJob(hooks)

		const ended = await state.follow(job())

		expect(ended.state).toBe('done')
		expect(hooks.get).toHaveBeenCalledTimes(2)
		expect(hooks.wait).toHaveBeenCalledWith(2)
		expect(hooks.toast).toHaveBeenCalledWith('4 photos copied to Sorted', expect.objectContaining({ label: 'Undo' }), expect.objectContaining({ label: 'Open folder' }))
		expect(state.phase.value).toBe('done')
		expect(state.actions.value).toEqual(['open', 'undo', 'close'])
		expect(hooks.seen.get()).toBe(0)
	})
	// spec: MOVE-006.31
	it('says one photo copied in the singular, and sets a quiet job seen with no strip', async () => {
		const hooks = hooksOf([job({ state: 'done', total: 1, counts: counts({ copied: 1 }) })])
		const state = useCopyJob(hooks)

		await state.follow(job({ total: 1 }), { quiet: true })

		expect(hooks.toast).toHaveBeenCalledWith('1 photo copied to Sorted', expect.anything(), expect.anything())
		expect(state.hidden.value).toBe(true)
		expect(hooks.seen.get()).toBe(3)
	})
	// spec: MOVE-006.34
	it('keeps asking after a failed question and says a partial end with Try again', async () => {
		const hooks = hooksOf([job({ state: 'done', counts: counts({ copied: 3, failed: 1 }), photos: [{ pictureId: 7, result: 'failed', files: [{ fileId: 7, name: 'A.RAF', result: 'failed', reason: 'locked' }] }] })])
		hooks.get.mockRejectedValueOnce(new Error('offline'))
		const state = useCopyJob(hooks)

		await state.follow(job())

		expect(hooks.get).toHaveBeenCalledTimes(2)
		expect(hooks.toast.mock.calls[0]![0]).toBe('3 of 4 photos copied to Sorted')
		expect(state.phase.value).toBe('partial')
		expect(state.actions.value).toEqual(['open', 'undo', 'retry', 'close'])
		await state.retry()
		expect(hooks.retry).toHaveBeenCalledWith(state.job.value)
	})
	// spec: MOVE-006.34
	it('offers no Try again where the failed photos are not in the listing', async () => {
		const state = useCopyJob(hooksOf([], { retryable: () => false }))

		await state.follow(job({ state: 'done', counts: counts({ copied: 1, failed: 1 }) }))

		expect(state.actions.value).toEqual(['open', 'undo', 'close'])
	})
	// spec: MOVE-006.34
	it('says an end with nothing copied as an error with the reason', async () => {
		const hooks = hooksOf([])
		const state = useCopyJob(hooks)

		await state.follow(job({ state: 'failed', reason: 'targetGone' }))

		expect(hooks.error).toHaveBeenCalledWith('0 of 4 photos copied to Sorted. The target folder is gone or no longer allows creating files', null)
		expect(state.actions.value).toEqual(['close'])
	})
	// spec: MOVE-006.40
	it('offers Undo for a half copy left behind with no photo copied, and says it taken back', async () => {
		const hooks = hooksOf([job({ state: 'undone', counts: counts({ pending: 4 }) })])
		hooks.undo.mockResolvedValue(job({ state: 'undoing', counts: counts({ pending: 4 }) }))
		const state = useCopyJob(hooks)

		await state.follow(job({ state: 'stopped', counts: counts({ pending: 4 }), halfCopy: true }))

		expect(state.actions.value).toEqual(['open', 'undo', 'close'])
		expect(state.lines.value[1]).toBe('0 copied · 1 half copied')
		expect(hooks.toast).not.toHaveBeenCalled()
		expect(hooks.error).toHaveBeenCalledWith('0 of 4 photos copied to Sorted. One photo is half copied; Undo removes its files', expect.objectContaining({ label: 'Undo' }))

		hooks.error.mock.lastCall![1]!.run()
		await vi.waitFor(() => expect(hooks.toast).toHaveBeenCalledWith('Copy to Sorted taken back'))
		expect(hooks.undo).toHaveBeenCalledWith(3)
		expect(state.actions.value).toEqual(['close'])
	})
	// spec: MOVE-006.40
	it('names the half copy beside the copied photos and the reason of the end', async () => {
		const hooks = hooksOf([])
		const state = useCopyJob(hooks)

		await state.follow(job({ state: 'stopped', counts: counts({ pending: 2, copied: 2 }), halfCopy: true }))
		expect(hooks.toast).toHaveBeenCalledWith('2 of 4 photos copied to Sorted. One photo is half copied; Undo removes its files', expect.objectContaining({ label: 'Undo' }), expect.objectContaining({ label: 'Open folder' }))

		await state.follow(job({ state: 'failed', reason: 'targetGone', halfCopy: true }))
		expect(hooks.error).toHaveBeenCalledWith('0 of 4 photos copied to Sorted. The target folder is gone or no longer allows creating files. One photo is half copied; Undo removes its files', expect.objectContaining({ label: 'Undo' }))
	})
	// spec: MOVE-006.35
	it('undoes through the toast, follows the undo and says the photos taken back', async () => {
		const hooks = hooksOf([job({ state: 'undone', counts: counts({ undone: 2 }) })])
		const state = useCopyJob(hooks)
		await state.follow(job({ state: 'done', counts: counts({ copied: 2 }) }))

		await state.undo()

		expect(hooks.undo).toHaveBeenCalledWith(3)
		expect(hooks.toast).toHaveBeenLastCalledWith('2 photos taken back to the trash bin')
		expect(state.phase.value).toBe('undone')
		expect(state.actions.value).toEqual(['close'])
	})
	// spec: MOVE-006.35
	it('says a failed undo and ignores an undo of a running job', async () => {
		const hooks = hooksOf([], { undo: vi.fn(() => Promise.reject(new Error('409'))) })
		const state = useCopyJob(hooks)
		await state.undo()
		await state.follow(job({ state: 'done', counts: counts({ copied: 2 }) }))

		await state.undo()

		expect(hooks.error).toHaveBeenCalledWith('Could not take the copy back')
	})
	// spec: MOVE-006.16
	it('stops a running job once and says a failed stop', async () => {
		const hooks = hooksOf([])
		const state = useCopyJob(hooks)
		state.job.value = job()
		expect(state.actions.value).toEqual(['stop', 'hide'])

		await state.stop()
		expect(state.phase.value).toBe('stopping')
		expect(state.actions.value).toEqual(['hide'])
		await state.stop()
		expect(hooks.stop).toHaveBeenCalledTimes(1)

		state.job.value = job()
		hooks.stop.mockRejectedValueOnce(new Error('down'))
		await state.stop()
		expect(hooks.error).toHaveBeenCalledWith('Could not stop the copy')
	})
	// spec: MOVE-006.33
	it('adopts the running job of a reopened page and follows it to the end', async () => {
		const hooks = hooksOf([job({ state: 'done', counts: counts({ copied: 4 }) })])
		hooks.list.mockResolvedValue([job({ counts: counts({ pending: 2, copied: 2 }) })])
		const state = useCopyJob(hooks)

		await state.adopt()

		expect(state.job.value?.id).toBe(3)
		expect(state.progress.value).toEqual({ done: 2, total: 4 })
		await vi.waitFor(() => expect(state.phase.value).toBe('done'))
		expect(hooks.toast).toHaveBeenCalled()
	})
	// spec: MOVE-006.33
	it('shows an ended job not closed yet without a toast, and not one that was closed', async () => {
		const ended = job({ state: 'done', counts: counts({ copied: 4 }) })
		const hooks = hooksOf([])
		hooks.list.mockResolvedValue([ended])
		const state = useCopyJob(hooks)
		await state.adopt()
		await vi.waitFor(() => expect(state.phase.value).toBe('done'))
		expect(hooks.toast).not.toHaveBeenCalled()

		state.close()
		expect(state.job.value).toBeNull()
		await state.adopt()
		expect(state.job.value).toBeNull()
	})
	// spec: MOVE-006.33
	it('adopts nothing without a job', async () => {
		const state = useCopyJob(hooksOf([]))

		await state.adopt()

		expect(state.job.value).toBeNull()
		expect(state.actions.value).toEqual([])
		expect(state.lines.value).toEqual(['', ''])
		expect(state.progress.value).toEqual({ done: 0, total: 0 })
	})
	// spec: MOVE-006.32
	it('shows, hides and collapses the panel, and opens the target', async () => {
		const hooks = hooksOf([])
		const state = useCopyJob(hooks)
		state.openFolder()
		state.job.value = job({ state: 'undoing', counts: counts({ copied: 2, undone: 1 }) })

		state.asJob.open!()
		expect(state.expanded.value).toBe(true)
		state.collapse()
		state.hide()
		expect(state.hidden.value).toBe(true)
		state.open()
		state.openFolder()

		expect(hooks.openFolder).toHaveBeenCalledWith('/Sorted')
		expect(state.progress.value).toEqual({ done: 1, total: 3 })
		expect(state.asJob.row()).toMatchObject({ status: 'running', done: 1, total: 3 })
		state.asJob.stop()
		state.asJob.dismiss()
	})
})
