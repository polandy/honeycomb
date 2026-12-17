// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { OrphanedSidecar, OrphanedSidecarResult, OrphanedTrashJob } from '../../src/logic/orphaned-sidecars.ts'

import { vi } from 'vitest'

/** The server job of the orphaned-sidecar move as the server keeps it, with its endpoints: each run request answers `perRun` sidecars by `answer`. */
export function fakeOrphanedJob(answer: (fileId: number) => OrphanedSidecarResult) {
	const server = { list: [] as OrphanedSidecar[], answers: new Map<number, OrphanedSidecarResult>(), stop: false, path: '', perRun: 25, gone: true }
	const view = (): OrphanedTrashJob | null => {
		if (server.gone) {
			return null
		}
		const trashed = server.list.filter(({ fileId }) => server.answers.get(fileId) === 'trashed')
		const left = server.list.filter(({ fileId }) => !server.answers.has(fileId))
		const state = server.stop ? 'stopped' : left.length === 0 ? 'done' : 'running'
		const counts = { path: server.path, state, total: server.list.length, answered: server.answers.size, trashed: trashed.length, freed: trashed.reduce((sum, { size }) => sum + size, 0) } as const
		if (state === 'running') {
			return counts
		}
		const skipped = server.list.flatMap((each) => {
			const result = server.answers.get(each.fileId)
			return result === undefined || result === 'trashed' ? [] : [{ ...each, result }]
		})
		return { ...counts, skipped, left }
	}
	return {
		server,
		startJob: vi.fn(async (path: string, sidecars: readonly OrphanedSidecar[]) => {
			Object.assign(server, { list: [...sidecars], answers: new Map(), stop: false, path, gone: false })
			return view()
		}),
		addJob: vi.fn(async (path: string, sidecars: readonly OrphanedSidecar[]) => {
			if (server.gone || server.path !== path) {
				throw Object.assign(new Error('Request failed with status code 404'), { isAxiosError: true, response: { status: 404, data: { error: 'job-not-found' } } })
			}
			server.list.push(...sidecars.filter(({ fileId }) => !server.list.some((each) => each.fileId === fileId)))
			return view()
		}),
		runJob: vi.fn(async () => {
			if (!server.stop) {
				server.list.filter(({ fileId }) => !server.answers.has(fileId)).slice(0, server.perRun).forEach(({ fileId }) => server.answers.set(fileId, answer(fileId)))
			}
			return view()
		}),
		jobStatus: vi.fn(async () => view()),
		stopJob: vi.fn(async () => {
			server.stop = true
			return view()
		}),
		dismissJob: vi.fn(async () => {
			server.gone = true
		}),
	}
}
