// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyEnd } from './immich-copy-queue.ts'
import type { RemovalItem, RemovalReason, RemovalRun, RestoreResult } from './immich-remove-queue.ts'

import { blockOf, REMOVAL_FAILED, REMOVAL_REASONS, removalEnd, REMOVED, RESTORED, withItems } from './immich-remove-queue.ts'

/** The ends of a restore. */
export const RESTORE_DONE = 'done'
const RESTORE_PARTIAL = 'partial'

/** Whether the run's last stage was a restore: a picture is back, or could not come back. */
export function isRestore(run: RemovalRun): boolean {
	return run.restoring === true || run.items.some(({ state, reason }) => state === RESTORED || (state === REMOVED && reason !== null))
}

/** The counts of a restore: the pictures it is to take back, those tried and those back. */
export function restoreProgress(run: RemovalRun) {
	const count = (state: RemovalItem['state']) => run.items.filter((item) => item.state === state).length
	const [removed, restored] = [count(REMOVED), count(RESTORED)]
	const failed = run.items.filter(({ state, reason }) => state === REMOVED && reason !== null).length
	return { total: removed + restored, settled: restored + failed, restored }
}

/** The run with a restore started, the reasons of an earlier one gone. */
export function startRestore(run: RemovalRun): RemovalRun {
	return { stopping: false, restoring: true, items: run.items.map((item) => (item.state === REMOVED ? { ...item, reason: null } : item)) }
}

/** The removed pictures in whole blocks of at most 100 asset ids. */
export function restoreBlocks(run: RemovalRun): RemovalItem[][] {
	const blocks: RemovalItem[][] = []
	let left = run.items.filter(({ state }) => state === REMOVED)
	while (left.length > 0) {
		const block = blockOf(left)
		blocks.push(block)
		left = left.slice(block.length)
	}
	return blocks
}

/** The run with the server's answer: a picture is back only when every asset of it is, else it stays removed with the first reason (IMMICH-009.23). */
export function answerRestore(run: RemovalRun, keys: readonly string[], results: readonly RestoreResult[]): RemovalRun {
	const byId = new Map(results.map((result) => [result.assetId, result]))
	return withItems(run, keys, (item) => {
		const left = item.assetIds.map((id) => byId.get(id)).filter((answer) => answer?.state !== RESTORED)
		return left.length === 0 ? { ...item, state: RESTORED, reason: null } : { ...item, reason: REMOVAL_REASONS.find((reason) => reason === left[0]?.reason) ?? REMOVAL_FAILED }
	})
}

/** The run with the block still in Immich's trash for the reason. */
export function failRestore(run: RemovalRun, keys: readonly string[], reason: RemovalReason): RemovalRun {
	return withItems(run, keys, (item) => ({ ...item, reason }))
}

/** The run once its restore ended. */
export function settleRestore(run: RemovalRun): RemovalRun {
	return { items: run.items, stopping: false }
}

/** How a settled run ended: a restore done when nothing is left in the trash, failed when nothing came back, else partial; another run as its removal did. */
export function runEnd(run: RemovalRun): CopyEnd {
	if (!isRestore(run)) {
		return removalEnd(run)
	}
	const { total, restored } = restoreProgress(run)
	return restored === total ? RESTORE_DONE : restored > 0 ? RESTORE_PARTIAL : REMOVAL_FAILED
}
