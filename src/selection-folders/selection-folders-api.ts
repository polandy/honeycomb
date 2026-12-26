// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyFacts, MemberFacts, PictureFacts } from './copy-class.ts'
import type { SKIPPED } from './tag-actions.ts'
import type { FolderKind } from './trip-tag.ts'

import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { API, ApiResponseError, isRecord } from '../api/core.ts'
import { FOLDER_KINDS } from './trip-tag.ts'

const BASE = `${API}/selection-folders`
const PASSES = ['library', 'copies', 'match', 'done'] as const
const PASS_VALUES: readonly unknown[] = PASSES
const STATES = ['running', 'pausing', 'paused', 'stopping', 'stopped', 'done', 'failed'] as const
const STATE_VALUES: readonly unknown[] = STATES
const RULES: readonly unknown[] = ['document-id', 'content-hash', 'exif']
const PIXELS: readonly unknown[] = ['equal', 'differ', 'not-comparable']
const KIND_VALUES: readonly unknown[] = FOLDER_KINDS
const DOUBTFUL = 'doubtful'

/** A folder the scope screen offers: found by name, or added (SELFOLDERS-001.2, 001.3). */
export interface Candidate {
	readonly folderId: number
	readonly path: string
	readonly name: string
	readonly photos: number
	/** `doubtful` for a best-of name only, null for an added folder that is no candidate by name. */
	readonly kind: FolderKind | typeof DOUBTFUL | null
}

/** Where one pass of a scan stands. */
export interface ScanPlace {
	readonly done: number
	readonly total: number
}

/** The pass a scan is in; `done` once it finished. */
export type ScanPass = typeof PASSES[number]

/** The state of a scan's server run (ADR 0129). */
export type ScanState = typeof STATES[number]

/** Where a scan stands (SELFOLDERS-002 *Chunks*). */
export interface ScanStatus {
	readonly scanId: string
	readonly state: ScanState
	readonly pass: ScanPass
	/** The search level: 1 beside the selection folders, one folder higher per level; 0 once done (SELFOLDERS-002.25). */
	readonly level: number
	readonly startedAt: number
	readonly scannedAt: number | null
	readonly stopped: boolean
	/** Finished or stopped: no further run does anything. */
	readonly done: boolean
	readonly copies: number
	readonly passes: { readonly library: ScanPlace, readonly copies: ScanPlace, readonly match: ScanPlace }
	readonly counts: { readonly documentId: number, readonly contentHash: number, readonly exif: number, readonly left: number }
	/** The folders whose copies are all matched. */
	readonly finished: readonly number[]
}

/** One selection folder of the last scan. */
export interface ScannedFolder {
	readonly folderId: number
	readonly path: string
	readonly name: string
	readonly included: boolean
	readonly trip: string | null
	/** The user's switch, or the kind of its name (SELFOLDERS-003.13). */
	readonly kind: FolderKind
	readonly scanned: boolean
	/** The paths of the originals the latest tag run tagged for this folder (SELFOLDERS-006.3). */
	readonly originals?: readonly string[]
}

/** The last scan with its folders and the facts of every copy matched. */
export interface LatestScan {
	readonly scan: ScanStatus | null
	readonly folders: readonly ScannedFolder[]
	readonly copies: readonly CopyFacts[]
}

const isInt = (value: unknown): value is number => Number.isInteger(value)
const isText = (value: unknown): value is string => typeof value === 'string'
const isBool = (value: unknown): value is boolean => typeof value === 'boolean'
const isNullable = <T>(value: unknown, check: (v: unknown) => v is T): value is T | null => value === null || check(value)

/**
 *
 */
function isCandidate(value: unknown): value is Candidate {
	return isRecord(value) && isInt(value.folderId) && isText(value.path) && isText(value.name) && isInt(value.photos)
		&& (value.kind === null || value.kind === DOUBTFUL || KIND_VALUES.includes(value.kind))
}

/**
 *
 */
function isPlace(value: unknown): value is ScanPlace {
	return isRecord(value) && isInt(value.done) && isInt(value.total)
}

/**
 *
 */
function isStatus(value: unknown): value is ScanStatus {
	return isRecord(value) && isText(value.scanId) && STATE_VALUES.includes(value.state) && PASS_VALUES.includes(value.pass) && isInt(value.level) && isInt(value.startedAt)
		&& isNullable(value.scannedAt, isInt) && isBool(value.stopped) && isBool(value.done) && isInt(value.copies)
		&& isRecord(value.passes) && isPlace(value.passes.library) && isPlace(value.passes.copies) && isPlace(value.passes.match)
		&& isRecord(value.counts) && isInt(value.counts.documentId) && isInt(value.counts.contentHash) && isInt(value.counts.exif) && isInt(value.counts.left)
		&& Array.isArray(value.finished) && value.finished.every(isInt)
}

/**
 *
 */
function isMember(value: unknown): value is MemberFacts {
	return isRecord(value) && isInt(value.fileId) && isText(value.path) && isNullable(value.contentHash, isText) && isBool(value.raw)
		&& (value.etag === undefined || isText(value.etag))
}

/**
 *
 */
function isSentFile(value: unknown): value is TrashFile {
	return isRecord(value) && isInt(value.fileId) && isText(value.etag)
}

/**
 *
 */
function isPicture(value: unknown): value is PictureFacts {
	return isRecord(value) && Array.isArray(value.members) && value.members.every(isMember)
}

/**
 *
 */
function isCopy(value: unknown): value is CopyFacts {
	return isRecord(value) && isInt(value.fileId) && isInt(value.folderId) && Array.isArray(value.members) && value.members.every(isMember)
		&& (value.sidecars === undefined || (Array.isArray(value.sidecars) && value.sidecars.every(isSentFile)))
		&& isBool(value.unreadable) && (value.rule === null || RULES.includes(value.rule))
		&& Array.isArray(value.originals) && value.originals.every(isPicture)
		&& (value.pixels === null || PIXELS.includes(value.pixels)) && isBool(value.excluded) && isBool(value.notACopy)
}

/**
 *
 */
function isFolder(value: unknown): value is ScannedFolder {
	return isRecord(value) && isInt(value.folderId) && isText(value.path) && isText(value.name) && isBool(value.included)
		&& isNullable(value.trip, isText) && KIND_VALUES.includes(value.kind) && isBool(value.scanned) && (value.originals === undefined || (Array.isArray(value.originals) && value.originals.every(isText)))
}

/**
 *
 */
function statusOf(data: unknown): ScanStatus {
	if (!isStatus(data)) {
		throw new ApiResponseError('The selection-folder scan came without its state, pass, places and counts; check the server\'s version.')
	}
	return data
}

/** How far the server has read ahead for the next scan, null when it is complete or has nothing to read (SELFOLDERS-002.34). */
export async function readAheadPlace(): Promise<ScanPlace | null> {
	const { data } = await axios.get<unknown>(generateUrl(`${BASE}/read-ahead`))
	const place = isRecord(data) ? data.readAhead : undefined
	if (place === null) {
		return null
	}
	if (!isRecord(place) || typeof place.done !== 'number' || typeof place.total !== 'number') {
		throw new ApiResponseError('How far the reading ahead is came without its counts; check the server\'s version.')
	}
	return { done: place.done, total: place.total }
}

/** The candidate folders below the library roots (SELFOLDERS-001.2). */
export async function listCandidates(): Promise<Candidate[]> {
	const { data } = await axios.get<unknown>(generateUrl(`${BASE}/candidates`))
	if (!isRecord(data) || !Array.isArray(data.folders) || !data.folders.every(isCandidate)) {
		throw new ApiResponseError('The selection-folder candidates came without a folders list; check the server\'s version.')
	}
	return data.folders
}

/** The folder at `path`, as the candidate list shows it (SELFOLDERS-001.3). */
export async function folderCandidate(path: string): Promise<Candidate> {
	const { data } = await axios.get<unknown>(generateUrl(`${BASE}/folder`), { params: { path } })
	if (!isCandidate(data)) {
		throw new ApiResponseError('The added folder came without its id, path and photo count; check the server\'s version.')
	}
	return data
}

/** Starts a scan of the folders, or answers the one that is on. */
export async function startScan(folderIds: readonly number[]): Promise<ScanStatus> {
	const { data } = await axios.post<unknown>(generateUrl(`${BASE}/scans`), { folders: folderIds })
	return statusOf(data)
}

/** Lets the server work on the scan for one chunk, unless another worker does. */
export async function runScan(scanId: string): Promise<ScanStatus> {
	const { data } = await axios.post<unknown>(generateUrl(`${BASE}/scans/${encodeURIComponent(scanId)}/run`))
	return statusOf(data)
}

/** Pauses the scan after the chunk in flight. */
export async function pauseScan(scanId: string): Promise<ScanStatus> {
	const { data } = await axios.post<unknown>(generateUrl(`${BASE}/scans/${encodeURIComponent(scanId)}/pause`))
	return statusOf(data)
}

/** Lets a paused or broken scan go on. */
export async function resumeScan(scanId: string): Promise<ScanStatus> {
	const { data } = await axios.post<unknown>(generateUrl(`${BASE}/scans/${encodeURIComponent(scanId)}/resume`))
	return statusOf(data)
}

/** The user's scan run, on or ended and not dismissed; null without one. */
export async function currentScan(): Promise<ScanStatus | null> {
	const { data } = await axios.get<unknown>(generateUrl(`${BASE}/scans/run`))
	if (isRecord(data) && data.scan === null) {
		return null
	}
	return statusOf(isRecord(data) ? data.scan : data)
}

/** Takes the ended scan run off the job list, on every device. */
export async function dismissScan(): Promise<void> {
	await axios.delete(generateUrl(`${BASE}/scans/run`))
}

/** Stops the scan after the chunk in flight. */
export async function stopScan(scanId: string): Promise<ScanStatus> {
	const { data } = await axios.post<unknown>(generateUrl(`${BASE}/scans/${encodeURIComponent(scanId)}/stop`))
	return statusOf(data)
}

/** The last scan, its folders and the facts of every copy (SELFOLDERS-001.6). */
export async function latestScan(): Promise<LatestScan> {
	const { data } = await axios.get<unknown>(generateUrl(`${BASE}/scans/latest`))
	if (!isRecord(data) || !(data.scan === null || isStatus(data.scan)) || !Array.isArray(data.folders) || !data.folders.every(isFolder)
		|| !Array.isArray(data.copies) || !data.copies.every(isCopy)) {
		throw new ApiResponseError('The last selection-folder scan came without its folders and copies; check the server\'s version.')
	}
	return { scan: data.scan, folders: data.folders, copies: data.copies }
}

/** Sets *Exclude* or *Not a copy* of one copy (SELFOLDERS-003.7, 003.8). */
export async function savePairFlags(copyId: number, flags: { excluded?: boolean, notACopy?: boolean }): Promise<void> {
	await axios.put(generateUrl(`${BASE}/pairs/${copyId}`), flags)
}

/** What the user can change of a scanned folder: its tick, its trip and its kind. */
export interface FolderChanges {
	readonly included?: boolean
	readonly trip?: string
	readonly kind?: FolderKind
}

/** Sets a folder's tick, its trip or its kind (SELFOLDERS-003.3, 003.10, 003.13). */
export async function saveFolder(folderId: number, changes: FolderChanges): Promise<void> {
	await axios.put(generateUrl(`${BASE}/folders/${folderId}`), changes)
}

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

/** The tags to log for one picture before they are written; `skipped` for a picture step 1 leaves as it is. */
export interface TagLogItem {
	readonly folderId: number
	readonly fileId: number
	readonly tags: readonly string[]
	readonly action?: typeof SKIPPED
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

/**
 *
 */
function runOf(data: unknown): TagRun {
	if (!isRun(data)) {
		throw new ApiResponseError('The tag run came without its id, folders and log; check the server\'s version.')
	}
	return data
}

/** Whether the value names a photo and its path. */
function isPlacedPhoto(value: unknown): value is { fileId: number, path: string } {
	return isRecord(value) && isInt(value.fileId) && isText(value.path)
}

/** Starts a tag run over the folders (SELFOLDERS-004). */
export async function startTagRun(folderIds: readonly number[]): Promise<TagRun> {
	const { data } = await axios.post<unknown>(generateUrl(`${BASE}/tag-runs`), { folders: folderIds })
	return runOf(data)
}

/** Records the tags a group adds, before they are written; answers the run with the entries just recorded. */
export async function logTagRun(runId: string, entries: readonly TagLogItem[]): Promise<TagRun> {
	const { data } = await axios.post<unknown>(generateUrl(`${BASE}/tag-runs/${encodeURIComponent(runId)}/log`), { entries })
	return runOf(data)
}

/** Marks the open entries of the files for the folders removed, of any run, after their tags came off; answers those entries. */
export async function removedTagRun(runId: string, fileIds: readonly number[], folderIds: readonly number[]): Promise<TagRun> {
	const { data } = await axios.post<unknown>(generateUrl(`${BASE}/tag-runs/${encodeURIComponent(runId)}/removed`), { fileIds, folders: folderIds })
	return runOf(data)
}

/** The user's latest tag run with the open entries of every run for the folders of the last scan, null without one. */
export async function latestTagRun(): Promise<TagRun | null> {
	const { data } = await axios.get<unknown>(generateUrl(`${BASE}/tag-runs/latest`))
	if (!isRecord(data) || !(data.run === null || isRun(data.run))) {
		throw new ApiResponseError('The latest tag run came without its log; check the server\'s version.')
	}
	return data.run
}

/** Where the photos lie now, by file id; a photo that is gone is left out (SELFOLDERS-004.13). */
export async function photoPlaces(fileIds: readonly number[]): Promise<ReadonlyMap<number, string>> {
	if (fileIds.length === 0) {
		return new Map()
	}
	const { data } = await axios.post<unknown>(generateUrl(`${BASE}/places`), { fileIds })
	if (!isRecord(data) || !Array.isArray(data.places) || !data.places.every(isPlacedPhoto)) {
		throw new ApiResponseError('The places of the photos came without a path each; check the server\'s version.')
	}
	return new Map(data.places.map((place) => [place.fileId, place.path]))
}

/** A file step 2 sends, at the etag the scan listed it. */
export interface TrashFile {
	readonly fileId: number
	readonly etag: string
}

/** One pair of the trash request: the copy's files, lead first, and its original (SELFOLDERS-005). */
export interface TrashRequestPair {
	readonly copy: readonly TrashFile[]
	readonly original: TrashFile
}

/** What happened to each copy file, by pair in the order sent, and the bytes freed. */
export interface TrashAnswer {
	readonly pairs: readonly (readonly { readonly fileId: number, readonly result: string }[])[]
	readonly freed: number
}

/**
 *
 */
function isFileResult(value: unknown): value is { fileId: number, result: string } {
	return isRecord(value) && isInt(value.fileId) && isText(value.result)
}

/** Moves the copies of the pairs that pass the server's re-check to the trash bin (SELFOLDERS-005); `signal` aborts it. */
export async function trashCopies(pairs: readonly TrashRequestPair[], signal?: AbortSignal): Promise<TrashAnswer> {
	const { data } = await axios.post<unknown>(generateUrl(`${BASE}/trash`), { pairs }, signal === undefined ? {} : { signal })
	if (!isRecord(data) || !Array.isArray(data.pairs) || !data.pairs.every((pair) => Array.isArray(pair) && pair.every(isFileResult)) || !isInt(data.freed)) {
		throw new ApiResponseError('The trash step came without a result per file; check the server\'s version.')
	}
	return { pairs: data.pairs, freed: data.freed }
}

/** The scanned folders that hold nothing right now, hidden files included (SELFOLDERS-006.7). */
export async function emptyFolders(): Promise<number[]> {
	const { data } = await axios.get<unknown>(generateUrl(`${BASE}/folders/empty`))
	if (!isRecord(data) || !Array.isArray(data.folderIds) || !data.folderIds.every(isInt)) {
		throw new ApiResponseError('The empty folders came without a list of ids; check the server\'s version.')
	}
	return data.folderIds
}

/** Moves one empty folder to the trash bin; a folder that is not empty answers `409 notEmpty` (SELFOLDERS-006.8). */
export async function trashFolder(folderId: number): Promise<void> {
	await axios.post<unknown>(generateUrl(`${BASE}/folders/${folderId}/trash`))
}
