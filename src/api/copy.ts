// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyConflict, CopyRequestPicture, CopyWhat } from '../logic/copy-plan.ts'

import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { API, ApiResponseError, errorCodeOf, isRecord } from './core.ts'

const COPY = `${API}/copy`

/** The states of a copy job (MOVE-006). */
export const COPY_STATE = { RUNNING: 'running', STOPPING: 'stopping', STOPPED: 'stopped', DONE: 'done', FAILED: 'failed', UNDOING: 'undoing', UNDONE: 'undone' } as const
export type CopyState = (typeof COPY_STATE)[keyof typeof COPY_STATE]
const STATES: readonly string[] = Object.values(COPY_STATE)

/** The result of a photo or a file in a job's answer that the UI tells apart. */
export const COPY_RESULT = { FAILED: 'failed' } as const

/** One file of a photo in a job's answer. */
export interface CopyFileAnswer {
	readonly fileId: number
	readonly name: string
	readonly result: string
	readonly reason?: string | null
	readonly newFileId?: number
	readonly path?: string
	readonly replaced?: boolean
}

/** A photo that is not pending in a job's answer, by the id of its first file. */
export interface CopyPhotoAnswer {
	readonly pictureId: number
	readonly result: string
	readonly files: readonly CopyFileAnswer[]
}

/** A copy job as the server answers it. */
export interface CopyJob {
	readonly id: number
	readonly state: CopyState
	readonly reason: string | null
	readonly target: string
	readonly what: CopyWhat
	readonly conflict: CopyConflict
	readonly writeDecisions: boolean
	readonly total: number
	readonly counts: { readonly pending: number, readonly copied: number, readonly skipped: number, readonly failed: number, readonly undone: number }
	/** Whether the ended job left a photo half copied in the target; *Undo* removes it (MOVE-006.42). */
	readonly halfCopy: boolean
	readonly photos: readonly CopyPhotoAnswer[]
	readonly createdAt: number
	readonly updatedAt: number
}

/** What the probe says of a target (MOVE-006.1). */
export interface CopyProbe {
	readonly target: string
	readonly writable: boolean
	readonly freeBytes: number | null
	readonly neededBytes: number
	readonly fits: boolean
	readonly inLibrary: boolean
	readonly existing: readonly string[]
	/** How many photos stay because their share allows no download (MOVE-006.37). */
	readonly notPermitted: number
}

/** The body that starts a job; *Write decisions* stays off in the dialog. */
export interface CopyStart {
	readonly target: string
	readonly what: CopyWhat
	readonly conflict: CopyConflict
	readonly permanent: boolean
	readonly pictures: readonly CopyRequestPicture[]
}

/** Thrown when the server refuses a copy request, with its error code (APP-004). */
export class CopyRefusedError extends Error {
	constructor(readonly code: string) {
		super(`The copy was refused: ${code}`)
	}
}

/** The HTTP calls the copy's endpoints go through, each `url` below the app's route; they answer the response body. */
export interface CopyHttp {
	readonly get: (url: string) => Promise<unknown>
	readonly post: (url: string, body?: object) => Promise<unknown>
}

/** The server calls of a copy (MOVE-006). */
export interface CopyApi {
	/** Asks whether the target is writable, has room and holds names already (MOVE-006.1). */
	readonly probe: (target: string, what: CopyWhat, pictures: readonly CopyRequestPicture[]) => Promise<CopyProbe>
	/** Starts a job the server runs with the page open or closed (MOVE-006.5). */
	readonly start: (start: CopyStart) => Promise<CopyJob>
	/** The user's newest jobs, newest first (MOVE-006.20). */
	readonly list: () => Promise<CopyJob[]>
	readonly get: (id: number) => Promise<CopyJob>
	/** Stops the job after the photo in flight (MOVE-006.16). */
	readonly stop: (id: number) => Promise<CopyJob>
	/** Moves the files the job created to the trash bin (MOVE-006.17). */
	readonly undo: (id: number) => Promise<CopyJob>
}

/** Turns an error answer with a code into a `CopyRefusedError`; anything else is rethrown as it is. */
function refusal(error: unknown): never {
	const code = errorCodeOf(error)
	throw code === null ? error : new CopyRefusedError(code)
}

/** Whether a value is a job with its state, counts and photos. */
function isJob(value: unknown): value is CopyJob {
	return isRecord(value) && typeof value.id === 'number' && typeof value.state === 'string' && STATES.includes(value.state)
		&& typeof value.target === 'string' && typeof value.total === 'number' && isRecord(value.counts) && typeof value.halfCopy === 'boolean' && Array.isArray(value.photos)
}

/** Whether a value is a probe with writable, the needed bytes, the taken names and the photos not permitted. */
function isProbe(value: unknown): value is CopyProbe {
	return isRecord(value) && typeof value.writable === 'boolean' && Array.isArray(value.existing) && typeof value.neededBytes === 'number' && typeof value.notPermitted === 'number'
}

/** The job of an answer. */
function jobOf(data: unknown): CopyJob {
	if (!isJob(data)) {
		throw new ApiResponseError('The copy job came without its state, counts and photos; check the server\'s version.')
	}
	return data
}

/** The copy's endpoints over `http`. */
export function copyApiOver(http: CopyHttp): CopyApi {
	return {
		probe: async (target, what, pictures) => {
			const data = await http.post(`${COPY}/plan`, { target, what, pictures }).catch(refusal)
			if (!isProbe(data)) {
				throw new ApiResponseError('The copy probe came without writable, needed bytes and the taken names; check the server\'s version.')
			}
			return data
		},
		start: async (start) => jobOf(await http.post(`${COPY}/jobs`, { ...start, writeDecisions: false }).catch(refusal)),
		list: async () => {
			const data = await http.get(`${COPY}/jobs`)
			if (!isRecord(data) || !Array.isArray(data.jobs)) {
				throw new ApiResponseError('The copy jobs came without a jobs array; check the server\'s version.')
			}
			return data.jobs.map(jobOf)
		},
		get: async (id) => jobOf(await http.get(`${COPY}/jobs/${id}`)),
		stop: async (id) => jobOf(await http.post(`${COPY}/jobs/${id}/stop`).catch(refusal)),
		undo: async (id) => jobOf(await http.post(`${COPY}/jobs/${id}/undo`).catch(refusal)),
	}
}

/** The copy's endpoints through Nextcloud's axios. */
export const copyApi: CopyApi = copyApiOver({
	get: async (url) => (await axios.get<unknown>(generateUrl(url))).data,
	post: async (url, body) => (await axios.post<unknown>(generateUrl(url), body)).data,
})
