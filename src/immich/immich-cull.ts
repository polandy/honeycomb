// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DecisionMove } from '../cull/cull-core.ts'
import type { Decision } from '../logic/decision.ts'
import type { DecisionRow, ImmichEntry, ImmichSourceEntry } from '../logic/immich-asset.ts'
import type { ImmichCounts } from '../logic/immich-counts.ts'
import type { KnownOptions } from '../logic/immich-filter-choices.ts'
import type { StoredImmichFilters } from '../logic/immich-filter-storage.ts'
import type { Calendar, ImmichFilters, RequestFilters, TimeOption } from '../logic/immich-filters.ts'
import type { ListingAnchor } from '../logic/immich-paging.ts'
import type { AdoptedRating, WriteState, WrittenState } from '../logic/immich-write-plan.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { PictureSource } from '../logic/picture-source.ts'
import type { useToast } from '../shared/toast.ts'
import type { ImmichCullApi, ImmichShape } from './immich-picture-source.ts'

import { computed, readonly, ref, shallowRef } from 'vue'
import { immichFailureState, isRefusedRequest, isUnknownAlbum } from '../api/index.ts'
import { useCullCore } from '../cull/cull-core.ts'
import { imageMember } from '../logic/image-tiers.ts'
import { assetDecision, assetPicture, CLASSIFIED_KINDS, decisionRow } from '../logic/immich-asset.ts'
import { countsAfterDecision } from '../logic/immich-counts.ts'
import { changedImmichFilters, filterChoices, knownOptions, NOTHING_KNOWN } from '../logic/immich-filter-choices.ts'
import { readImmichFilters, storedImmichFilters } from '../logic/immich-filter-storage.ts'
import { countsRequest, defaultAlbumFilters, defaultImmichFilters, requestFilters, timeOptions } from '../logic/immich-filters.ts'
import { EMPTY_LIST, pageArrived, pageAsked, pageFailed, shownList, wantsNext, wantsPrevious } from '../logic/immich-paging.ts'
import { resumeFilters } from '../logic/immich-position.ts'
import { isPending } from '../logic/immich-write-plan.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'
import { immichPictureSource } from './immich-picture-source.ts'
import { useWrittenSince } from './immich-written.ts'

/** What the Immich cull is given: the server, the clock, the calendar, the toast and where the filters are kept. */
export interface ImmichCullContext {
	readonly api: ImmichCullApi
	readonly now: () => number
	readonly calendar: Calendar
	/** The day group's header of a time in Unix seconds. */
	readonly dayLabel: (seconds: number) => string
	readonly toast: Pick<ReturnType<typeof useToast>, 'show' | 'showError'>
	/** Keeps the filters of a connection's library, or of one album of it, for its next open (IMMICH-002.32, IMMICH-005.24). */
	readonly saveFilters: (connectionId: string, stored: StoredImmichFilters, albumId: string | null) => void
}

/** The cull of an Immich connection: the paged listing, its counts and the decisions (IMMICH-002, IMMICH-003). */
export function useImmichCull(context: ImmichCullContext) {
	const { api, now, calendar } = context
	const connectionId = ref<string | null>(null)
	// The open album, null for the library, and whether Immich no longer holds it (IMMICH-005.42).
	const album = ref<string | null>(null)
	const albumGone = ref(false)
	const filters = shallowRef<ImmichFilters>(defaultImmichFilters(now(), calendar))
	// The loaded pages; `list` shows them without the pictures the decisions last settled let the filters refuse.
	const loaded = shallowRef(EMPTY_LIST)
	const counts = shallowRef<ImmichCounts | null>(null)
	const settled = shallowRef<ReadonlyMap<string, Decision>>(new Map())
	// The time options the counts' periods line up with, and the device models of the last counts answer.
	const periodOptions = shallowRef<readonly TimeOption[]>(timeOptions(now(), calendar, filters.value.time))
	const known = shallowRef<KnownOptions>(NOTHING_KNOWN)
	let held = false
	const { writtenSince, wrote, forget: forgetWrites } = useWrittenSince()
	// Grid ids and pictures stay the same for an asset while the connection is open, so tiles keep their place.
	const ids = new Map<string, PictureId>()
	const entries = new Map<PictureId, ImmichEntry>()
	const shown = new Map<PictureId, Picture<ImmichSourceEntry>>()
	let request: RequestFilters = requestFilters(filters.value, now(), calendar)
	// The asset the first page starts at, for a resume (IMMICH-002.34).
	let from: ListingAnchor | null = null
	let generation = 0
	let source: PictureSource<ImmichShape> | null = null
	const core = useCullCore<DecisionRow>({
		storedOf: (id) => assetDecision(entries.get(id)!),
		rowOf: (id, decision) => decisionRow(entries.get(id)!, decision),
		keyOf: (row) => row.assetId,
		shown: moveCounts,
		toast: context.toast,
	})

	const list = computed(() => shownList(loaded.value, settled.value, filters.value))
	// The decisions made since the cull opened or its filters changed, by asset id, held or not (IMMICH-004.27).
	const decidedAssets = computed(() => new Map([...core.decided.value].map(([id, decision]) => [entries.get(id)!.assetId, decision])))
	const pictures = computed(() => list.value.entries.map(pictureOf))
	const activeFilters = computed(() => changedImmichFilters(filters.value, now(), calendar, defaults()))
	const filtersChanged = computed(() => activeFilters.value > 0)
	const choices = computed(() => filterChoices(filters.value, counts.value, periodOptions.value, known.value, now(), calendar))

	/** The picture of an entry, made once per asset. */
	function pictureOf(entry: ImmichEntry): Picture<ImmichSourceEntry> {
		const id = ids.get(entry.assetId) ?? ids.size + 1
		ids.set(entry.assetId, id)
		const picture = shown.get(id) ?? assetPicture(entry, id, context.dayLabel(entry.takenAt))
		shown.set(id, picture)
		entries.set(id, entry)
		return picture
	}

	/** The defaults of the open source: an album's over its whole time (IMMICH-005.24). */
	function defaults(): ImmichFilters {
		return album.value === null ? defaultImmichFilters(now(), calendar) : defaultAlbumFilters(now(), calendar)
	}

	/** Opens the connection, or one album of it, on its stored filters, the defaults for what is not stored (IMMICH-002.32, IMMICH-005.22). */
	function open(id: string, stored: unknown = null, albumId: string | null = null) {
		connectionId.value = id
		album.value = albumId
		albumGone.value = false
		source = immichPictureSource(api, id, albumId)
		core.open(source)
		ids.clear()
		entries.clear()
		shown.clear()
		held = false
		forgetWrites()
		known.value = NOTHING_KNOWN
		filters.value = readImmichFilters(stored, now(), calendar, defaults())
		restart()
	}

	/** Shows the listing under new filters from its start and keeps them for the connection (IMMICH-002.11, IMMICH-002.32). */
	function setFilters(next: ImmichFilters) {
		filters.value = next
		keep(next)
		restart()
	}

	/** Drops the chosen kinds that are not available and starts over, at a resume's asset while it is not listed; answers whether one was (IMMICH-006.8). */
	function dropUnavailable(): boolean {
		const kinds = new Set([...filters.value.kinds].filter((kind) => !known.value.unavailable.includes(kind)))
		if (kinds.size === filters.value.kinds.size) {
			return false
		}
		filters.value = { ...filters.value, kinds }
		keep(filters.value)
		restart(loaded.value.started ? null : from)
		return true
	}

	/** Keeps the filters of the open library or album for its next open. */
	function keep(next: ImmichFilters) {
		context.saveFilters(connectionId.value!, storedImmichFilters(next, now(), calendar), album.value)
	}

	/** Puts every filter back to its default (IMMICH-002.31). */
	function clearFilters() {
		setFilters(defaults())
	}

	/** Opens the listing at the asset, under the filters unless they would hide it (IMMICH-003.14). */
	function resumeFrom(anchor: ListingAnchor) {
		const next = resumeFilters(filters.value, anchor.takenAt, now(), calendar)
		if (next !== filters.value) {
			filters.value = next
			keep(next)
		}
		restart(anchor)
	}

	/** Drops what was loaded and asks the counts and the first page again, from the anchor if given; older answers are ignored. */
	function restart(anchor: ListingAnchor | null = null) {
		generation += 1
		from = anchor
		request = requestFilters(filters.value, now(), calendar)
		periodOptions.value = timeOptions(now(), calendar, filters.value.time)
		loaded.value = EMPTY_LIST
		counts.value = null
		core.clear()
		settled.value = new Map()
		fireAndLog(askCounts(), 'Could not ask the Immich counts')
		fireAndLog(askNext(), 'Could not ask the next Immich page')
	}

	/** Asks the counts of the filters and the time options (IMMICH-002.13). */
	async function askCounts() {
		const asked = generation
		try {
			const answer = await source!.counts(countsRequest(filters.value, periodOptions.value, now(), calendar))
			if (asked !== generation) {
				return
			}
			known.value = knownOptions(answer, periodOptions.value, known.value.devices)
			if (!dropUnavailable()) {
				counts.value = answer
			}
		} catch (error) {
			logger.error('Could not count the Immich uploads', { error })
		}
	}

	/** Asks the page after the loaded ones, and again at once while one adds nothing (IMMICH-002.8). */
	async function askNext() {
		const asked = generation
		const before = list.value.entries.length
		const cursor = loaded.value.started ? loaded.value.nextCursor : null
		loaded.value = pageAsked(loaded.value, 'next')
		try {
			const page = await source!.list({ filters: request, from }, cursor)
			if (asked !== generation) {
				return
			}
			loaded.value = pageArrived(loaded.value, 'next', page)
			if (list.value.entries.length === before && list.value.nextCursor !== null) {
				fireAndLog(askNext(), 'Could not ask the next Immich page')
			}
		} catch (error) {
			if (asked !== generation) {
				return
			}
			if (isRefusedRequest(error) && counts.value === null && [...filters.value.kinds].some((kind) => CLASSIFIED_KINDS.has(kind))) {
				// Without counts, as for a key that may not ask them, the refusal alone tells that the kinds are not classified.
				known.value = { ...known.value, unavailable: [...CLASSIFIED_KINDS] }
			}
			if (!dropUnavailable()) {
				loaded.value = pageFailed(loaded.value, 'next', immichFailureState(error))
				albumGone.value = album.value !== null && isUnknownAlbum(error)
				logger.error('Could not load an Immich page', { error })
			}
		}
	}

	/** Asks the next page when the last shown entry is within `ahead` of the last loaded one (IMMICH-002.6, IMMICH-002.9). */
	function loadNext(lastShown: number, ahead: number) {
		if (wantsNext(list.value, lastShown, ahead)) {
			fireAndLog(askNext(), 'Could not ask the next Immich page')
		}
	}

	/** Asks the page before the loaded ones, and again at once while one adds nothing (IMMICH-002.34). */
	async function askPrevious() {
		const asked = generation
		const before = list.value.entries.length
		const cursor = loaded.value.previousCursor
		loaded.value = pageAsked(loaded.value, 'previous')
		try {
			const page = await source!.list({ filters: request, from: null }, cursor)
			if (asked !== generation) {
				return
			}
			loaded.value = pageArrived(loaded.value, 'previous', page)
			if (list.value.entries.length === before && list.value.previousCursor !== null) {
				fireAndLog(askPrevious(), 'Could not ask the previous Immich page')
			}
		} catch (error) {
			if (asked === generation) {
				loaded.value = pageFailed(loaded.value, 'previous', immichFailureState(error))
				logger.error('Could not load an Immich page', { error })
			}
		}
	}

	/** Asks the newer page when the first shown entry comes near the first loaded one (IMMICH-002.34). */
	function loadPrevious(firstShown: number) {
		if (wantsPrevious(list.value, firstShown)) {
			fireAndLog(askPrevious(), 'Could not ask the previous Immich page')
		}
	}

	/** Asks each failed page again at its cursor (IMMICH-002.19). */
	function retry() {
		if (list.value.next === 'failed') {
			fireAndLog(askNext(), 'Could not ask the next Immich page')
		}
		if (list.value.previous === 'failed') {
			fireAndLog(askPrevious(), 'Could not ask the previous Immich page')
		}
	}

	/** Keeps the shown pictures while held, as the loupe does; on release hides those the decisions let the filters refuse (IMMICH-002.28). */
	function hold(on: boolean) {
		held = on
		settle()
	}

	/** Lets the filters see the decisions unless held, and asks the next page when none is left to show. */
	function settle() {
		if (held) {
			return
		}
		settled.value = decidedAssets.value
		if (list.value.entries.length === 0) {
			loadNext(-1, 1)
		}
	}

	/** The URL of a picture's image: the thumbnail for the grid's tiers, the preview above (IMMICH-002.16). */
	function imageUrl(fileId: PictureId, size: number): string {
		return source!.imageUrl(entries.get(fileId)!, size)
	}

	/** Shows the ratings kept from Immich on the loaded assets, already saved by the write (IMMICH-004.29). */
	function adopt(ratings: readonly AdoptedRating[]) {
		putLoaded(ratings.map(({ assetId, rating }) => [assetId, { rating }]))
	}

	/** Shows the rejects the undo restored unflagged, as the server saved them, and takes in what it wrote for each loaded one (IMMICH-004.33, .34). */
	function restored(states: ReadonlyMap<string, WrittenState>) {
		const written = new Map(states)
		const rejects = [...states].flatMap(([assetId, state]) => {
			const id = ids.get(assetId)
			const { flag, rating } = id === undefined ? { flag: state.flag, rating: state.rating } : core.decisionOf(shown.get(id)!)
			written.set(assetId, { ...state, flag: flag === 'rejected' ? 'unflagged' : flag, rating })
			return flag === 'rejected' ? [[assetId, { flag: 'unflagged' }] as const] : []
		})
		putLoaded(rejects)
		wrote(written)
	}

	/** Shows the changes on the loaded assets, with no save and no undo step. */
	function putLoaded(changes: readonly (readonly [string, Partial<Decision>])[]) {
		core.put(new Map(changes.flatMap(([assetId, change]) => {
			const id = ids.get(assetId)
			return id === undefined ? [] : [[id, { ...core.decisionOf(shown.get(id)!), ...change }] as const]
		})))
	}

	/** The state last written to Immich for the picture, `null` before its first write. */
	function writtenOf(picture: Picture<SourceEntry>): WrittenState | null {
		const { assetId, written } = entries.get(imageMember(picture).fileId)!
		return writtenSince.value.get(assetId) ?? written
	}

	/** Whether the picture's shown decision differs from what was last written to Immich (IMMICH-004.32). */
	function pendingOf(picture: Picture<SourceEntry>): boolean {
		return isPending({ decision: core.decisionOf(picture), written: writtenOf(picture) })
	}

	/** What the loupe says of the picture: pending, written, or nothing to write (IMMICH-004.44). */
	function writeStateOf(picture: Picture<SourceEntry>): WriteState {
		if (pendingOf(picture)) {
			return 'pending'
		}
		return writtenOf(picture) === null ? 'nothing' : 'written'
	}

	/** Drops the assets moved to Immich's trash from the loaded pages and asks the counts again (IMMICH-004.33). */
	function removeAssets(assetIds: ReadonlySet<string>) {
		loaded.value = { ...loaded.value, entries: loaded.value.entries.filter(({ assetId }) => !assetIds.has(assetId)) }
		fireAndLog(askCounts(), 'Could not ask the Immich counts')
	}

	/** Moves the counts along the shown decisions and lets the filters see them (IMMICH-002.15). */
	function moveCounts(moves: readonly DecisionMove[]) {
		const start = counts.value
		counts.value = start && moves.reduce((current, [before, after]) => countsAfterDecision(current, before, after, filters.value), start)
		settle()
	}

	return { connectionId: readonly(connectionId), album: readonly(album), albumGone: readonly(albumGone), filters, filtersChanged, activeFilters, choices, list, counts, pictures, open, resumeFrom, setFilters, clearFilters, loadNext, loadPrevious, retry, hold, decisionOf: core.decisionOf, decidedAssets, common: core.common, imageUrl, decide: core.decide, adopt, restored, pendingOf, writeStateOf, wrote, removeAssets, undo: core.undo, redo: core.redo }
}
