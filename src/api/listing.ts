// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Listing } from '../logic/cull.ts'
import type { TreeFolder } from '../logic/folder-tree.ts'
import type { Schedule } from '../logic/long-press.ts'
import type { PairingSettings } from '../logic/pairing.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { WarmOptions } from '../shared/preview-warmer.ts'

import axios from '@nextcloud/axios'
import { generateRemoteUrl, generateUrl } from '@nextcloud/router'
import { LISTING_TIMEOUT_MS, withTimeout } from '../logic/timed-request.ts'
import { davFilePath } from '../logic/video.ts'
import { listedFolders } from '../logic/writability.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'
import { API, ApiResponseError, isRecord } from './core.ts'

/** A child folder as the folder endpoint returns it (ADR 0011). */
export type Folder = TreeFolder

/** The extension lists the folder endpoint counts with; the server's defaults without them. */
export type PairingExtensions = Pick<PairingSettings, 'rawExtensions' | 'renderedExtensions'>

/** What a listing is run with: the timer that aborts it, and a signal that aborts it from outside. */
export interface ListOptions {
	readonly schedule?: Schedule
	readonly signal?: AbortSignal
	/** The settings the server pairs the files into pictures with, for the picture cap (ADR 0082); its defaults without them. */
	readonly pairing?: PairingSettings
}

/** The query parameters that carry the pairing settings. */
function pairingParams(pairing: PairingSettings | undefined): Record<string, unknown> {
	if (pairing === undefined) {
		return {}
	}
	const { rawExtensions, renderedExtensions, folderMode } = pairing
	return { rawExtensions, renderedExtensions, ...(folderMode.kind === 'separate-subfolders' ? { rawSubfolder: folderMode.rawSubfolder, renderedSubfolder: folderMode.renderedSubfolder } : {}) }
}

/** The image files of a folder, with every folder below it when `subfolders` (ADR 0009), and the user's permissions on each folder (LISTING-001.19). */
export async function listEntries(path: string, subfolders: boolean, excluded: readonly string[] = [], { schedule = browserSchedule, signal, pairing }: ListOptions = {}): Promise<Required<Listing>> {
	const params = { path, ...(subfolders ? { subfolders: 1 } : {}), ...(excluded.length > 0 ? { excluded } : {}), ...pairingParams(pairing) }
	const { data } = await withTimeout((timeout) => axios.get<unknown>(generateUrl(`${API}/entries`), { params, signal: signal === undefined ? timeout : AbortSignal.any([timeout, signal]) }), LISTING_TIMEOUT_MS, schedule)
	if (!isRecord(data) || !Array.isArray(data.entries) || typeof data.truncated !== 'boolean' || typeof data.total !== 'number') {
		throw new ApiResponseError(`The listing of "${path}" has no entries array, truncated flag and total; check the server's version.`)
	}
	return { entries: data.entries as Listing['entries'], truncated: data.truncated, total: data.total, folders: listedFolders(data.folders) }
}

/** The direct child folders of a folder, their pictures counted with `extensions` (ADR 0011). */
export async function listFolders(path: string, extensions?: PairingExtensions): Promise<Folder[]> {
	const lists = extensions === undefined ? {} : { rawExtensions: extensions.rawExtensions, renderedExtensions: extensions.renderedExtensions }
	const { data } = await axios.get<unknown>(generateUrl(`${API}/folders`), { params: { path, ...lists } })
	if (!isRecord(data) || !Array.isArray(data.folders)) {
		throw new ApiResponseError(`The folders of "${path}" came without a folders array; check the server's version.`)
	}
	return data.folders as Folder[]
}

/** Files per warm-up request; the server renders them one after the other. */
const WARM_CHUNK = 4
/** Warm-up requests in flight, the number of previews core renders at a time. */
const WARM_CONCURRENCY = 4
/** Times a warm-up request answered 429 is sent again before the warm-up fails. */
const WARM_RETRIES = 5
/** Seconds to wait for a 429 without a usable Retry-After. */
const WARM_DEFAULT_PAUSE_SECONDS = 2
/** The longest pause for a 429 in seconds, whatever Retry-After says. */
const WARM_MAX_PAUSE_SECONDS = 60

/** The pause in milliseconds a 429 asks for, or null when the error is not a 429 (IMAGES-001.22). */
function limitPauseMs(error: unknown): number | null {
	if (!isRecord(error) || !isRecord(error.response) || error.response.status !== 429) {
		return null
	}
	const header = isRecord(error.response.headers) ? Number(error.response.headers['retry-after']) : Number.NaN
	const seconds = Number.isFinite(header) && header >= 0 ? header : WARM_DEFAULT_PAUSE_SECONDS
	return Math.min(seconds, WARM_MAX_PAUSE_SECONDS) * 1000
}

/** Resolves after the pause, or at once when the signal aborts. */
function pause(ms: number, signal?: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		const timer = setTimeout(done, ms)
		/**
		 *
		 */
		function done(): void {
			clearTimeout(timer)
			signal?.removeEventListener('abort', done)
			resolve()
		}
		signal?.addEventListener('abort', done)
	})
}

/** Renders every preview tier of the files in display order, a few requests at a time, a 429 sent again after its Retry-After; an abort stops it without an error (ADR 0010). */
export async function warmPreviews(fileIds: readonly number[], { signal, onWarmed, slot = (request) => request() }: WarmOptions = {}): Promise<void> {
	let next = 0
	let failed = false
	const aborted = () => signal?.aborted === true
	const config = signal === undefined ? {} : { signal }
	const worker = async (): Promise<void> => {
		while (next < fileIds.length && !failed && !aborted()) {
			const chunk = fileIds.slice(next, next += WARM_CHUNK)
			for (let retry = 0; ; retry++) {
				try {
					await slot(() => axios.post(generateUrl(`${API}/previews`), { fileIds: chunk }, config))
					break
				} catch (error) {
					if (aborted()) {
						return
					}
					const wait = limitPauseMs(error)
					if (wait === null || retry >= WARM_RETRIES) {
						failed = true
						throw error
					}
					await pause(wait, signal)
					if (aborted()) {
						return
					}
				}
			}
			onWarmed?.(chunk)
		}
	}
	await Promise.all(Array.from({ length: WARM_CONCURRENCY }, worker))
}

/** The immutable URL of a preview tier of a file, one fixed path so crawl detection counts one name (ADR 0084). */
export function imageUrl(fileId: PictureId, size: number, mtime: number): string {
	return `${generateUrl(`${API}/image`)}?fileId=${fileId}&size=${size}&v=${mtime}`
}

/** The WebDAV URL of a file below the user's files, which the browser plays a video from with range requests (ADR 0125). */
export function videoUrl(path: string, user: string | null = document.head.dataset.user ?? null): string {
	return `${generateRemoteUrl(`dav/files/${encodeURIComponent(user ?? '')}`)}${davFilePath(path)}`
}
