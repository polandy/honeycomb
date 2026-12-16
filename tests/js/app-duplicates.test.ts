// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CleanupApi } from '../../src/duplicates/cleanup-job.ts'

import { describe, expect, it, vi } from 'vitest'
import { useAppDuplicates } from '../../src/app/app-duplicates.ts'
import { useJobs } from '../../src/shared/jobs.ts'
import { file } from './duplicates-fixtures.ts'

const idle = { state: 'idle' as const, done: 0, total: 0, phases: [] }

function setup(cleanup?: CleanupApi) {
	const api = {
		groups: vi.fn(async () => ({ groups: [], total: 0 })),
		run: vi.fn(async () => idle),
		start: vi.fn(async () => idle),
		stop: vi.fn(async () => idle),
		dismiss: vi.fn(async (_id: string) => {}),
		...(cleanup === undefined ? {} : { cleanup }),
	}
	const jobs = useJobs()
	const register = vi.spyOn(jobs, 'register')
	const page = { settings: () => ({ libraryRoots: ['/Photos'], writeFlagsToXmp: true }), originalsProtected: true }
	const imageUrl = (fileId: number, size: number, mtime: number) => `/img/${fileId}/${size}/${mtime}`
	return { register, duplicates: useAppDuplicates(api, () => () => {}, jobs, imageUrl, page) }
}

function cleanupApi(): CleanupApi {
	return {
		merge: { lookupSidecars: vi.fn(), lookupEmbeddedXmp: vi.fn(), saveSidecars: vi.fn(), saveFlags: vi.fn(), now: () => ({ epochMs: 0, offsetMinutes: 0 }) },
		trash: vi.fn(),
		restore: vi.fn(),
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
})
