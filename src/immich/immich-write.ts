// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision } from '../logic/decision.ts'
import type { ImmichImageSize } from '../logic/immich-asset.ts'
import type { ImmichConnection } from '../logic/immich-connections.ts'
import type { AdoptedRating, CheckedAsset, RatingChoice, RejectAs, SharedChoice, WriteCandidate, WritePlan, WriteResult, WrittenState } from '../logic/immich-write-plan.ts'
import type { WriteCheck, WriteRequest, WriteTally } from '../logic/immich-write-run.ts'
import type { SendProgress } from '../logic/request-chunks.ts'

import { computed, shallowRef, watch } from 'vue'
import { errorCodeOf } from '../api/core.ts'
import { pendingCount } from '../logic/immich-write-pending.ts'
import { planWrite } from '../logic/immich-write-plan.ts'
import { checkPending, runWrite, writeRequests, writeTally } from '../logic/immich-write-run.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'

/** What *Write to Immich* asks of the server (IMMICH-004). */
export interface ImmichWriteApi {
	candidates: (connectionId: string) => Promise<WriteCandidate[]>
	check: (connectionId: string, assetIds: readonly string[]) => Promise<WriteCheck>
	write: (connectionId: string, requests: readonly WriteRequest[]) => Promise<WriteResult[]>
	imageUrl: (connectionId: string, assetId: string, size: ImmichImageSize, version: string) => string
}

/** Where the dialog is: closed, checking, Immich not answering, ready, writing or showing the result. */
export type WriteStep
	= | { readonly kind: 'closed' }
		| { readonly kind: 'checking', readonly progress: SendProgress | null }
		| { readonly kind: 'down' }
		| { readonly kind: 'ready' }
		| { readonly kind: 'writing', readonly progress: SendProgress }
		| { readonly kind: 'finished', readonly tally: WriteTally }

const CLOSED: WriteStep = { kind: 'closed' }
// The error of a result whose request met Immich's 403, the key lacking the scope.
const SCOPE_ERROR = 'scope'

/** *Write to Immich* on the opened connection: the pending count, the check, the plan the dialog shows, the write and its result (IMMICH-004.25, .26, .27); `decided` is the cull's decisions by asset id, `adopt` shows the ratings kept from Immich once written (IMMICH-004.29), `wrote` hands over what was written (IMMICH-004.32), `trashed` what was moved to the Immich trash (IMMICH-004.33). */
export function useImmichWrite(api: ImmichWriteApi, connection: () => ImmichConnection | null, decided: () => ReadonlyMap<string, Decision>, adopt: (ratings: readonly AdoptedRating[]) => void = () => undefined, wrote: (written: ReadonlyMap<string, WrittenState>) => void = () => undefined, trashed: (connectionId: string, states: ReadonlyMap<string, WrittenState>) => void = () => undefined, originalsProtected: () => boolean = () => false) {
	const step = shallowRef<WriteStep>(CLOSED)
	const candidates = shallowRef<readonly WriteCandidate[]>([])
	const checks = shallowRef<ReadonlyMap<string, CheckedAsset>>(new Map())
	const rejectAs = shallowRef<RejectAs>('trash')
	const canDelete = shallowRef(true)
	// The connections whose key met Immich's 403 on a trash, so the next open disables it (IMMICH-004.12).
	const refused = new Set<string>()
	const ratingChoices = shallowRef<ReadonlyMap<string, RatingChoice>>(new Map())
	const sharedChoices = shallowRef<ReadonlyMap<string, SharedChoice>>(new Map())
	const picksAsFavorites = computed(() => connection()?.picksAsFavorites ?? false)
	// Each open and close starts a new run, so an answer of a closed dialog changes nothing.
	let run = 0
	const counted = shallowRef<readonly WriteCandidate[] | null>(null)
	// The cull forgets its decisions when the filters change, so the count keeps each one made since.
	const decidedSince = shallowRef<ReadonlyMap<string, Decision>>(new Map())
	let countedOf: string | null = null
	let counting = 0
	watch(decided, (now) => (decidedSince.value = new Map([...decidedSince.value, ...now])), { flush: 'sync' })
	const pending = computed(() => counted.value === null ? null : pendingCount(counted.value, decidedSince.value))

	const plan = computed<WritePlan | null>(() => step.value.kind === 'ready'
		? planWrite(candidates.value, checks.value, { rejectAs: rejectAs.value, picksAsFavorites: picksAsFavorites.value, canDelete: canDelete.value, originalsProtected: originalsProtected() }, { rating: ratingChoices.value, shared: sharedChoices.value })
		: null)

	/** Opens the dialog and checks the pending candidates with Immich (IMMICH-004.23). */
	async function open() {
		const id = connection()?.id
		if (id === undefined || step.value.kind === 'checking' || step.value.kind === 'writing') {
			return
		}
		const mine = ++run
		step.value = { kind: 'checking', progress: null }
		ratingChoices.value = new Map()
		sharedChoices.value = new Map()
		const counts = startCount(id)
		try {
			const loaded = await api.candidates(id)
			countLoaded(loaded, counts)
			let deletes = !refused.has(id)
			const checkBlock = async (assetIds: readonly string[]) => {
				const answer = await api.check(id, assetIds)
				deletes &&= answer.canDelete
				return answer.assets
			}
			const answered = await checkPending(loaded, checkBlock, (progress) => mine === run && (step.value = { kind: 'checking', progress }))
			if (mine === run) {
				canDelete.value = deletes
				candidates.value = loaded
				checks.value = answered
				step.value = { kind: 'ready' }
			}
		} catch (error) {
			logger.error('Could not check the changes with Immich', { error })
			if (mine === run) {
				step.value = { kind: 'down' }
			}
		}
	}

	/** Writes the plan block by block and shows the result (IMMICH-004.24, .26). */
	async function write() {
		const id = connection()?.id
		const planned = plan.value
		if (id === undefined || planned === null || planned.counts.assets === 0) {
			return
		}
		const mine = ++run
		step.value = { kind: 'writing', progress: { done: 0, total: planned.changes.length + planned.done.length } }
		const { results, failure } = await runWrite(planned, checks.value, (requests) => api.write(id, requests), (progress) => (step.value = { kind: 'writing', progress }), errorCodeOf)
		if (failure !== null) {
			logger.error('Could not write every change to Immich', { error: failure.error })
		}
		if (mine === run) {
			step.value = { kind: 'finished', tally: writeTally(results) }
		}
		noteRefusedTrash(id, planned, results)
		adoptWritten(planned.adopted, results)
		handWritten(id, planned, results)
		fireAndLog(refreshPending(), 'Could not count the changes not written to Immich')
	}

	/** Remembers the connection when a trash met Immich's 403, the key lacking `asset.delete` (IMMICH-004.12). */
	function noteRefusedTrash(id: string, planned: WritePlan, results: readonly WriteResult[]) {
		const trashed = new Set(planned.changes.filter((change) => change.trash === true).map(({ assetId }) => assetId))
		if (results.some(({ assetId, state, error }) => state === 'failed' && error === SCOPE_ERROR && trashed.has(assetId))) {
			refused.add(id)
		}
	}

	/** Takes the written ratings kept from Immich into the count's decisions and hands them to the cull (IMMICH-004.29). */
	function adoptWritten(adopted: readonly AdoptedRating[], results: readonly WriteResult[]) {
		const written = new Set(results.filter(({ state }) => state === 'written').map(({ assetId }) => assetId))
		const ratings = adopted.filter(({ assetId }) => written.has(assetId))
		if (ratings.length === 0) {
			return
		}
		const since = new Map(decidedSince.value)
		for (const { assetId, rating } of ratings) {
			const decision = since.get(assetId)
			if (decision !== undefined) {
				since.set(assetId, { ...decision, rating })
			}
		}
		decidedSince.value = since
		adopt(ratings)
	}

	/** Hands the cull the flag and rating written for each written asset and the rating Immich holds after (IMMICH-004.32), and the undo the trashed ones (IMMICH-004.33). */
	function handWritten(id: string, planned: WritePlan, results: readonly WriteResult[]) {
		const written = new Set(results.filter(({ state }) => state === 'written').map(({ assetId }) => assetId))
		const adopted = new Map(planned.adopted.map(({ assetId, rating }) => [assetId, rating]))
		const immichRatings = new Map(writeRequests(planned, checks.value).map(({ assetId, immichRating }) => [assetId, immichRating]))
		const states = new Map<string, WrittenState>()
		for (const { assetId, decision } of candidates.value) {
			if (written.has(assetId)) {
				states.set(assetId, { flag: decision.flag, rating: adopted.get(assetId) ?? decision.rating, immichRating: immichRatings.get(assetId) ?? null })
			}
		}
		if (states.size > 0) {
			wrote(states)
		}
		const trashes = planned.changes.filter((change) => change.trash === true && states.has(change.assetId))
		if (trashes.length > 0) {
			trashed(id, new Map(trashes.map(({ assetId }) => [assetId, states.get(assetId)!])))
		}
	}

	/** Takes in the rejects the undo restored unflagged, as the server saved them, and counts again (IMMICH-004.33, .34). */
	function restored(states: ReadonlyMap<string, WrittenState>) {
		const since = new Map(decidedSince.value)
		for (const [assetId] of states) {
			const decision = since.get(assetId)
			if (decision?.flag === 'rejected') {
				since.set(assetId, { ...decision, flag: 'unflagged' })
			}
		}
		decidedSince.value = since
		fireAndLog(refreshPending(), 'Could not count the changes not written to Immich')
	}

	/** Loads the candidates of the opened connection and counts the pending ones (IMMICH-004.27). */
	async function refreshPending() {
		const id = connection()?.id ?? null
		const mine = startCount(id)
		if (id === null) {
			return
		}
		try {
			countLoaded(await api.candidates(id), mine)
		} catch (error) {
			logger.error('Could not count the changes not written to Immich', { error })
			countLoaded(null, mine)
		}
	}

	/** Starts a count of the connection's candidates; another connection starts over without the count or the decisions. */
	function startCount(id: string | null): number {
		if (id !== countedOf) {
			countedOf = id
			counted.value = null
			decidedSince.value = new Map()
		}
		return ++counting
	}

	/** Counts from loaded candidates, unless a newer count started since. */
	function countLoaded(loaded: readonly WriteCandidate[] | null, mine: number) {
		if (mine === counting) {
			counted.value = loaded
		}
	}

	/** Closes the dialog, unless it is writing. */
	function close() {
		if (step.value.kind !== 'writing') {
			run += 1
			step.value = CLOSED
		}
	}

	/** Chooses what the rejects become (IMMICH-004.3). */
	function chooseRejectAs(choice: RejectAs) {
		rejectAs.value = choice
	}

	/** Resolves a rating changed in Immich (IMMICH-004.7). */
	function chooseRating(assetId: string, choice: RatingChoice) {
		ratingChoices.value = new Map([...ratingChoices.value, [assetId, choice]])
	}

	/** Resolves a reject in a shared album (IMMICH-004.8). */
	function chooseShared(assetId: string, choice: SharedChoice) {
		sharedChoices.value = new Map([...sharedChoices.value, [assetId, choice]])
	}

	/** The thumbnail of a checked asset, versioned by Immich's `updatedAt`. */
	function thumbnailUrl(assetId: string): string {
		return api.imageUrl(connection()?.id ?? '', assetId, 'thumbnail', checks.value.get(assetId)?.updatedAt ?? '')
	}

	return { step, plan, pending, picksAsFavorites, ratingChoices, sharedChoices, open, write, close, chooseRejectAs, chooseRating, chooseShared, thumbnailUrl, refreshPending, restored }
}

/** The *Write to Immich* state the dialog shows. */
export type ImmichWrite = ReturnType<typeof useImmichWrite>
