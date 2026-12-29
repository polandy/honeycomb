// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ConflictChoice } from './immich-copy-plan.ts'
import type { RemovalRun } from './immich-remove-queue.ts'

/** How a copy run ended, the four ends of the feedback concept (APP-005.4). */
export type CopyEnd = 'done' | 'partial' | 'stopped' | 'failed'

/** Where one picture of a copy run is (IMMICH-008.21); `identical` is in Nextcloud already and counts as verified. */
export type CopyItemState = 'waiting' | 'copying' | 'verified' | 'identical' | 'skipped' | 'failed' | 'notCopied'

/** Why a picture was not copied: the server's reasons, a sidecar that could not follow the copy (IMMICH-008.29), a request without answer, or another failure. */
export type CopyReason = 'gone' | 'noAnswer' | 'checksum' | 'size' | 'noSpace' | 'noPermission' | 'name' | 'sidecar' | 'failed'

/** One picture of the run: what the copy request sends, how it shows, and where it is. */
export interface CopyItem {
	readonly key: string
	/** The original names, `DSCF1234.RAF + DSCF1234.JPG`. */
	readonly label: string
	readonly folder: string
	readonly name: string
	readonly members: readonly { readonly assetId: string, readonly extension: string }[]
	readonly sidecar: { readonly extension: string, readonly bytes: string } | null
	readonly conflict: ConflictChoice
	/** Whether an earlier copy at another path counts while it holds (IMMICH-008.32). */
	readonly before?: boolean
	readonly bytes: number
	readonly state: CopyItemState
	readonly reason: CopyReason | null
	/** Where it landed, below the target, once verified or found identical. */
	readonly path: string | null
}

/** A copy run: its id, connection and target, its pictures, whether Stop was asked, and its removal from Immich (IMMICH-009). */
export interface CopyQueue {
	readonly runId: string
	readonly connectionId: string
	readonly target: string
	readonly items: readonly CopyItem[]
	readonly stopping: boolean
	/** The removal from Immich once confirmed, else null. */
	readonly removal: RemovalRun | null
	/** Whether the user chose *Keep in Immich* (IMMICH-009.6). */
	readonly kept: boolean
	/** Whether *Restore in Immich* took the run's photos back (IMMICH-009.22). */
	readonly restored?: boolean
}

/** What the copy endpoint answered for one picture (IMMICH-008.12). */
export interface CopyAnswer {
	readonly status: 'verified' | 'identical' | 'skipped' | 'failed'
	readonly folder: string
	readonly files: readonly string[]
	readonly reason?: string
	/** The placed file whose sidecar is still to be written; the copy is not recorded before it is there (IMMICH-008.28). */
	readonly awaitsSidecar?: number
	/** The sidecar a broken write cut short, which the awaited one replaces (IMMICH-008.29). */
	readonly replacesSidecar?: { readonly fileId: number, readonly etag: string, readonly size: number }
}

/** The answer for a picture whose files are in Nextcloud already. */
export const IDENTICAL = 'identical'
/** The reason of a picture placed without the sidecar that should have followed it (IMMICH-008.29). */
export const NO_SIDECAR = 'sidecar'
/** The state of a picture that was not copied, and the server's answer for it. */
export const PICTURE_FAILED = 'failed'
const WAITING = 'waiting'
const VERIFIED = 'verified'
const IN_FLIGHT = 'copying'

/** Every reason a picture may fail for. */
export const COPY_REASONS: readonly CopyReason[] = ['gone', 'noAnswer', 'checksum', 'size', 'noSpace', 'noPermission', 'name', NO_SIDECAR, 'failed']
const DONE: readonly CopyItemState[] = ['verified', 'identical', 'skipped']

/** A new run with every picture waiting. */
export function createCopyQueue(runId: string, connectionId: string, target: string, items: readonly Omit<CopyItem, 'state' | 'reason' | 'path'>[]): CopyQueue {
	return { runId, connectionId, target, items: items.map((item) => ({ ...item, state: 'waiting', reason: null, path: null })), stopping: false, removal: null, kept: false }
}

/** The next waiting picture beside those in flight, none once Stop was asked; one whose folder this run found or placed nothing in yet waits for another such one, as each creates the folders it needs and removes them when it fails (IMMICH-008.31). */
export function nextItem(queue: CopyQueue): CopyItem | null {
	if (queue.stopping) {
		return null
	}
	const settled = new Set(queue.items.filter(({ state, before }) => state === VERIFIED || (state === IDENTICAL && before !== true)).map(({ folder }) => folder))
	const isCreating = queue.items.some(({ state, folder }) => state === IN_FLIGHT && !settled.has(folder))
	return queue.items.find(({ state, folder }) => state === WAITING && !(isCreating && !settled.has(folder))) ?? null
}

/** The queue with the picture in flight. */
export function markCopying(queue: CopyQueue, key: string): CopyQueue {
	return withItem(queue, key, (item) => ({ ...item, state: 'copying' }))
}

/** The queue with the picture's answer; a failed answer keeps its reason, an unknown reason is `failed`. */
export function answerItem(queue: CopyQueue, key: string, answer: CopyAnswer): CopyQueue {
	return withItem(queue, key, (item) => ({
		...item,
		state: answer.status,
		reason: answer.status === 'failed' ? COPY_REASONS.find((reason) => reason === answer.reason) ?? 'failed' : null,
		path: answer.status === 'verified' || answer.status === 'identical' ? [answer.folder, answer.files[0] ?? ''].filter((part) => part !== '').join('/') : null,
	}))
}

/** The queue with the picture failed for the reason, as for a request without answer. */
export function failItem(queue: CopyQueue, key: string, reason: CopyReason): CopyQueue {
	return withItem(queue, key, (item) => ({ ...item, state: 'failed', reason }))
}

/** The queue asked to stop: the pictures in flight finish, no other starts (IMMICH-008.21). */
export function stopQueue(queue: CopyQueue): CopyQueue {
	return { ...queue, stopping: true }
}

/** The queue at its end: what Stop left waiting is not copied. */
export function settleQueue(queue: CopyQueue): CopyQueue {
	return { ...queue, items: queue.items.map((item) => (item.state === 'waiting' || item.state === 'copying' ? { ...item, state: 'notCopied' } : item)) }
}

/** The queue with the pictures in the states waiting again, for *Try again* or *Copy the rest* (IMMICH-008.22). */
export function requeue(queue: CopyQueue, states: readonly CopyItemState[]): CopyQueue {
	return { ...queue, stopping: false, items: queue.items.map((item) => (states.includes(item.state) ? { ...item, state: 'waiting', reason: null } : item)) }
}

/** The queue as a reload finds it: a picture in flight is waiting again, as the server's identical check makes its copy safe to repeat (IMMICH-008.23). */
export function reloadedQueue(queue: CopyQueue): CopyQueue {
	return { ...queue, stopping: false, items: queue.items.map((item) => (item.state === 'copying' ? { ...item, state: 'waiting' } : item)) }
}

/** The counts the strip and the panel show. */
export function copyProgress(queue: CopyQueue) {
	const count = (states: readonly CopyItemState[]) => queue.items.filter(({ state }) => states.includes(state)).length
	const settled = queue.items.filter(({ state }) => DONE.includes(state) || state === 'failed')
	return {
		total: queue.items.length,
		settled: settled.length,
		verified: count(['verified', 'identical']),
		copied: count(['verified']),
		identical: count(['identical']),
		skipped: count(['skipped']),
		failed: count(['failed']),
		notCopied: count(['notCopied', 'waiting']),
		bytesDone: settled.filter(({ state }) => state === VERIFIED).reduce((sum, { bytes }) => sum + bytes, 0),
		bytesTotal: queue.items.reduce((sum, { bytes }) => sum + bytes, 0),
	}
}

/** How many pictures were placed without the sidecar that should have followed (IMMICH-008.29). */
export function withoutSidecar(queue: CopyQueue): number {
	return queue.items.filter(({ state, reason }) => state === PICTURE_FAILED && reason === NO_SIDECAR).length
}

/** How a settled run ended: failed when nothing was verified and something failed, stopped when pictures were left, partial when some failed, else done (APP-005). */
export function copyEnd(queue: CopyQueue): CopyEnd {
	const progress = copyProgress(queue)
	if (progress.failed > 0 && progress.verified === 0 && progress.skipped === 0) {
		return 'failed'
	}
	if (progress.notCopied > 0) {
		return 'stopped'
	}
	return progress.failed > 0 ? 'partial' : 'done'
}

/** The queue with one picture changed. */
function withItem(queue: CopyQueue, key: string, change: (item: CopyItem) => CopyItem): CopyQueue {
	return { ...queue, items: queue.items.map((item) => (item.key === key ? change(item) : item)) }
}
