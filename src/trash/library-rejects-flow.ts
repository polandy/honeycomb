// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Flag } from '../logic/decision.ts'
import type { QueuedPicture } from '../logic/delete-queue.ts'
import type { RejectFolder, RejectPicture, RejectScope } from '../logic/library-rejects.ts'

import { computed, ref, shallowRef } from 'vue'
import { chooseFolders, confirmsTyped, foldersInScope, needsTypedConfirm, pictureKey, queuedPictures, rejectSummary } from '../logic/library-rejects.ts'
import { t } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'

/** The server kept a member of a rescued picture as it was, so the rescue did not happen. */
class RescueSkippedError extends Error {}

/** The endpoints the flow calls: the rejects listing and the flag save. */
export interface LibraryRejectsApi {
	readonly list: (root: string, folder: string, subfolders: boolean) => Promise<{ folders: RejectFolder[], truncated: boolean }>
	readonly saveFlags: (items: readonly RescueFlag[]) => Promise<{ readonly skipped: readonly unknown[] }>
}

/** One member's flag as a rescue saves it, database only. */
export interface RescueFlag {
	readonly fileId: number
	readonly flag: Flag
	readonly keepRaw: boolean
}

/** What the page hands the flow: its error toast and the background job that moves the pictures (DELETE-005.23). */
export interface LibraryRejectsOptions {
	readonly toastError: (message: string) => void
	readonly startDelete: (pictures: QueuedPicture[], names: ReadonlyMap<number, string>) => void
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
export type RejectsStep = 'closed' | 'loading' | 'failed' | 'scope' | 'review' | 'summary'

/** The last path segment, as the dialog names a folder. */
function baseName(path: string): string {
	return path.slice(path.lastIndexOf('/') + 1)
}

/** The flow of *Delete rejected…* on the *Library* screen: scope, reject review and summary, then the background job (DELETE-005). */
export function useLibraryRejects(api: LibraryRejectsApi, options: LibraryRejectsOptions) {
	const step = ref<RejectsStep>('closed')
	const scope = ref<RejectScope>('level')
	const includeShared = ref(false)
	const onlyDone = ref(false)
	const truncated = ref(false)
	const rescued = ref<Set<number>>(new Set())
	const saving = ref(false)
	const typed = ref('')
	const opened = shallowRef<RejectsStart | null>(null)
	const folders = shallowRef<RejectFolder[]>([])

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

	/** Hands the chosen pictures to the background job and closes; the run goes on in the strip (DELETE-005.11, .23). */
	function move(): void {
		const chosen = choice.value.chosen
		const names = new Map(chosen.flatMap((folder) => folder.pictures.flatMap((picture) => [...picture.members, ...picture.sidecars])).map((file) => [file.fileId, file.name]))
		options.startDelete(queuedPictures(chosen, rescued.value), names)
		close()
	}

	/** The failed pictures listed afresh for *Try again*; one no longer rejected is left out (DELETE-005.29). */
	async function relist(failed: readonly QueuedPicture[]): Promise<QueuedPicture[]> {
		const roots = opened.value?.roots ?? []
		const wanted = new Set(failed.flatMap((picture) => picture.files.map(({ fileId }) => fileId)))
		const listings = await Promise.all(roots.map((root) => api.list(root, '', true)))
		return queuedPictures(listings.flatMap((listing) => listing.folders), new Set()).filter((picture) => picture.files.some(({ fileId }) => wanted.has(fileId)))
	}

	/** Closes the dialog. */
	function close(): void {
		step.value = 'closed'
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
		opened,
		choice,
		sharedFolders,
		readOnlyFolders,
		notDonePhotos,
		summary,
		typedNeeded,
		canMove,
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
		relist,
		close,
	}
}

/** The flow as the dialog and the *Library* screen hold it. */
export type LibraryRejectsFlow = ReturnType<typeof useLibraryRejects>
