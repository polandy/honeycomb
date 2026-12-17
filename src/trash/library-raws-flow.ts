// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { QueuedPicture } from '../logic/delete-queue.ts'
import type { DecisionFlow } from '../logic/fresh-check.ts'
import type { RawFolder, RawPicture } from '../logic/library-raws.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { FreshCheckResult } from '../shared/fresh-check-run.ts'
import type { RejectsStart, RescueFlag } from './library-rejects-flow.ts'

import { computed, ref, shallowRef } from 'vue'
import { jpegSidecarOf, RAWS_FLOW } from '../logic/fresh-check.ts'
import { chooseRawFolders, confirmsRemove, keepsRaw, listingPictures, needsTypedRemove, queuedRaw, rawFoldersInScope, RAWS_SCOPE, rawSummary } from '../logic/library-raws.ts'
import { logger } from '../shared/logger.ts'
import { keepRawNotSavedText, keepRawsFailedText, rawsSkippedText } from './raws-text.ts'

/** The server kept a member of the picture as it was, so its Keep RAW did not change. */
class KeepRawSkippedError extends Error {}

/** The endpoints the flow calls: the RAWs listing, the flag save and *Keep all RAWs*. */
export interface LibraryRawsApi {
	readonly list: (root: string, folder: string, subfolders: boolean) => Promise<{ folders: RawFolder[], truncated: boolean }>
	readonly saveFlags: (items: readonly RescueFlag[]) => Promise<{ readonly skipped: readonly unknown[] }>
	readonly keepRaws: (fileId: number) => Promise<unknown>
}

/** What the page hands the flow: its toasts, the fresh check that seeds a JPEG sidecar, the background job and the list's reload. */
export interface LibraryRawsOptions {
	readonly toastError: (message: string) => void
	readonly check: (pictures: readonly Picture<ListingEntry>[], flow: DecisionFlow) => Promise<FreshCheckResult>
	readonly startDelete: (pictures: QueuedPicture[], names: ReadonlyMap<number, string>) => void
	readonly refresh: () => void
}

/** The steps of the dialog (DELETE-006). */
export const RAWS_STEP = { closed: 'closed', loading: 'loading', failed: 'failed', scope: 'scope', table: 'table', review: 'review', summary: 'summary' } as const

/** One step of `RAWS_STEP`. */
export type RawsStep = typeof RAWS_STEP[keyof typeof RAWS_STEP]

/** The flow of *RAWs…* and *Remove RAWs…* on the *Library* screen: scope, folder table, review and summary, then the background job (DELETE-006). */
export function useLibraryRaws(api: LibraryRawsApi, options: LibraryRawsOptions) {
	const step = ref<RawsStep>(RAWS_STEP.closed)
	const scope = ref<RejectsStart['scope']>(RAWS_SCOPE.level)
	const includeShared = ref(false)
	const unchecked = ref<Set<number>>(new Set())
	const toggled = ref<Map<number, boolean>>(new Map())
	const reviewing = ref<number | null>(null)
	const single = ref(false)
	const truncated = ref(false)
	const busy = ref(false)
	const typed = ref('')
	const opened = shallowRef<RejectsStart | null>(null)
	const folders = shallowRef<RawFolder[]>([])

	const place = (which: RejectsStart['scope']) => which === RAWS_SCOPE.folder ? opened.value?.folder ?? null : opened.value?.level ?? null
	const inScope = (which: RejectsStart['scope']) => rawFoldersInScope(folders.value, which, place(which)?.path ?? null)
	const choice = computed(() => chooseRawFolders(inScope(scope.value), includeShared.value, unchecked.value))
	/** Every folder of the scope for the table, with why it cannot be chosen: read-only, or shared while not included (DELETE-006.7). */
	const table = computed(() => inScope(scope.value).map((folder) => ({ folder, why: chooseRawFolders([folder], includeShared.value, new Set()).left[0]?.why ?? null })))
	const reviewed = computed(() => folders.value.find((folder) => folder.fileId === reviewing.value) ?? null)
	const taken = computed(() => (single.value ? (reviewed.value === null ? [] : [reviewed.value]) : choice.value.chosen))
	const summary = computed(() => rawSummary(taken.value, toggled.value))
	const typedNeeded = computed(() => !single.value && needsTypedRemove(scope.value, summary.value.photos))
	const canRemove = computed(() => !busy.value && summary.value.photos > 0 && (!typedNeeded.value || confirmsRemove(typed.value)))

	/** Lists the RAWs to decide of every root once; the scopes filter on the client (ADR 0115). */
	async function load(): Promise<void> {
		const start = opened.value
		if (start === null) {
			return
		}
		step.value = RAWS_STEP.loading
		try {
			const listings = await Promise.all(start.roots.map((root) => api.list(root, '', true)))
			folders.value = listings.flatMap((listing) => listing.folders)
			truncated.value = listings.some((listing) => listing.truncated)
			const row = single.value ? folders.value.find((folder) => folder.path === start.folder?.path) ?? null : null
			reviewing.value = row?.fileId ?? null
			step.value = single.value ? (row === null ? RAWS_STEP.failed : RAWS_STEP.review) : RAWS_STEP.scope
		} catch (error) {
			logger.error('Could not list the RAWs to decide', { error })
			step.value = RAWS_STEP.failed
		}
	}

	/** Opens the flow: a row's *RAWs…* at its review, the card's *Remove RAWs…* at the scope step. */
	async function start(at: RejectsStart): Promise<void> {
		opened.value = at
		scope.value = at.scope
		single.value = at.scope === RAWS_SCOPE.folder && at.folder !== null
		includeShared.value = false
		unchecked.value = new Set()
		toggled.value = new Map()
		reviewing.value = null
		typed.value = ''
		await load()
	}

	/** Toggles *Keep RAW* on the pair by saving both members with their flag (DELETE-006.8). */
	async function toggleKeepRaw(picture: RawPicture): Promise<void> {
		const keep = !keepsRaw(picture, toggled.value)
		busy.value = true
		try {
			const answer = await api.saveFlags([picture.raw, picture.rendered].map(({ fileId }) => ({ fileId, flag: picture.flag, keepRaw: keep })))
			if (answer.skipped.length > 0) {
				throw new KeepRawSkippedError(`The server skipped ${answer.skipped.length} members of the Keep RAW`)
			}
			toggled.value = new Map(toggled.value).set(picture.raw.fileId, keep)
		} catch (error) {
			logger.error('Could not save Keep RAW', { error })
			options.toastError(keepRawNotSavedText(keep))
		} finally {
			busy.value = false
		}
	}

	/** Keeps every RAW of the reviewed folder on its done mark, so it leaves *RAWs to decide* (DELETE-006.10). */
	async function keepAll(): Promise<void> {
		const folder = reviewed.value
		if (folder === null) {
			return
		}
		busy.value = true
		try {
			await api.keepRaws(folder.fileId)
			close()
			options.refresh()
		} catch (error) {
			logger.error('Could not keep the RAWs of the folder', { error })
			options.toastError(keepRawsFailedText())
		} finally {
			busy.value = false
		}
	}

	/** Seeds the JPEG sidecars the RAW sidecars hold the values of, hands the RAWs to the background job and closes (DELETE-006.11, DELETE-003.12). */
	async function remove(): Promise<void> {
		if (!canRemove.value) {
			return
		}
		busy.value = true
		try {
			const pictures = taken.value.flatMap((folder) => listingPictures(folder, folder.pictures.filter((picture) => !keepsRaw(picture, toggled.value))).map((picture) => ({ picture, folder: folder.path })))
			const seeding = pictures.filter(({ picture }) => jpegSidecarOf(picture) !== null)
			const checked = seeding.length === 0 ? { passed: [], skipped: [] } : await options.check(seeding.map(({ picture }) => picture), RAWS_FLOW)
			const folderOf = new Map(pictures.map(({ picture, folder }) => [picture.raw?.fileId ?? 0, folder]))
			const queued = [
				...pictures.filter(({ picture }) => jpegSidecarOf(picture) === null).map(({ picture, folder }) => queuedRaw(picture, folder)),
				...checked.passed.map((picture) => queuedRaw(picture, folderOf.get(picture.raw?.fileId ?? 0) ?? picture.folder)),
			].filter((each) => each !== null)
			const names = new Map(taken.value.flatMap((folder) => folder.pictures.flatMap((picture) => [picture.raw, ...picture.sidecars])).map((file) => [file.fileId, file.name]))
			if (queued.length > 0) {
				options.startDelete(queued, names)
			}
			if (checked.skipped.length > 0) {
				options.toastError(rawsSkippedText(checked.skipped.length))
			}
			close()
		} finally {
			busy.value = false
		}
	}

	/** Closes the dialog. */
	function close(): void {
		step.value = RAWS_STEP.closed
	}

	return {
		step,
		scope,
		includeShared,
		unchecked,
		toggled,
		single,
		truncated,
		busy,
		typed,
		opened,
		choice,
		table,
		reviewed,
		summary,
		typedNeeded,
		canRemove,
		scopePhotos: (which: RejectsStart['scope']) => rawSummary(chooseRawFolders(inScope(which), includeShared.value, new Set()).chosen, toggled.value).photos,
		hasPlace: (which: RejectsStart['scope']) => which === RAWS_SCOPE.library || place(which) !== null,
		chooseScope: (which: RejectsStart['scope']) => {
			scope.value = which
		},
		setIncludeShared: (on: boolean) => {
			includeShared.value = on
		},
		toggleFolder: (fileId: number) => {
			const next = new Set(unchecked.value)
			if (!next.delete(fileId)) {
				next.add(fileId)
			}
			unchecked.value = next
		},
		setTyped: (text: string) => {
			typed.value = text
		},
		start,
		retry: load,
		toggleKeepRaw,
		keepAll,
		review: (fileId: number) => {
			reviewing.value = fileId
			step.value = RAWS_STEP.review
		},
		toTable: () => {
			step.value = RAWS_STEP.table
		},
		toSummary: () => {
			typed.value = ''
			step.value = RAWS_STEP.summary
		},
		back: () => {
			step.value = step.value === RAWS_STEP.table ? RAWS_STEP.scope : RAWS_STEP.table
		},
		remove,
		close,
	}
}

/** The flow as the dialog and the *Library* screen hold it. */
export type LibraryRawsFlow = ReturnType<typeof useLibraryRaws>
