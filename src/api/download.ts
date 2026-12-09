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

/** The check's request, by path below the app's API; a test passes a fake. */
export interface DownloadHttp {
	post(path: string, body: unknown, signal: AbortSignal): Promise<unknown>
}

/** Thrown when not one file of the selection can be read, so nothing is downloaded (DOWNLOAD-001.6). */
export class NothingToDownloadError extends Error {}

/** The error code of a selection without one readable file. */
const NOTHING_READABLE = 'image-not-found'
/** The name of the hidden frame every download is posted into, so the page stays. */
const FRAME_NAME = 'honeycomb-download'

const AXIOS_HTTP: DownloadHttp = {
	post: async (path, body, signal) => (await axios.post<unknown>(generateUrl(`${API}${path}`), body, { signal })).data,
}

/** Counts what downloading `pictures` would send, without the server opening a file (ADR 0093). */
export async function checkDownload(pictures: readonly (readonly number[])[], http: DownloadHttp = AXIOS_HTTP, schedule: Schedule = browserSchedule): Promise<DownloadCheck> {
	const data = await withTimeout((signal) => http.post('/download/check', { pictures }, signal), CHUNK_TIMEOUT_MS, schedule).catch((error: unknown) => {
		throw errorCodeOf(error) === NOTHING_READABLE ? new NothingToDownloadError('None of the selected files can be read.') : error
	})
	if (!isRecord(data) || !['pictures', 'files', 'skipped', 'bytes'].every((count) => typeof data[count] === 'number')) {
		throw new ApiResponseError('The download check came without its four counts; check the server\'s version.')
	}
	return { pictures: Number(data.pictures), files: Number(data.files), skipped: Number(data.skipped), bytes: Number(data.bytes) }
}

/** Lets the browser save the download of `pictures`, streamed by the server, through a form posted into a hidden frame (ADR 0093). */
export function startDownload(pictures: readonly (readonly number[])[], submit: (form: HTMLFormElement) => void = (form) => form.submit()): void {
	const form = document.createElement('form')
	form.action = generateUrl(`${API}/download`)
	form.method = 'post'
	form.target = downloadFrame().name
	form.hidden = true
	form.append(field('pictures', JSON.stringify(pictures)), field('requesttoken', document.head.dataset.requesttoken ?? ''))
	document.body.append(form)
	try {
		submit(form)
	} finally {
		form.remove()
	}
}

/** The one hidden frame downloads are posted into, made on first use. */
function downloadFrame(): HTMLIFrameElement {
	const found = document.querySelector<HTMLIFrameElement>(`iframe[name="${FRAME_NAME}"]`)
	if (found !== null) {
		return found
	}
	const frame = document.createElement('iframe')
	frame.name = FRAME_NAME
	frame.hidden = true
	document.body.append(frame)
	return frame
}

/**
 *
 */
function field(name: string, value: string): HTMLInputElement {
	const input = document.createElement('input')
	input.type = 'hidden'
	input.name = name
	input.value = value
	return input
}
