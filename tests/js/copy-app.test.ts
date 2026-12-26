import type { FolderSet } from '../../src/logic/folder-set.ts'

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { useAppCopy } from '../../src/copy/copy-app.ts'
import { DEFAULT_SETTINGS } from '../../src/logic/settings.ts'
import { useJobs } from '../../src/shared/jobs.ts'
import { copyJobOf, counts, PAIR, PROBE, SINGLE } from './copy-fixtures.ts'
import { listingEntry } from './logic/listing-entries.ts'

const CREATED = listingEntry(14, '/In/B.JPG.xmp')

/** The app's copy over fakes, its storage a plain map. */
function appCopy(list = async () => [] as ReturnType<typeof copyJobOf>[], set: FolderSet | null = null) {
	const store = new Map<string, string>()
	const storage = () => ({
		getItem: (key: string) => store.get(key) ?? null,
		setItem: (key: string, value: string) => {
			store.set(key, value)
		},
		removeItem: (key: string) => {
			store.delete(key)
		},
	})
	const deps = {
		api: { probe: vi.fn(), start: vi.fn(), list: vi.fn(list), get: vi.fn(async () => copyJobOf({ state: 'done', target: '/Sorted/Day', counts: counts({ copied: 2 }) })), stop: vi.fn(), undo: vi.fn() },
		view: () => [PAIR, SINGLE],
		settings: () => DEFAULT_SETTINGS,
		updateSettings: vi.fn(),
		wait: vi.fn(async () => {}),
		storage,
		user: 'andy',
		toast: vi.fn(),
		error: vi.fn(),
		openFolder: vi.fn(),
		folderSet: () => set,
		reload: vi.fn(),
		flush: vi.fn(async () => {}),
		current: (picture: typeof PAIR) => (picture === SINGLE ? { ...SINGLE, sidecars: [CREATED] } : picture),
	}
	const jobs = useJobs()
	return { ...useAppCopy(deps as never, jobs), deps, jobs, store }
}

describe('useAppCopy', () => {
	// spec: MOVE-006.33
	it('registers the copy job and takes up the running job the page finds', async () => {
		const { job, jobs, deps } = appCopy(async () => [copyJobOf({ counts: counts({ pending: 1, copied: 1 }) })])
		await flushPromises()

		expect(jobs.rows.value.map((row) => row.kind)).toEqual(['copy'])
		expect(deps.api.get).toHaveBeenCalledWith(5)
		await vi.waitFor(() => expect(job.phase.value).toBe('done'))
		expect(deps.reload).not.toHaveBeenCalled()
	})
	// spec: MOVE-006.33
	it('keeps the id of a closed job per user, so a reopened page does not show it again', async () => {
		const ended = copyJobOf({ state: 'done', counts: counts({ copied: 2 }) })
		const first = appCopy(async () => [ended])
		await vi.waitFor(() => expect(first.job.phase.value).toBe('done'))
		first.job.close()

		expect(first.store.get('honeycomb.copy.seen.andy')).toBe('5')
	})
	// spec: MOVE-006.34
	it('names a failed photo whose file is gone by the open listing, and retries through the flow', async () => {
		const { job, flow } = appCopy()
		job.job.value = copyJobOf({ state: 'done', counts: counts({ failed: 1 }), photos: [{ pictureId: 4, result: 'failed', files: [{ fileId: 4, name: '', result: 'failed', reason: 'notFound' }] }] })

		expect(job.failed.value).toEqual([{ id: 4, name: 'B.JPG', reason: 'File is gone or no longer a photo; reload the folder' }])
		expect(job.actions.value).toContain('retry')
		expect(flow.retryable(job.job.value)).toBe(true)
	})
	// spec: MOVE-006.37
	it('copies a photo with the sidecar honeycomb created since the folder was listed', async () => {
		const { flow, deps } = appCopy()
		deps.api.probe.mockResolvedValue(PROBE)
		deps.api.start.mockResolvedValue(copyJobOf({ state: 'done' }))
		flow.open([SINGLE])
		flow.choose('/Sorted')
		await flushPromises()

		await flow.confirm()

		expect(deps.flush).toHaveBeenCalledOnce()
		expect(deps.api.start.mock.calls[0]![0].pictures).toEqual([{ files: [{ fileId: 4, etag: 'etag-4', kind: 'rendered' }, { fileId: 14, etag: 'etag-14', kind: 'sidecar' }] }])
	})
	// spec: MOVE-006.36
	it.each([
		['the target is an open folder', { paths: ['/Sorted/Day'], subfolders: false }, 1],
		['the target is below an included folder', { paths: ['/Sorted'], subfolders: true }, 1],
		['the target is below a folder without its subfolders', { paths: ['/Sorted'], subfolders: false }, 0],
		['another folder is open', { paths: ['/Other'], subfolders: true }, 0],
		['no folder is open', null, 0],
	])('lists the folders again only when %s', async (_name, set, calls) => {
		const { deps } = appCopy(async () => [copyJobOf({ target: '/Sorted/Day', counts: counts({ pending: 1, copied: 1 }) })], set)
		await flushPromises()
		await vi.waitFor(() => expect(deps.api.get).toHaveBeenCalled())
		await flushPromises()

		expect(deps.reload).toHaveBeenCalledTimes(calls)
	})
})
