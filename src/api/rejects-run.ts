// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { QueuedPicture, RunAnswer, ServerRun } from '../logic/delete-queue.ts'

import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { API, ApiResponseError, isRecord } from './core.ts'

const RUN = `${API}/library/rejects/run`
const RUN_STATES: readonly string[] = ['running', 'stopping', 'done', 'stopped', 'failed']

/** The server-side delete-rejected run of the user (DELETE-005.44–.48, ADR 0108); each call answers the run from the cursor `after`, or null. */
export interface RejectsRunApi {
	readonly start: (pictures: readonly QueuedPicture[]) => Promise<ServerRun | null>
	readonly status: (after: number, full: boolean) => Promise<ServerRun | null>
	readonly step: (after: number) => Promise<ServerRun | null>
	readonly stop: (after: number) => Promise<ServerRun | null>
	readonly retry: (after: number) => Promise<ServerRun | null>
	readonly permanent: (fileIds: readonly number[], after: number) => Promise<ServerRun | null>
	readonly dismiss: () => Promise<void>
}

/** The run's endpoints through Nextcloud's axios. */
export const rejectsRunApi: RejectsRunApi = {
	start: async (pictures) => runOf((await axios.post<unknown>(generateUrl(RUN), { pictures: pictures.map(({ id, folder, files, bytes }) => ({ id, folder, bytes, files: files.map(({ fileId, etag }) => ({ fileId, etag })) })) })).data),
	status: async (after, full) => runOf((await axios.get<unknown>(generateUrl(RUN), { params: { after, full: full ? 1 : 0 } })).data),
	step: async (after) => runOf((await axios.post<unknown>(generateUrl(`${RUN}/step`), { after })).data),
	stop: async (after) => runOf((await axios.post<unknown>(generateUrl(`${RUN}/stop`), { after })).data),
	retry: async (after) => runOf((await axios.post<unknown>(generateUrl(`${RUN}/retry`), { after })).data),
	permanent: async (fileIds, after) => runOf((await axios.post<unknown>(generateUrl(`${RUN}/permanent`), { fileIds, after })).data),
	dismiss: async () => {
		await axios.delete(generateUrl(RUN))
	},
}

/** The run of an answer `{"run": …}`; anything else is no answer of this server. */
function runOf(data: unknown): ServerRun | null {
	const run = isRecord(data) ? data.run : undefined
	if (run === null) {
		return null
	}
	if (!isServerRun(run)) {
		throw new ApiResponseError('The delete run came without its state, counts and answers; check the server\'s version.')
	}
	return run
}

/** Whether a value is a run with its state, counts, answers and, in full, its pictures. */
function isServerRun(run: unknown): run is ServerRun {
	return isRecord(run) && typeof run.id === 'string' && typeof run.state === 'string' && RUN_STATES.includes(run.state)
		&& typeof run.total === 'number' && typeof run.answered === 'number' && (run.reason === null || typeof run.reason === 'string')
		&& Array.isArray(run.answers) && run.answers.every(isAnswer)
		&& (run.pictures === undefined || (Array.isArray(run.pictures) && run.pictures.every(isPicture)))
		&& (run.queued === undefined || (Array.isArray(run.queued) && run.queued.every((id) => typeof id === 'number')))
}

/** Whether a value is one picture's answer: its id and each file's result. */
function isAnswer(value: unknown): value is RunAnswer {
	return isRecord(value) && typeof value.id === 'number' && Array.isArray(value.files)
		&& value.files.every((file) => isRecord(file) && typeof file.fileId === 'number' && typeof file.result === 'string')
}

/** Whether a value is a run's picture: id, folder, bytes and each file with its ETag. */
function isPicture(value: unknown): value is QueuedPicture {
	return isRecord(value) && typeof value.id === 'number' && typeof value.folder === 'string' && typeof value.bytes === 'number'
		&& Array.isArray(value.files) && value.files.every((file) => isRecord(file) && typeof file.fileId === 'number' && typeof file.etag === 'string')
}
