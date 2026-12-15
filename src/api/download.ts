// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Schedule } from '../logic/long-press.ts'

import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { CHUNK_TIMEOUT_MS, withTimeout } from '../logic/timed-request.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'
import { API, ApiResponseError, errorCodeOf, isRecord } from './core.ts'

/** What a download of the selection would send and leave out (DOWNLOAD-001.5). */
export interface DownloadCheck {
	readonly pictures: number
	readonly files: number
	readonly skipped: number
	readonly bytes: number
}

/** The check's counts and the single-use ticket that starts their download (DOWNLOAD-001.18). */
export interface DownloadTicket extends DownloadCheck {
	readonly ticket: string
}

/** Where a ticket's download stands on the server (DOWNLOAD-001.18). */
export const DOWNLOAD_STATE = { waiting: 'waiting', started: 'started', unreadable: 'unreadable', failed: 'failed', expired: 'expired' } as const

/** One of the states of `DOWNLOAD_STATE`. */
export type DownloadState = (typeof DOWNLOAD_STATE)[keyof typeof DOWNLOAD_STATE]

/** Whether the server's answer is a state the page knows. */
function isDownloadState(state: unknown): state is DownloadState {
	return Object.values<unknown>(DOWNLOAD_STATE).includes(state)
}

/** The download's requests, by path below the app's API; a test passes a fake. */
export interface DownloadHttp {
	post(path: string, body: unknown, signal: AbortSignal): Promise<unknown>
	get(path: string, signal: AbortSignal): Promise<unknown>
}

/** Thrown when not one file of the selection can be read, so nothing is downloaded (DOWNLOAD-001.6). */
export class NothingToDownloadError extends Error {}

/** The error code of a selection without one readable file. */
const NOTHING_READABLE = 'image-not-found'

const AXIOS_HTTP: DownloadHttp = {
	post: async (path, body, signal) => (await axios.post<unknown>(generateUrl(`${API}${path}`), body, { signal })).data,
	get: async (path, signal) => (await axios.get<unknown>(generateUrl(`${API}${path}`), { signal })).data,
}

/** Counts what downloading `pictures` would send, without the server opening a file, and gets the ticket that starts it (ADR 0094, ADR 0108). */
export async function checkDownload(pictures: readonly (readonly number[])[], http: DownloadHttp = AXIOS_HTTP, schedule: Schedule = browserSchedule): Promise<DownloadTicket> {
	const data = await withTimeout((signal) => http.post('/download/check', { pictures }, signal), CHUNK_TIMEOUT_MS, schedule).catch((error: unknown) => {
		throw errorCodeOf(error) === NOTHING_READABLE ? new NothingToDownloadError('None of the selected files can be read.') : error
	})
	if (!isRecord(data) || !['pictures', 'files', 'skipped', 'bytes'].every((count) => typeof data[count] === 'number') || typeof data.ticket !== 'string' || data.ticket === '') {
		throw new ApiResponseError('The download check came without its four counts and its ticket; check the server\'s version.')
	}
	return { pictures: Number(data.pictures), files: Number(data.files), skipped: Number(data.skipped), bytes: Number(data.bytes), ticket: data.ticket }
}

/** Opens the ticket's download in the page itself, which every browser, iPadOS too, saves without leaving the page (ADR 0108). */
export function startDownload(ticket: string, open: (url: string) => void = (url) => window.location.assign(url)): void {
	open(generateUrl(`${API}/download/${encodeURIComponent(ticket)}`))
}

/** Reads where the ticket's download stands. */
export async function downloadState(ticket: string, http: DownloadHttp = AXIOS_HTTP, schedule: Schedule = browserSchedule): Promise<DownloadState> {
	const data = await withTimeout((signal) => http.get(`/download/${encodeURIComponent(ticket)}/state`, signal), CHUNK_TIMEOUT_MS, schedule)
	if (!isRecord(data) || !isDownloadState(data.state)) {
		throw new ApiResponseError('The download state is unknown; check the server\'s version.')
	}
	return data.state
}
