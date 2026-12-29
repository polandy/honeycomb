// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyEnd, CopyQueue } from './immich-copy-queue.ts'

/** The most asset ids one removal request names (IMMICH-009.7). */
export const REMOVAL_BLOCK = 100

/** Where one picture of a removal is; `notRemoved` is what Stop left, `restored` is back from Immich's trash. */
export type RemovalState = 'waiting' | 'removing' | 'removed' | 'kept' | 'notRemoved' | 'restored'

/** The state of a picture in Immich's trash; with a reason, a restore could not take it back (IMMICH-009.23). */
export const REMOVED = 'removed'
/** The reason of a picture no other reason fits, and the end of a run that did nothing. */
export const REMOVAL_FAILED = 'failed'
/** The state of a picture back from Immich's trash. */
export const RESTORED = 'restored'

/** Why a picture stays in Immich: the server's reasons, a request without answer, or another failure. */
export type RemovalReason = 'notCopied' | 'changed' | 'missing' | 'gone' | 'noAnswer' | 'scope' | 'failed'

/** One picture of a removal: every asset of it leaves Immich together or none does. */
export interface RemovalItem {
	readonly key: string
	readonly label: string
	readonly assetIds: readonly string[]
	readonly state: RemovalState
	readonly reason: RemovalReason | null
}

/** A removal run: its pictures and whether Stop was asked. */
export interface RemovalRun {
	readonly items: readonly RemovalItem[]
	readonly stopping: boolean
	/** Set from *Restore in Immich* on, until a removal goes on (IMMICH-009.23). */
	readonly restoring?: boolean
}

/** What the server answered for one asset (IMMICH-009). */
export interface RemovalResult {
	readonly assetId: string
	readonly state: 'removed' | 'kept'
	readonly reason?: string
}

/** What the server answered for one asset of a restore (IMMICH-009.22). */
export interface RestoreResult {
	readonly assetId: string
	readonly state: 'restored' | 'removed'
	readonly reason?: string
}

export const REMOVAL_REASONS: readonly RemovalReason[] = ['notCopied', 'changed', 'missing', 'gone', 'noAnswer', 'scope', 'failed']

/** The pictures of a copy run that may leave Immich: the verified and the identical ones only, never a skipped, failed or not copied one (IMMICH-009.10). */
export function removablePictures(queue: CopyQueue): Omit<RemovalItem, 'state' | 'reason'>[] {
	return queue.items
		.filter(({ state }) => state === 'verified' || state === 'identical')
		.map(({ key, label, members }) => ({ key, label, assetIds: members.map(({ assetId }) => assetId) }))
}

/** A new removal with every picture waiting. */
export function createRemoval(pictures: readonly Omit<RemovalItem, 'state' | 'reason'>[]): RemovalRun {
	return { items: pictures.map((picture) => ({ ...picture, state: 'waiting', reason: null })), stopping: false }
}

/** The next block: waiting pictures in order, whole, at most 100 asset ids; none once Stop was asked (IMMICH-009.7). */
export function nextBlock(run: RemovalRun): RemovalItem[] {
	if (run.stopping) {
		return []
	}
	return blockOf(run.items.filter(({ state }) => state === 'waiting'))
}

/** The first of the pictures, whole, at most 100 asset ids. */
export function blockOf(items: readonly RemovalItem[]): RemovalItem[] {
	const block: RemovalItem[] = []
	let assets = 0
	for (const item of items) {
		if (block.length > 0 && assets + item.assetIds.length > REMOVAL_BLOCK) {
			break
		}
		block.push(item)
		assets += item.assetIds.length
	}
	return block
}

/** The block's asset ids, each once. */
export function blockAssetIds(block: readonly Pick<RemovalItem, 'assetIds'>[]): string[] {
	return [...new Set(block.flatMap(({ assetIds }) => assetIds))]
}

/** The run with the block in flight. */
export function markRemoving(run: RemovalRun, keys: readonly string[]): RemovalRun {
	return withItems(run, keys, (item) => ({ ...item, state: 'removing' }))
}

/** The run with the server's answer: a picture is removed only when every asset of it is, else it stays with the first reason (IMMICH-009.9). */
export function answerBlock(run: RemovalRun, keys: readonly string[], results: readonly RemovalResult[]): RemovalRun {
	const byId = new Map(results.map((result) => [result.assetId, result]))
	return withItems(run, keys, (item) => {
		const answers = item.assetIds.map((id) => byId.get(id))
		if (answers.every((answer) => answer?.state === REMOVED)) {
			return { ...item, state: REMOVED, reason: null }
		}
		const kept = answers.find((answer) => answer?.state !== REMOVED)
		return { ...item, state: 'kept', reason: REMOVAL_REASONS.find((reason) => reason === kept?.reason) ?? REMOVAL_FAILED }
	})
}

/** The run with the block kept in Immich for the reason, as for a request without answer (IMMICH-009.12). */
export function failBlock(run: RemovalRun, keys: readonly string[], reason: RemovalReason): RemovalRun {
	return withItems(run, keys, (item) => ({ ...item, state: 'kept', reason }))
}

/** The run asked to stop: the block in flight finishes, no other starts. */
export function stopRemoval(run: RemovalRun): RemovalRun {
	return { ...run, stopping: true }
}

/** The run at its end: what Stop left waiting is not removed. */
export function settleRemoval(run: RemovalRun): RemovalRun {
	return { ...run, items: run.items.map((item) => (item.state === 'waiting' || item.state === 'removing' ? { ...item, state: 'notRemoved' } : item)) }
}

/** The run with the pictures in the states waiting again, for *Try again* or *Remove the rest*; the restored ones stay back in Immich (IMMICH-009.15). */
export function requeueRemoval(run: RemovalRun, states: readonly RemovalState[]): RemovalRun {
	return { ...run, stopping: false, restoring: false, items: run.items.map((item) => (states.includes(item.state) ? { ...item, state: 'waiting', reason: null } : item)) }
}

/** The run as a reload finds it: a block in flight is waiting again, as the server answers a removed picture without a second call (IMMICH-009.13, .14). */
export function reloadedRemoval(run: RemovalRun): RemovalRun {
	return { ...run, stopping: false, items: run.items.map((item) => (item.state === 'removing' ? { ...item, state: 'waiting' } : item)) }
}

/** The counts the strip and the panel show; a photo a restore took back is not among them. */
export function removalProgress(run: RemovalRun) {
	const count = (states: readonly RemovalState[]) => run.items.filter(({ state }) => states.includes(state)).length
	return {
		total: run.items.filter(({ state }) => state !== RESTORED).length,
		settled: count([REMOVED, 'kept']),
		removed: count([REMOVED]),
		kept: count(['kept']),
		notRemoved: count(['notRemoved', 'waiting']),
	}
}

/** How a settled removal ended: failed when none left and some stayed, stopped when Stop left some, partial when some stayed, else done (APP-005). */
export function removalEnd(run: RemovalRun): CopyEnd {
	const progress = removalProgress(run)
	if (progress.kept > 0 && progress.removed === 0) {
		return REMOVAL_FAILED
	}
	if (progress.notRemoved > 0) {
		return 'stopped'
	}
	return progress.kept > 0 ? 'partial' : 'done'
}

/** The run with the pictures of the keys changed. */
export function withItems(run: RemovalRun, keys: readonly string[], change: (item: RemovalItem) => RemovalItem): RemovalRun {
	return { ...run, items: run.items.map((item) => (keys.includes(item.key) ? change(item) : item)) }
}
