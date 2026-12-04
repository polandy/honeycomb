// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AssetChange, CheckedAsset, WriteCandidate, WritePlan, WriteResult, WrittenState } from './immich-write-plan.ts'
import type { SendProgress } from './request-chunks.ts'

import { isPending, WRITE_BLOCK } from './immich-write-plan.ts'
import { sendInChunks } from './request-chunks.ts'

/** One asset's change as `write` takes it, with the rating Immich holds afterwards, for a rating kept from Immich its `updatedAt`, and whether a restore unflags a reject (IMMICH-004.19, .29, .34). */
export interface WriteRequest extends AssetChange {
	readonly immichRating: number | null
	readonly keptUpdatedAt?: string
	readonly unflag?: true
}

/** One block's answer of `write/check`: Immich's state of each held asset and whether the key may trash (IMMICH-004.18, .30). */
export interface WriteCheck {
	readonly assets: CheckedAsset[]
	readonly canDelete: boolean
}

/** Why a failed asset was not written, as the dialog names it (IMMICH-004.31). */
export type FailureReason = 'unreachable' | 'key' | 'scope' | 'busy' | 'gone' | 'refused'

/** A failed asset and why it failed. */
export interface WriteFailure {
	readonly assetId: string
	readonly reason: FailureReason
}

/** The counts of a write's results and the failed assets, offered again next time (IMMICH-004.10, .31). */
export interface WriteTally {
	readonly written: number
	readonly skipped: number
	readonly failed: number
	readonly failures: WriteFailure[]
}

/** The reason of each server error code; any other code is Immich refusing the change. */
const REASONS: Readonly<Record<string, FailureReason>> = { unreachable: 'unreachable', busy: 'busy', refused: 'key', key: 'key', scope: 'scope', 'unknown-asset': 'gone', rejected: 'refused' }

/** The write's result per asset and the error of the request that stopped it, if any. */
export interface WriteRun {
	readonly results: WriteResult[]
	readonly failure: { readonly error: unknown } | null
}

/** One asset per request item, so the chunks are blocks of `WRITE_BLOCK` assets. */
const BLOCK_LIMITS = { pictures: WRITE_BLOCK, files: WRITE_BLOCK }

/** Immich's state of the pending candidates, checked block by block; a failed block throws its error (IMMICH-004.23). */
export async function checkPending(
	candidates: readonly WriteCandidate[],
	check: (assetIds: readonly string[]) => Promise<CheckedAsset[]>,
	progress: (step: SendProgress) => void,
): Promise<Map<string, CheckedAsset>> {
	const pending = candidates.filter(isPending).map(({ assetId }) => [assetId])
	const { answers, failure } = await sendInChunks(
		pending,
		async (block) => [await check(block.flat())],
		(done) => progress({ done, total: pending.length }),
		BLOCK_LIMITS,
	)
	if (failure !== null) {
		throw failure.error
	}
	return new Map(answers.flat().map((asset) => [asset.assetId, asset]))
}

/** The plan's changes and done assets as `write` takes them; skipped and gone assets send nothing (IMMICH-004.24, .29). */
export function writeRequests(plan: WritePlan, checks: ReadonlyMap<string, CheckedAsset>): WriteRequest[] {
	const held = (assetId: string) => checks.get(assetId)?.rating || null
	const adopted = new Set(plan.adopted.map(({ assetId }) => assetId))
	const kept = (assetId: string) => (adopted.has(assetId) ? { keptUpdatedAt: checks.get(assetId)!.updatedAt } : {})
	return [
		...plan.changes.map((change) => ({ ...change, immichRating: change.rating === undefined ? held(change.assetId) : change.rating, ...kept(change.assetId) })),
		...plan.done.map((assetId) => ({ assetId, immichRating: held(assetId), ...kept(assetId) })),
	]
}

/** The restores that take a trash back, each unflagging its reject, with the rating Immich held after the trash (IMMICH-004.33). */
export function restoreRequests(trashed: ReadonlyMap<string, WrittenState>): WriteRequest[] {
	return [...trashed].map(([assetId, { immichRating }]) => ({ assetId, restore: true, unflag: true, immichRating }))
}

/** Sends the requests block by block; once a block's request fails, it and the unsent ones fail with its error code, or as unreachable without one (IMMICH-004.24, .31). */
export async function sendWrites(
	requests: readonly WriteRequest[],
	write: (requests: readonly WriteRequest[]) => Promise<WriteResult[]>,
	progress: (step: SendProgress) => void,
	errorCode: (error: unknown) => string | null = () => null,
): Promise<WriteRun> {
	const { answers, unanswered, unsent, failure } = await sendInChunks(
		requests.map((request) => [request]),
		async (block) => [await write(block.flat())],
		(done) => progress({ done, total: requests.length }),
		BLOCK_LIMITS,
	)
	const failed = [...unanswered, ...unsent].flat().map(({ assetId }): WriteResult => ({ assetId, state: 'failed', error: errorCode(failure?.error) ?? 'unreachable' }))
	return { results: [...answers.flat(), ...failed], failure }
}

/** Writes the plan block by block, its skipped assets as skipped (IMMICH-004.24, .31). */
export async function runWrite(
	plan: WritePlan,
	checks: ReadonlyMap<string, CheckedAsset>,
	write: (requests: readonly WriteRequest[]) => Promise<WriteResult[]>,
	progress: (step: SendProgress) => void,
	errorCode: (error: unknown) => string | null = () => null,
): Promise<WriteRun> {
	const { results, failure } = await sendWrites(writeRequests(plan, checks), write, progress, errorCode)
	return { results: [...results, ...plan.skipped.map((assetId): WriteResult => ({ assetId, state: 'skipped' }))], failure }
}

/** The block a progress step is in and how many there are, for *block 2 of 3* (IMMICH-004.25). */
export function writeBlockOf({ done, total }: SendProgress): { readonly block: number, readonly blocks: number } {
	const blocks = Math.max(1, Math.ceil(total / WRITE_BLOCK))
	return { block: Math.min(blocks, Math.floor(done / WRITE_BLOCK) + 1), blocks }
}

/** The counts of the write's results and why each failed asset failed (IMMICH-004.10, .31). */
export function writeTally(results: readonly WriteResult[]): WriteTally {
	const of = (state: WriteResult['state']) => results.filter((result) => result.state === state)
	const failures = of('failed').map(({ assetId, error }): WriteFailure => ({ assetId, reason: REASONS[error ?? ''] ?? 'refused' }))
	return { written: of('written').length, skipped: of('skipped').length, failed: failures.length, failures }
}
