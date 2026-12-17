// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { OrphanedSidecar, OrphanedSidecarPage, OrphanedTrashJob } from '../logic/orphaned-sidecars.ts'

import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { API, ApiResponseError, isRecord } from './core.ts'

/** One page of the orphaned sidecars below `path`, after the folder `cursor` names (XMP-009). */
export async function listOrphanedSidecars(path: string, cursor: string): Promise<OrphanedSidecarPage> {
	const { data } = await axios.get<unknown>(generateUrl(`${API}/sidecars/orphaned`), { params: { path, cursor } })
	if (!isRecord(data) || !Array.isArray(data.sidecars) || !data.sidecars.every(isOrphanedSidecar) || !(data.nextCursor === null || typeof data.nextCursor === 'string')) {
		throw new ApiResponseError('The orphaned sidecars came without a sidecars array and nextCursor; check the server\'s version.')
	}
	return { sidecars: data.sidecars, nextCursor: data.nextCursor }
}

const JOB = `${API}/sidecars/orphaned/job`
const JOB_STATES: readonly string[] = ['running', 'stopping', 'done', 'stopped', 'failed']

/** Starts moving the confirmed sidecars below `path` to the trash bin as the user's server job; `409` while one runs (XMP-009.25). */
export async function startOrphanedTrashJob(path: string, sidecars: readonly OrphanedSidecar[]): Promise<OrphanedTrashJob | null> {
	const { data } = await axios.post<unknown>(generateUrl(JOB), { path, sidecars: wire(sidecars) })
	return jobOf(data)
}

/** Adds a later part of the start to the user's job of `path`; `404` without one (XMP-009.25). */
export async function addToOrphanedTrashJob(path: string, sidecars: readonly OrphanedSidecar[]): Promise<OrphanedTrashJob | null> {
	const { data } = await axios.post<unknown>(generateUrl(JOB), { path, sidecars: wire(sidecars), part: true })
	return jobOf(data)
}

/** The sidecars as a start sends them: id, ETag, path and size only. */
function wire(sidecars: readonly OrphanedSidecar[]) {
	return sidecars.map(({ fileId, etag, path, size }) => ({ fileId, etag, path, size }))
}

/** Lets the server move the job's next sidecars for a few seconds and answers where it stands (XMP-009.26). */
export async function runOrphanedTrashJob(): Promise<OrphanedTrashJob | null> {
	const { data } = await axios.post<unknown>(generateUrl(`${JOB}/run`))
	return jobOf(data)
}

/** The user's job, null when there is none (XMP-009.29). */
export async function orphanedTrashJobStatus(): Promise<OrphanedTrashJob | null> {
	const { data } = await axios.get<unknown>(generateUrl(JOB))
	return jobOf(data)
}

/** Asks the job to stop after the chunk in flight (XMP-009.28). */
export async function stopOrphanedTrashJob(): Promise<OrphanedTrashJob | null> {
	const { data } = await axios.post<unknown>(generateUrl(`${JOB}/stop`))
	return jobOf(data)
}

/** Forgets the user's ended job and its report (XMP-009.29). */
export async function dismissOrphanedTrashJob(): Promise<void> {
	await axios.delete(generateUrl(JOB))
}

/** The job of an answer `{"job": …}`; anything else is no answer of this server. */
function jobOf(data: unknown): OrphanedTrashJob | null {
	const job = isRecord(data) ? data.job : undefined
	if (job === null) {
		return null
	}
	if (!isTrashJob(job)) {
		throw new ApiResponseError('The orphaned-sidecar trash job came without its state and counts; check the server\'s version.')
	}
	return job
}

/** Whether a value is a job with its state, counts and, once ended, its skipped and left sidecars. */
function isTrashJob(job: unknown): job is OrphanedTrashJob {
	return isRecord(job) && typeof job.path === 'string' && typeof job.state === 'string' && JOB_STATES.includes(job.state)
		&& ['total', 'answered', 'trashed', 'freed'].every((key) => typeof job[key] === 'number')
		&& (job.skipped === undefined || (Array.isArray(job.skipped) && job.skipped.every((each) => isOrphanedSidecar(each) && isRecord(each) && typeof each.result === 'string')))
		&& (job.left === undefined || (Array.isArray(job.left) && job.left.every(isOrphanedSidecar)))
}

/** Whether a value is one sidecar of a page of the scan. */
function isOrphanedSidecar(value: unknown): value is OrphanedSidecar {
	return isRecord(value) && typeof value.fileId === 'number' && typeof value.etag === 'string' && typeof value.path === 'string' && typeof value.size === 'number'
}
