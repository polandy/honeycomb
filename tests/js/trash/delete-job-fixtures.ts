// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { QueuedPicture, RestoreRequest } from '../../../src/logic/delete-queue.ts'
import type { TrashResponseFile } from '../../../src/logic/trash-report.ts'
import type { DeleteJobHooks } from '../../../src/trash/delete-job.ts'

import { vi } from 'vitest'
import { useJobs } from '../../../src/shared/jobs.ts'
import { useDeleteJob } from '../../../src/trash/delete-job.ts'
import { fakeScheduler } from '../fake-scheduler.ts'
import { fakeRejectsRun } from './fake-rejects-run.ts'

const MB = 1024 * 1024

/** `count` single-JPEG pictures of `folder` with ids from `first`. */
export function pictures(folder: string, count: number, first: number): QueuedPicture[] {
	return Array.from({ length: count }, (_, index) => ({ id: first + index, folder, files: [{ fileId: first + index, etag: `e${first + index}` }], bytes: MB }))
}

/** An axios error the browser raised without an answer, as for a request that never reached the server. */
export function unansweredError() {
	return Object.assign(new Error('Network Error'), { isAxiosError: true, response: undefined })
}

/** An axios error of a request the server answered with `status`. */
export function answeredError(status: number) {
	return Object.assign(new Error(`Request failed with status code ${status}`), { isAxiosError: true, response: { status, data: {} } })
}

/** The name of each file id. */
export const NAMES = new Map(Array.from({ length: 600 }, (_, index) => [index, `IMG_${index}.JPG`]))

/** The file ids of a restore request's picture. */
export const filesOf = (picture: RestoreRequest) => ('files' in picture ? picture.files : picture)

/** The delete job over a fake server run, its hooks and its stall timer. */
export function setup(server = fakeRejectsRun(), overrides: Partial<DeleteJobHooks> = {}) {
	let clock = 0
	const timers = fakeScheduler()
	const hooks: DeleteJobHooks = {
		run: { ...server.api, step: vi.fn(async (after: number) => {
			clock += 1000
			return server.api.step(after)
		}) },
		restore: vi.fn(async (request: readonly RestoreRequest[]) => request.map((picture) => filesOf(picture).map((fileId) => ({ fileId, result: 'restored' })))),
		flush: vi.fn(async () => {}),
		wait: vi.fn(async () => {}),
		now: () => clock,
		permanentDelete: () => true,
		protectedError: (error) => error instanceof Error && error.message === 'protected',
		announce: vi.fn(),
		answered: vi.fn<(files: readonly TrashResponseFile[]) => void>(),
		restored: vi.fn<(fileIds: ReadonlySet<number>) => void>(),
		schedule: timers.schedule,
		ended: vi.fn(),
		...overrides,
	}
	const jobs = useJobs()
	const job = useDeleteJob(hooks)
	jobs.register(job.job)
	return { job, jobs, hooks, server, timers }
}
