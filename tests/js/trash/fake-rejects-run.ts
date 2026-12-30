// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RejectsRunApi } from '../../../src/api/rejects-run.ts'
import type { QueuedPicture, ServerRun } from '../../../src/logic/delete-queue.ts'

import { vi } from 'vitest'

const GONE = new Set(['trashed', 'deleted', 'notFound'])

/** The server's delete-rejected run in memory: `step` answers `perStep` pictures with `results[fileId]` (trashed by default, deleted once confirmed for good). */
export function fakeRejectsRun(perStep = 10, results: Record<number, string> = {}) {
	const state = {
		id: '',
		pictures: [] as QueuedPicture[],
		queued: [] as number[],
		answers: new Map<number, { fileId: number, result: string }[]>(),
		log: [] as number[],
		permanent: new Set<number>(),
		stop: false,
		end: null as ServerRun['state'] | null,
		reason: null as string | null,
		runs: 0,
	}
	const view = (after: number, full: boolean): ServerRun | null => {
		if (state.id === '') {
			return null
		}
		const answers = state.log.slice(after).map((id) => ({ id, files: state.answers.get(id)! }))
		const base: ServerRun = { id: state.id, state: state.end ?? (state.stop ? 'stopping' : 'running'), total: state.pictures.length, answered: state.log.length, reason: state.reason, answers }
		return full ? { ...base, pictures: state.pictures, queued: state.queued } : base
	}
	const answer = (id: number) => {
		const picture = state.pictures.find((each) => each.id === id)!
		const before = state.answers.get(id) ?? []
		const files = picture.files.map(({ fileId }) => {
			const earlier = before.find((file) => file.fileId === fileId)
			if (earlier !== undefined && GONE.has(earlier.result) && !state.permanent.has(fileId)) {
				return earlier
			}
			return { fileId, result: state.permanent.has(fileId) ? 'deleted' : (results[fileId] ?? 'trashed') }
		})
		state.permanent.forEach((fileId) => delete results[fileId])
		state.answers.set(id, files)
		state.log.push(id)
	}
	/** Goes on after a Stop as the server does: what Stop held back stays, only what is confirmed now goes. */
	const resume = () => {
		if (state.stop) {
			state.queued.splice(0).forEach((id) => {
				state.answers.set(id, state.pictures.find((each) => each.id === id)!.files.map(({ fileId }) => ({ fileId, result: 'skipped' })))
				state.log.push(id)
			})
		}
		Object.assign(state, { stop: false, end: null })
	}
	const api: RejectsRunApi = {
		start: vi.fn(async (pictures: readonly QueuedPicture[]) => {
			if (state.id === '' || state.end !== null) {
				Object.assign(state, { id: `run-${++state.runs}`, pictures: [...pictures], queued: pictures.map(({ id }) => id), answers: new Map(), log: [], stop: false, end: null, reason: null })
			} else {
				resume()
				const fresh = pictures.filter(({ id }) => !state.pictures.some((each) => each.id === id))
				state.pictures.push(...fresh)
				state.queued.push(...fresh.map(({ id }) => id))
			}
			return view(0, true)
		}),
		add: vi.fn(async (pictures: readonly QueuedPicture[], runId: string) => {
			if (runId !== state.id) {
				throw Object.assign(new Error('Request failed with status code 404'), { isAxiosError: true, response: { status: 404, data: { error: 'job-not-found' } } })
			}
			const fresh = pictures.filter(({ id }) => !state.pictures.some((each) => each.id === id))
			state.pictures.push(...fresh)
			state.queued.push(...fresh.map(({ id }) => id))
			state.end = state.end === 'done' ? null : state.end
			return view(0, false)
		}),
		status: vi.fn(async (after: number, full: boolean) => view(after, full)),
		step: vi.fn(async (after: number) => {
			if (state.end === null && state.stop) {
				state.end = 'stopped'
			}
			if (state.end === null) {
				state.queued.splice(0, perStep).forEach(answer)
				if (state.queued.length === 0) {
					state.end = 'done'
				}
			}
			return view(after, false)
		}),
		stop: vi.fn(async (after: number) => {
			state.stop = true
			return view(after, false)
		}),
		retry: vi.fn(async (after: number) => {
			const failed = [...state.answers].filter(([, files]) => files.some(({ result }) => !GONE.has(result) && result !== 'skipped')).map(([id]) => id)
			failed.forEach((id) => state.pictures.find((each) => each.id === id)!.files.forEach(({ fileId }) => delete results[fileId]))
			if (failed.length > 0) {
				resume()
				state.queued.push(...failed)
			}
			return view(after, false)
		}),
		permanent: vi.fn(async (fileIds: readonly number[], after: number) => {
			fileIds.forEach((fileId) => state.permanent.add(fileId))
			const ids = state.pictures.filter(({ files }) => files.some(({ fileId }) => fileIds.includes(fileId))).map(({ id }) => id)
			resume()
			state.queued.push(...ids)
			return view(after, false)
		}),
		dismiss: vi.fn(async () => {
			state.id = ''
		}),
	}
	return { api, state }
}
