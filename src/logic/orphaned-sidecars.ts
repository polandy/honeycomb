// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** A sidecar with no photo or video of its own in its folder, as the scan lists it (XMP-009). */
export interface OrphanedSidecar {
	readonly fileId: number
	readonly etag: string
	readonly path: string
	readonly size: number
}

/** One page of the scan; `nextCursor` is the cursor of the following page, `null` after the last. */
export interface OrphanedSidecarPage {
	readonly sidecars: OrphanedSidecar[]
	readonly nextCursor: string | null
}

/** What the server job answered for one sidecar (DELETE-001's results plus `notOrphaned`). */
export type OrphanedSidecarResult = 'trashed' | 'notFound' | 'changed' | 'notPermitted' | 'noTrashBin' | 'tooLarge' | 'locked' | 'failed' | 'notOrphaned'

/** Why the server left a sidecar where it is. */
export type OrphanedSidecarSkip = Exclude<OrphanedSidecarResult, 'trashed'>

/** One folder of the list with its orphans, how many and how large. */
export interface OrphanedFolder {
	readonly path: string
	readonly count: number
	readonly size: number
	readonly sidecars: readonly (OrphanedSidecar & { readonly name: string })[]
}

/** The orphans by folder, with the total count and size. */
export interface OrphanedSidecarList {
	readonly folders: readonly OrphanedFolder[]
	readonly count: number
	readonly size: number
}

/** What a move did: how many moved to the trash bin, each sidecar the server skipped with its reason, and how many got no answer. */
export interface OrphanedSidecarReport {
	readonly trashed: number
	readonly skipped: readonly { readonly path: string, readonly reason: OrphanedSidecarSkip }[]
	readonly notSent: number
}

/** The sidecars grouped by their folder, the folders in the order found (XMP-009.11). */
export function groupByFolder(sidecars: readonly OrphanedSidecar[]): OrphanedSidecarList {
	const folders = new Map<string, OrphanedFolder>()
	for (const sidecar of sidecars) {
		const slash = sidecar.path.lastIndexOf('/')
		const path = slash > 0 ? sidecar.path.slice(0, slash) : '/'
		const folder = folders.get(path) ?? { path, count: 0, size: 0, sidecars: [] }
		folders.set(path, { path, count: folder.count + 1, size: folder.size + sidecar.size, sidecars: [...folder.sidecars, { ...sidecar, name: sidecar.path.slice(slash + 1) }] })
	}
	return { folders: [...folders.values()], count: sidecars.length, size: sidecars.reduce((sum, { size }) => sum + size, 0) }
}

/** Where the server job stands: moving, stopping after its chunk, or ended (XMP-009.25). */
export const JOB_STATE = { running: 'running', stopping: 'stopping', done: 'done', stopped: 'stopped', failed: 'failed' } as const

/** One of the states of `JOB_STATE`. */
export type OrphanedTrashJobState = typeof JOB_STATE[keyof typeof JOB_STATE]

/** How a move ends on the page (APP-005.4). */
export const MOVE_END = { done: 'done', partial: 'partial', stopped: 'stopped', failed: 'failed' } as const

/** The server job of the move as the server shows it; the ended job adds each skipped sidecar and those left without an answer (XMP-009.29). */
export interface OrphanedTrashJob {
	readonly path: string
	readonly state: OrphanedTrashJobState
	readonly total: number
	readonly answered: number
	readonly trashed: number
	readonly freed: number
	readonly skipped?: readonly (OrphanedSidecar & { readonly result: OrphanedSidecarSkip })[]
	readonly left?: readonly OrphanedSidecar[]
}

/** How an ended job reads on the page: its end, the report, and the sidecars a retry sends again. */
export interface OrphanedTrashOutcome {
	readonly end: typeof MOVE_END[keyof typeof MOVE_END]
	readonly report: OrphanedSidecarReport
	readonly retriable: readonly OrphanedSidecar[]
}

/** The answers after which a sidecar may move now, so a retry sends it again. */
const RETRIABLE: readonly OrphanedSidecarResult[] = ['locked', 'failed']

/** Whether the job will move nothing more. */
export function jobEnded(job: OrphanedTrashJob): boolean {
	return job.state !== JOB_STATE.running && job.state !== JOB_STATE.stopping
}

/** The end, report and retry list of an ended job: done when every sidecar moved, failed when nothing did, partial otherwise (XMP-009.12, .23). */
export function jobOutcome(job: OrphanedTrashJob): OrphanedTrashOutcome {
	const skipped = job.skipped ?? []
	const left = job.left ?? []
	const report = { trashed: job.trashed, skipped: skipped.map(({ path, result }) => ({ path, reason: result })), notSent: left.length }
	const retriable = [...skipped.filter(({ result }) => RETRIABLE.includes(result)).map(({ fileId, etag, path, size }) => ({ fileId, etag, path, size })), ...left]
	const end = job.state === JOB_STATE.stopped
		? MOVE_END.stopped
		: skipped.length === 0 && left.length === 0 && job.state === JOB_STATE.done ? MOVE_END.done : job.trashed === 0 && skipped.length === 0 ? MOVE_END.failed : MOVE_END.partial
	return { end, report, retriable }
}

/** The outcome with the sidecars of a start's parts the server never got counted as not sent and retried; a job that ended done with them is partial, or failed when nothing moved (XMP-009.25). */
export function withUnsentSidecars(outcome: OrphanedTrashOutcome, unsent: readonly OrphanedSidecar[]): OrphanedTrashOutcome {
	if (unsent.length === 0) {
		return outcome
	}
	const end = outcome.end !== MOVE_END.done ? outcome.end : outcome.report.trashed === 0 ? MOVE_END.failed : MOVE_END.partial
	return { end, report: { ...outcome.report, notSent: outcome.report.notSent + unsent.length }, retriable: [...outcome.retriable, ...unsent] }
}

/** A scan a reload cut off: where it began, the cursor to go on from and what it found so far (XMP-009.22). */
export interface InterruptedScan {
	readonly path: string
	readonly cursor: string
	readonly sidecars: readonly OrphanedSidecar[]
}

/** Whether a parsed value has every field of a listed sidecar. */
function isSidecar(value: unknown): value is OrphanedSidecar {
	const each = value as Partial<OrphanedSidecar> | null
	return typeof each === 'object' && each !== null && Number.isInteger(each.fileId) && typeof each.etag === 'string' && typeof each.path === 'string' && typeof each.size === 'number'
}

/** The record of an interrupted scan from its stored text; anything that is no scan is no record. */
export function parseInterruptedScan(text: string | null): InterruptedScan | null {
	if (text === null) {
		return null
	}
	try {
		const record = JSON.parse(text) as Partial<InterruptedScan> | null
		if (record === null || typeof record.path !== 'string' || typeof record.cursor !== 'string' || !Array.isArray(record.sidecars) || !record.sidecars.every(isSidecar)) {
			return null
		}
		return { path: record.path, cursor: record.cursor, sidecars: record.sidecars }
	} catch {
		return null
	}
}
