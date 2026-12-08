// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Flag } from '../logic/decision.ts'
import type { RejectFile, RejectFolder, RejectPicture, RejectScope } from '../logic/library-rejects.ts'
import type { SendProgress } from '../logic/request-chunks.ts'
import type { TrashExpectation, TrashRequestFile, TrashResponseFile } from '../logic/trash-report.ts'
import type { ToastAction } from '../shared/toast.ts'
import type { LibraryDeleteOutcome } from './library-delete-run.ts'

import { computed, ref, shallowRef } from 'vue'
import { chooseFolders, confirmsTyped, foldersInScope, needsTypedConfirm, pictureKey, rejectsRequest, rejectSummary, restoredCount, restoreRequest } from '../logic/library-rejects.ts'
import { CHUNK_LIMITS, sendInChunks } from '../logic/request-chunks.ts'
import { isUnkeptFailure, serverFailure } from '../logic/trash-report.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'
import { MOVED, runLibraryDelete, STAYED } from './library-delete-run.ts'
import { movedToastText, restoredText, restoreReason } from './rejects-text.ts'
import { failureReason, unkeptReason } from './trash-text.ts'

const RESTORED = 'restored'

/** The server kept a member of a rescued picture as it was, so the rescue did not happen. */
class RescueSkippedError extends Error {}

/** The endpoints the flow calls: the rejects listing, the trash, the restore and the flag save. */
export interface LibraryRejectsApi {
	readonly list: (root: string, folder: string, subfolders: boolean) => Promise<{ folders: RejectFolder[], truncated: boolean }>
	readonly trash: (chunk: readonly (readonly TrashRequestFile[])[], expect: TrashExpectation) => Promise<TrashResponseFile[][]>
	readonly restore: (pictures: readonly (readonly number[])[]) => Promise<{ fileId: number, result: string }[][]>
	readonly saveFlags: (items: readonly RescueFlag[]) => Promise<{ readonly skipped: readonly unknown[] }>
}

/** One member's flag as a rescue saves it, database only. */
export interface RescueFlag {
	readonly fileId: number
	readonly flag: Flag
	readonly keepRaw: boolean
}

/** What the page hands the flow: its toasts, the reload of the folder list and the *Delete for good* setting. */
export interface LibraryRejectsOptions {
	readonly toast: (message: string, action?: ToastAction | null, offer?: ToastAction, details?: readonly string[]) => void
	readonly toastError: (message: string) => void
	readonly refresh: () => Promise<void>
	readonly permanentDelete: () => boolean
}

/** A folder as the scope step names it. */
export interface RejectsPlace {
	readonly path: string
	readonly name: string
}

/** Where the flow opens: the scope chosen first, the row's folder, the shown level and the library's roots. */
export interface RejectsStart {
	readonly scope: RejectScope
	readonly folder: RejectsPlace | null
	readonly level: RejectsPlace | null
	readonly roots: readonly string[]
}

/** The steps of the dialog (DELETE-005). */
export type RejectsStep = 'closed' | 'loading' | 'failed' | 'scope' | 'review' | 'summary' | 'running' | 'permanent' | 'result'

/** A file named with why it did not move or come back. */
export interface NamedReason {
	readonly name: string
	readonly reason: string
}

/** What the result step shows (DELETE-005.15). */
export interface RejectsResult {
	readonly moved: number
	readonly files: number
	readonly bytes: number
	readonly stayed: number
	readonly notMoved: number
	readonly stopped: boolean
	readonly failed: boolean
	readonly problems: NamedReason[]
}

/** The last path segment, as the dialog names a folder. */
function baseName(path: string): string {
	return path.slice(path.lastIndexOf('/') + 1)
}

/** Every file of the listing by its id. */
function filesById(folders: readonly RejectFolder[]): Map<number, RejectFile> {
	return new Map(folders.flatMap((folder) => folder.pictures.flatMap((picture) => [...picture.members, ...picture.sidecars])).map((file) => [file.fileId, file]))
}

/** The flow of *Delete rejected…* on the *Library* screen: scope, reject review, summary, run, result and restore (DELETE-005). */
export function useLibraryRejects(api: LibraryRejectsApi, options: LibraryRejectsOptions) {
	const step = ref<RejectsStep>('closed')
	const scope = ref<RejectScope>('level')
	const includeShared = ref(false)
	const onlyDone = ref(false)
	const truncated = ref(false)
	const rescued = ref<Set<number>>(new Set())
	const saving = ref(false)
	const typed = ref('')
	const stopping = ref(false)
	const progress = ref<SendProgress | null>(null)
	const opened = shallowRef<RejectsStart | null>(null)
	const folders = shallowRef<RejectFolder[]>([])
	const runs = shallowRef<LibraryDeleteOutcome[]>([])

	const place = (which: RejectScope) => which === 'folder' ? opened.value?.folder ?? null : opened.value?.level ?? null
	const inScope = (which: RejectScope) => foldersInScope(folders.value, which, place(which)?.path ?? null)
	const choose = (which: RejectScope, done: boolean) => chooseFolders(inScope(which), { includeShared: includeShared.value, onlyDone: done })
	const photosOf = (chosen: readonly RejectFolder[]) => chosen.reduce((sum, folder) => sum + folder.pictures.length, 0)

	const choice = computed(() => choose(scope.value, onlyDone.value))
	const sharedFolders = computed(() => inScope(scope.value).filter((folder) => folder.shared).map((folder) => baseName(folder.path)))
	const readOnlyFolders = computed(() => inScope(scope.value).filter((folder) => !folder.writable).map((folder) => baseName(folder.path)))
	const notDonePhotos = computed(() => photosOf(choose(scope.value, false).chosen.filter((folder) => !folder.done)))
	const summary = computed(() => rejectSummary(choice.value.chosen, rescued.value))
	const typedNeeded = computed(() => needsTypedConfirm(scope.value, summary.value.photos))
	const canMove = computed(() => summary.value.photos > 0 && (!typedNeeded.value || confirmsTyped(typed.value)))
	const files = computed(() => filesById(folders.value))
	const answers = computed(() => runs.value.flatMap((run) => run.answers))
	const unkept = computed<NamedReason[]>(() => {
		const latest = new Map(answers.value.flat().map((file) => [file.fileId, file.result]))
		return (runs.value.at(-1)?.unkept ?? []).flatMap((fileId) => {
			const result = latest.get(fileId)
			return result !== undefined && isUnkeptFailure(result) ? [{ name: nameOf(fileId), reason: unkeptReason(result) }] : []
		})
	})
	const result = computed<RejectsResult>(() => {
		const latest = new Map(answers.value.flat().map((file) => [file.fileId, file.result]))
		const moved = [...latest].filter(([, outcome]) => MOVED.has(outcome)).map(([fileId]) => fileId)
		const last = runs.value[0]
		return {
			moved: runs.value.reduce((sum, run) => sum + run.moved, 0),
			files: moved.length,
			bytes: moved.reduce((sum, fileId) => sum + (files.value.get(fileId)?.size ?? 0), 0),
			stayed: runs.value.reduce((sum, run) => sum + run.stayed, 0),
			notMoved: last?.notMoved ?? 0,
			stopped: last?.stopped ?? false,
			failed: runs.value.some((run) => run.error !== null),
			problems: [...latest].filter(([, outcome]) => !MOVED.has(outcome) && !STAYED.has(outcome)).map(([fileId, outcome]) => ({ name: nameOf(fileId), reason: failureReason(serverFailure(outcome)) })),
		}
	})

	/**
	 *
	 */
	function nameOf(fileId: number): string {
		return files.value.get(fileId)?.name ?? String(fileId)
	}

	/** Lists the rejects of every root once; the scopes filter on the client (ADR 0090). */
	async function load(): Promise<void> {
		const start = opened.value
		if (start === null) {
			return
		}
		step.value = 'loading'
		try {
			const listings = await Promise.all(start.roots.map((root) => api.list(root, '', true)))
			folders.value = listings.flatMap((listing) => listing.folders)
			truncated.value = listings.some((listing) => listing.truncated)
			step.value = 'scope'
		} catch (error) {
			logger.error('Could not list the rejected photos', { error })
			step.value = 'failed'
		}
	}

	/** Opens the flow at the scope step. */
	async function start(at: RejectsStart): Promise<void> {
		opened.value = at
		scope.value = at.scope
		includeShared.value = false
		onlyDone.value = false
		rescued.value = new Set()
		typed.value = ''
		stopping.value = false
		progress.value = null
		runs.value = []
		await load()
	}

	/** Rescues a picture by saving its members unflagged, or rejects it again (DELETE-005.8). */
	async function toggleRescue(picture: RejectPicture): Promise<void> {
		const key = pictureKey(picture)
		const rescue = !rescued.value.has(key)
		saving.value = true
		try {
			const answer = await api.saveFlags(picture.members.map((member) => ({ fileId: member.fileId, flag: rescue ? 'unflagged' : 'rejected', keepRaw: false })))
			if (answer.skipped.length > 0) {
				throw new RescueSkippedError(`The server skipped ${answer.skipped.length} members of the rescue`)
			}
			const next = new Set(rescued.value)
			if (rescue) {
				next.add(key)
			} else {
				next.delete(key)
			}
			rescued.value = next
		} catch (error) {
			logger.error('Could not save the rescue', { error })
			options.toastError(rescue ? t('honeycomb', 'Could not save the photo; it stays rejected.') : t('honeycomb', 'Could not save the photo; it stays rescued.'))
		} finally {
			saving.value = false
		}
	}

	/** Sends the request and keeps its outcome for the result. */
	async function send(request: TrashRequestFile[][]): Promise<LibraryDeleteOutcome> {
		step.value = 'running'
		const outcome = await runLibraryDelete(request, {
			trash: api.trash,
			stopped: () => stopping.value,
			progress: (done, total) => {
				progress.value = { done, total }
			},
		})
		runs.value = [...runs.value, outcome]
		return outcome
	}

	/** Moves the chosen pictures to the trash bin, then asks about what the trash bin would not keep (DELETE-005.11, .14). */
	async function move(): Promise<void> {
		const outcome = await send(rejectsRequest(choice.value.chosen, rescued.value, new Set()))
		step.value = outcome.unkept.length > 0 && options.permanentDelete() ? 'permanent' : 'result'
	}

	/** Deletes for good the pictures holding a file the trash bin would not keep (ADR 0036). */
	async function confirmPermanent(): Promise<void> {
		const ids = new Set(runs.value.at(-1)?.unkept ?? [])
		const request = rejectsRequest(choice.value.chosen, rescued.value, ids).filter((picture) => picture.some((file) => ids.has(file.fileId)))
		await send(request)
		step.value = 'result'
	}

	/** Leaves what the trash bin would not keep in place. */
	function skipPermanent(): void {
		step.value = 'result'
	}

	/** Brings back what the run moved and toasts the photos that came back (DELETE-005.19). */
	async function restoreFrom(moved: readonly (readonly TrashResponseFile[])[]): Promise<void> {
		const sent = await sendInChunks(restoreRequest(moved), (chunk) => api.restore(chunk), () => {}, CHUNK_LIMITS)
		if (sent.failure !== null) {
			logger.error('Could not restore the rejected photos', { error: sent.failure.error })
			options.toastError(t('honeycomb', 'Could not restore the photos; they are still in the Nextcloud trash bin.'))
		} else {
			const details = sent.answers.flat().filter((file) => file.result !== RESTORED).map((file) => `${nameOf(file.fileId)}: ${restoreReason(file.result)}`)
			options.toast(restoredText(restoredCount(sent.answers)), null, undefined, details)
		}
		await options.refresh()
	}

	/** Closes the dialog. */
	function close(): void {
		step.value = 'closed'
	}

	/** Closes the result and toasts what moved, with *Restore* (DELETE-005.15). */
	async function done(): Promise<void> {
		const moved = answers.value
		const { moved: photos, bytes } = result.value
		close()
		if (photos > 0) {
			options.toast(movedToastText(photos, bytes), { label: t('honeycomb', 'Restore'), run: () => fireAndLog(restoreFrom(moved), 'Could not restore the rejected photos') })
		}
		await options.refresh()
	}

	/** *Restore N* in the result step. */
	async function restore(): Promise<void> {
		const moved = answers.value
		close()
		await restoreFrom(moved)
	}

	return {
		step,
		scope,
		includeShared,
		onlyDone,
		truncated,
		rescued,
		saving,
		typed,
		stopping,
		progress,
		opened,
		choice,
		sharedFolders,
		readOnlyFolders,
		notDonePhotos,
		summary,
		typedNeeded,
		canMove,
		unkept,
		result,
		scopePhotos: (which: RejectScope) => photosOf(choose(which, onlyDone.value).chosen),
		chooseScope: (which: RejectScope) => {
			scope.value = which
		},
		setIncludeShared: (on: boolean) => {
			includeShared.value = on
		},
		setOnlyDone: (on: boolean) => {
			onlyDone.value = on
		},
		setTyped: (text: string) => {
			typed.value = text
		},
		start,
		retry: load,
		toggleRescue,
		toReview: () => {
			step.value = 'review'
		},
		toSummary: () => {
			typed.value = ''
			step.value = 'summary'
		},
		back: () => {
			step.value = step.value === 'summary' ? 'review' : 'scope'
		},
		move,
		confirmPermanent,
		skipPermanent,
		stop: () => {
			stopping.value = true
		},
		close,
		done,
		restore,
	}
}

/** The flow as the dialog and the *Library* screen hold it. */
export type LibraryRejectsFlow = ReturnType<typeof useLibraryRejects>
