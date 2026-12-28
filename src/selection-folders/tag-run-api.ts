// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RunAsk } from './scan-break.ts'
import type { ScanState } from './selection-folders-api.ts'
import type { TagFailureReason, TagMode } from './tag-actions.ts'
import type { TagTarget } from './tag-plan.ts'

import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { ApiResponseError, isRecord } from '../api/core.ts'
import { RUN_ASK } from './scan-break.ts'
import { BASE, isInt, isNullable, isText, STATE_VALUES } from './selection-folders-api.ts'
import { TAG_FAILURE, TAG_MODE } from './tag-actions.ts'

const MODE_VALUES: readonly unknown[] = Object.values(TAG_MODE)
const FAILURE_VALUES: readonly unknown[] = Object.values(TAG_FAILURE)

/** One line of the run log: the tags a run adds to one picture (ADR 0107). */
export interface TagLogEntry {
	readonly folderId: number
	readonly fileId: number
	readonly tags: readonly string[]
	readonly action: string
	readonly recordedAt: number
	readonly removedAt: number | null
}

/** A tag run with its log. */
export interface TagRun {
	readonly runId: string
	readonly folders: readonly number[]
	readonly startedAt: number
	readonly entries: readonly TagLogEntry[]
}

/** The error codes of a start or change that a run of the other kind keeps back (SELFOLDERS-004.18). */
export const SCAN_ON = 'scan-on'
export const TAG_RUN_ON = 'tag-run-on'

/** Where a tag run stands on the server (ADR 0134). */
export interface TagStatus {
	readonly runId: string
	readonly state: ScanState
	readonly mode: TagMode
	readonly folders: readonly number[]
	readonly total: number
	readonly done: number
	readonly failedCount: number
	/** Each photo that failed; empty while the run is on. */
	readonly failed: readonly { readonly fileId: number, readonly path: string, readonly reason: TagFailureReason }[]
	/** The photos an ended tagging logged but did not write (SELFOLDERS-005.15). */
	readonly unreached: readonly { readonly folderId: number, readonly fileId: number }[]
}

/**
 *
 */
function isEntry(value: unknown): value is TagLogEntry {
	return isRecord(value) && isInt(value.folderId) && isInt(value.fileId) && Array.isArray(value.tags) && value.tags.every(isText)
		&& isText(value.action) && isInt(value.recordedAt) && isNullable(value.removedAt, isInt)
}

/**
 *
 */
function isRun(value: unknown): value is TagRun {
	return isRecord(value) && isText(value.runId) && Array.isArray(value.folders) && value.folders.every(isInt) && isInt(value.startedAt)
		&& Array.isArray(value.entries) && value.entries.every(isEntry)
}

/** Whether the value names a photo that failed and why. */
function isTagFailure(value: unknown): value is TagStatus['failed'][number] {
	return isRecord(value) && isInt(value.fileId) && isText(value.path) && FAILURE_VALUES.includes(value.reason)
}

/** Whether the value names a photo of a folder. */
function isFolderPhoto(value: unknown): value is TagStatus['unreached'][number] {
	return isRecord(value) && isInt(value.folderId) && isInt(value.fileId)
}

/** Whether the value is a tag run with its state, counts and failures. */
function isTagStatus(value: unknown): value is TagStatus {
	return isRecord(value) && isText(value.runId) && STATE_VALUES.includes(value.state) && MODE_VALUES.includes(value.mode) && Array.isArray(value.folders) && value.folders.every(isInt)
		&& isInt(value.total) && isInt(value.done) && isInt(value.failedCount) && Array.isArray(value.failed) && value.failed.every(isTagFailure)
		&& Array.isArray(value.unreached) && value.unreached.every(isFolderPhoto)
}

/** The tag run of an answer. */
function tagStatusOf(value: unknown): TagStatus {
	if (!isTagStatus(value)) {
		throw new ApiResponseError('The tag run came without its state, counts and failures; check the server\'s version.')
	}
	return value
}

const RUN = 'run'
const RETRY = 'retry'
/** Asks something of the user's tag run. */
function askTagRun(what: RunAsk | 'run' | 'retry') {
	return async (runId: string): Promise<TagStatus> => {
		const { data } = await axios.post<unknown>(generateUrl(`${BASE}/tag-runs/${encodeURIComponent(runId)}/${what}`))
		return tagStatusOf(data)
	}
}

/** Works on the tag run for one chunk, unless another worker does. */
export const runTagRun = askTagRun(RUN)
/** Pauses the tag run after the chunk in flight. */
export const pauseTagRun = askTagRun(RUN_ASK.PAUSE)
/** Lets a paused or failed tag run go on. */
export const resumeTagRun = askTagRun(RUN_ASK.RESUME)
/** Stops the tag run after the chunk in flight. */
export const stopTagRun = askTagRun(RUN_ASK.STOP)
/** Tries the failed photos of the ended tag run again. */
export const retryTagRun = askTagRun(RETRY)

/** Starts step 1 over the targets on the server, or answers the run that is on (SELFOLDERS-004). */
export async function startTagRun(folderIds: readonly number[], targets: readonly TagTarget[]): Promise<TagStatus> {
	const { data } = await axios.post<unknown>(generateUrl(`${BASE}/tag-runs`), { folders: folderIds, targets: targets.map(({ folderId, fileId, tags }) => ({ folderId, fileId, tags })) })
	return tagStatusOf(data)
}

/** Starts *Remove these tags* over the folders on the server, or answers the run that is on (SELFOLDERS-004.7). */
export async function removeTagRun(folderIds: readonly number[]): Promise<TagStatus> {
	const { data } = await axios.post<unknown>(generateUrl(`${BASE}/tag-runs/removal`), { folders: folderIds })
	return tagStatusOf(data)
}

/** The user's tag run, on or ended and not dismissed; null without one. */
export async function currentTagRun(): Promise<TagStatus | null> {
	const { data } = await axios.get<unknown>(generateUrl(`${BASE}/tag-runs/run`))
	return isRecord(data) && data.run === null ? null : tagStatusOf(isRecord(data) ? data.run : data)
}

/** Takes the ended tag run off the job list, on every device. */
export async function dismissTagRun(): Promise<void> {
	await axios.delete(generateUrl(`${BASE}/tag-runs/run`))
}

/** The user's latest tag run with the open entries of every run for the folders of the last scan, null without one. */
export async function latestTagRun(): Promise<TagRun | null> {
	const { data } = await axios.get<unknown>(generateUrl(`${BASE}/tag-runs/latest`))
	if (!isRecord(data) || !(data.run === null || isRun(data.run))) {
		throw new ApiResponseError('The latest tag run came without its log; check the server\'s version.')
	}
	return data.run
}
