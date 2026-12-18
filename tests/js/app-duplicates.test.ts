// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CleanupApi } from '../../src/duplicates/cleanup-job.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { useAppDuplicates } from '../../src/app/app-duplicates.ts'
import { useJobs } from '../../src/shared/jobs.ts'
import { file } from './duplicates-fixtures.ts'

const pairs = vi.fn(async () => ({ pairs: [], total: 0 }))
const idle = { state: 'idle' as const, done: 0, total: 0, phases: [] }

function setup(cleanup?: CleanupApi, withPairs = false) {
	const api = {
		groups: vi.fn(async () => ({ groups: [], total: 0 })),
		run: vi.fn(async () => idle),
		start: vi.fn(async () => ({ ...idle, state: 'running' as const })),
		stop: vi.fn(async () => idle),
		dismiss: vi.fn(async (_id: string) => {}),
		...(cleanup === undefined ? {} : { cleanup }),
		...(withPairs ? { folderPairs: { pairs } } : {}),
	}
	const jobs = useJobs()
	const register = vi.spyOn(jobs, 'register')
	const page = { settings: () => ({ libraryRoots: ['/Photos'], writeFlagsToXmp: true }), originalsProtected: true }
	const imageUrl = (fileId: number, size: number, mtime: number) => `/img/${fileId}/${size}/${mtime}`
	return { register, api, duplicates: useAppDuplicates(api, () => () => {}, jobs, imageUrl, page) }
}

function cleanupApi(): CleanupApi {
	return {
		merge: { lookupSidecars: vi.fn(), lookupEmbeddedXmp: vi.fn(), saveSidecars: vi.fn(), saveFlags: vi.fn(), now: () => ({ epochMs: 0, offsetMinutes: 0 }) },
		trash: vi.fn(),
		restore: vi.fn(),
		emptyFolders: vi.fn(),
		trashFolder: vi.fn(),
	}
}

describe('useAppDuplicates', () => {
	// spec: DUPLICATES-006.5
	it('registers the cleanup job next to the run when the server offers the cleanup', () => {
		const { register, duplicates } = setup(cleanupApi())

		expect(register.mock.calls.map(([job]) => job.kind)).toEqual(['duplicates', 'duplicates-cleanup'])
		expect(duplicates.view.value.cleanup).toBe(duplicates.cleanup)
		expect(duplicates.view.value).toMatchObject({ originalsProtected: true, writeFlagsToXmp: true, roots: ['/Photos'] })
	})

	it('offers no cleanup and registers only the run without the cleanup calls', () => {
		const { register, duplicates } = setup()

		expect(register.mock.calls.map(([job]) => job.kind)).toEqual(['duplicates'])
		expect(duplicates.cleanup).toBeNull()
		expect(duplicates.view.value.cleanup).toBeNull()
	})

	it('builds the thumbnail and preview URLs at their own sizes', () => {
		const { duplicates } = setup()
		const picture = file('a.jpg')

		expect(duplicates.view.value.imageUrl(picture)).toMatch(/^\/img\/1\/256\//)
		expect(duplicates.view.value.previewUrl(picture)).toMatch(/^\/img\/1\/1024\//)
	})

	// spec: DUPLICATES-004.14
	it('lists the folder pairs when the view opens, and again when a scan starts', async () => {
		pairs.mockClear()
		const { duplicates } = setup(undefined, true)

		expect(duplicates.view.value.folderPairs).not.toBeNull()
		duplicates.open()
		await flushPromises()
		expect(pairs).toHaveBeenCalledTimes(1)
		await duplicates.run.start()
		await flushPromises()
		expect(pairs).toHaveBeenCalledTimes(2)
	})

	it('offers no folder pairs and lists none without the call', async () => {
		pairs.mockClear()
		const { duplicates } = setup()

		duplicates.open()
		await flushPromises()
		await duplicates.run.start()
		await flushPromises()

		expect(duplicates.view.value.folderPairs).toBeNull()
		expect(pairs).not.toHaveBeenCalled()
	})
})
