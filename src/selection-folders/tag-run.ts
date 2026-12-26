// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { SidecarFailure } from '../logic/sidecar-sync.ts'
import type { Tag, TagChange } from '../logic/tag.ts'
import type { RunState } from '../shared/feedback.ts'
import type { Job, JobRow } from '../shared/jobs.ts'
import type { TagLogItem, TagRun } from './selection-folders-api.ts'
import type { TagFailureReason } from './tag-actions.ts'
import type { FoundPictures, LookUpPictures } from './tag-pictures.ts'
import type { TagTarget } from './tag-plan.ts'

import { computed, ref, shallowRef } from 'vue'
import { pictureMembers } from '../logic/pairing.ts'
import { COUNTED_CHUNK_LIMITS } from '../logic/request-chunks.ts'
import { tagJobTitle, untagJobTitle } from './selection-folders-text.ts'
import { SKIPPED, TAG_FAILURE, TAGGED } from './tag-actions.ts'
import { handledPhotos, logKey, withoutRemoved, withRecorded } from './tag-log.ts'

type Pic = Picture<ListingEntry>

/** A file the run could not write. */
export interface TagFailure {
	readonly fileId: number
	readonly path: string
	readonly reason: TagFailureReason
}

/** What a run did: the photos done and each failure. */
export interface TagReport {
	readonly done: number
	readonly failed: readonly TagFailure[]
}

/** The server's run log calls the job needs. */
export interface TagRunApi {
	readonly start: (folderIds: readonly number[]) => Promise<TagRun>
	readonly log: (runId: string, items: readonly TagLogItem[]) => Promise<TagRun>
	readonly removed: (runId: string, fileIds: readonly number[], folderIds: readonly number[]) => Promise<TagRun>
}

/** What the job needs of the app: the run log, the pictures behind the targets and the tag writer. */
export interface TagRunDeps {
	readonly api: TagRunApi
	/** Starts a lookup of the listed picture of each target, by file id; one lookup lists a folder once. */
	readonly pictures: () => LookUpPictures
	readonly writable: (picture: Pic) => boolean
	readonly read: (pictures: readonly Pic[]) => Promise<{ readonly tagged: readonly { readonly picture: Pic, readonly tags: readonly Tag[] }[] }>
	readonly writeTags: (pictures: readonly Pic[], change: TagChange) => Promise<{ readonly written: number, readonly failed: readonly Pick<SidecarFailure, 'picture' | 'reason'>[] }>
}

const WINDOW = 100
/** Photos read, logged and written before the count rises again (SELFOLDERS-004.14). */
const COUNTED = COUNTED_CHUNK_LIMITS.pictures
const READ_ONLY: ReadonlySet<string> = new Set(['notPermitted', 'locked'])

/** The reason the user reads for a failed sidecar write. */
function reasonOf(reason: string): TagFailureReason {
	return reason === 'changed' ? 'changed' : READ_ONLY.has(reason) ? 'read-only' : TAG_FAILURE.UNSAVED
}

/** Whether trying the photo again can succeed; a photo that is gone needs a new scan. */
export const canRetry = (failure: TagFailure): boolean => failure.reason !== TAG_FAILURE.MISSING

/** A photo to write, its picture and the tags that change. */
interface Item {
	readonly target: TagTarget
	readonly picture: Pic
	readonly tags: readonly string[]
}

/** The tagging and tag-removal job of step 1: ten photos at a time, the log before each write (SELFOLDERS-004, ADR 0107). */
export function useTagRun(deps: TagRunDeps, onError: (error: unknown) => void) {
	const status = ref<'idle' | RunState>('idle')
	const mode = ref<'tag' | 'remove'>('tag')
	const run = shallowRef<TagRun | null>(null)
	const report = shallowRef<TagReport | null>(null)
	const total = ref(0)
	const done = ref(0)
	const failures = shallowRef<readonly TagFailure[]>([])
	/** The photos the last tagging could not tag; they stay while the next one runs. */
	const failedIds = shallowRef<readonly number[]>([])
	/** The photos of a group an error broke off, as `logKey`, until step 1 handles them; those an earlier press handled are not in it (SELFOLDERS-005.15). */
	const unreached = shallowRef<ReadonlySet<string>>(new Set())
	let stopRequested = false
	/** The last tagging reached every photo: nothing is left that a stop kept back. */
	let reachedAll = false
	let targets: readonly TagTarget[] = []

	/** The photos handled so far, the failed ones included, of all. */
	const place = computed(() => (status.value === 'idle' ? null : { done: done.value + failures.value.length, total: total.value }))
	const retryable = computed(() => mode.value === 'tag' && (report.value?.failed.some(canRetry) ?? false))

	/** Takes the log read from the server as the current one. */
	function load(next: TagRun | null) {
		run.value = next
	}

	/** Whether tags written for the folder are not all taken off: its tag is fixed (SELFOLDERS-004.8). */
	function written(folderId: number): boolean {
		return run.value?.entries.some((entry) => entry.folderId === folderId && entry.action === TAGGED && entry.removedAt === null) === true
	}

	/** Adds a photo that failed, named by where it lies now, else by where the scan saw it. */
	function fail(target: TagTarget, reason: TagFailureReason, picture: Pic | null = null) {
		const now = picture === null ? undefined : pictureMembers(picture).find((member) => member.fileId === target.fileId)
		failures.value = [...failures.value, { fileId: target.fileId, path: now?.path ?? target.path, reason }]
	}

	/** Resets the run to its first frame. */
	function begin(kind: 'tag' | 'remove', count: number, kept: number, stillFailed: readonly TagFailure[] = []) {
		stopRequested = false
		mode.value = kind
		status.value = 'running'
		total.value = count
		done.value = kept
		failures.value = stillFailed
		report.value = null
	}

	/** Ends the job; after an error it failed when nothing was written, else it is partial. `tried` are the failures of photos it reached. */
	function end(state: 'done' | 'stopped' | 'error', tried: readonly TagFailure[] = failures.value) {
		report.value = { done: done.value, failed: failures.value }
		if (mode.value === 'tag') {
			failedIds.value = tried.map((failure) => failure.fileId)
		}
		if (state === 'error') {
			status.value = done.value === 0 ? 'failed' : 'partial'
		} else {
			status.value = state === 'done' && failures.value.length > 0 ? 'partial' : state
		}
	}

	/** The photos of the group that can be written; every other one fails at once. */
	function usable(group: readonly TagTarget[], found: FoundPictures) {
		const ready: Item[] = []
		for (const target of group) {
			const picture = found.get(target.fileId)
			if (picture === undefined) {
				// A gone photo the scan no longer names holds no tag and leaves nothing to report.
				if (target.path !== '') {
					fail(target, TAG_FAILURE.MISSING)
				}
			} else if (picture === null) {
				fail(target, TAG_FAILURE.UNLISTED)
			} else if (!deps.writable(picture)) {
				fail(target, TAG_FAILURE.READ_ONLY, picture)
			} else {
				ready.push({ target, picture, tags: target.tags })
			}
		}
		return ready
	}

	/** Writes the changes grouped by tag set; answers the photos that were written. */
	async function write(items: readonly Item[], change: (tags: readonly string[]) => TagChange): Promise<TagTarget[]> {
		const groups = new Map<string, Item[]>()
		for (const item of items) {
			groups.set(item.tags.join('\n'), [...(groups.get(item.tags.join('\n')) ?? []), item])
		}
		const succeeded: TagTarget[] = []
		for (const group of groups.values()) {
			const tags = group[0]!.tags
			const failed = tags.length === 0 ? [] : (await deps.writeTags(group.map((item) => item.picture), change(tags))).failed
			const reasons = new Map(failed.map((failure) => [failure.picture, reasonOf(failure.reason)]))
			for (const item of group) {
				const reason = reasons.get(item.picture)
				if (reason === undefined) {
					succeeded.push(item.target)
				} else {
					fail(item.target, reason, item.picture)
				}
			}
		}
		return succeeded
	}

	/** Tags the photos of a group that miss a tag, and logs the others as left as they were, once each. */
	async function tagGroup(runId: string, group: readonly TagTarget[], found: FoundPictures) {
		const ready = usable(group, found)
		const held = new Map((await deps.read(ready.map((item) => item.picture))).tagged.map((one) => [one.picture, new Set<string>(one.tags)]))
		const needed = ready.map((item) => ({ ...item, tags: item.tags.filter((tag) => !held.get(item.picture)?.has(tag)) })).filter((item) => item.tags.length > 0)
		const writing = new Set(needed.map((item) => item.target))
		const handled = handledPhotos(run.value)
		const skipped = group.filter((target) => !writing.has(target) && !handled.has(logKey(target.folderId, target.fileId)))
		const rows: TagLogItem[] = [
			...needed.map(({ target, tags }) => ({ folderId: target.folderId, fileId: target.fileId, tags })),
			...skipped.map(({ folderId, fileId, tags }) => ({ folderId, fileId, tags, action: SKIPPED })),
		]
		if (rows.length > 0) {
			run.value = withRecorded(run.value, await deps.api.log(runId, rows))
		}
		const written = await write(needed, (tags) => ({ added: tags, removed: [] }))
		done.value += ready.length - needed.length + written.length
	}

	/** Takes the tags of a group off and marks its entries removed, those of a gone photo too. */
	async function removeGroup(runId: string, group: readonly TagTarget[], found: FoundPictures, folderIds: readonly number[]) {
		const gone = group.filter((target) => !found.has(target.fileId))
		const succeeded = await write(usable(group, found), (tags) => ({ added: [], removed: tags }))
		const off = [...succeeded, ...gone].map((target) => target.fileId)
		if (off.length > 0) {
			run.value = withoutRemoved(run.value, await deps.api.removed(runId, off, folderIds))
		}
		done.value += succeeded.length + gone.filter((target) => target.path === '').length
	}

	/** Handles the list group by group until its end, a stop or an error; answers whether every photo was reached. */
	async function walk(list: readonly TagTarget[], handle: (group: readonly TagTarget[], found: FoundPictures) => Promise<void>): Promise<boolean> {
		let at = 0
		let lookUp = deps.pictures()
		try {
			while (at < list.length && !stopRequested) {
				if (at % WINDOW === 0) {
					lookUp = deps.pictures()
				}
				const group = list.slice(at, at + COUNTED)
				await handle(group, await lookUp(group))
				at += group.length
			}
		} catch (error) {
			onError(error)
			const tried = failures.value
			const failed = new Set(tried.map((failure) => failure.fileId))
			list.slice(at).filter((target) => !failed.has(target.fileId)).forEach((target) => fail(target, TAG_FAILURE.UNSAVED))
			end('error', tried)
			return true
		}
		return at >= list.length
	}

	/** Tags the list in the run and ends the job, unless an error ended it. */
	async function tagAll(runId: string, list: readonly TagTarget[], restReached: boolean) {
		reachedAll = await walk(list, async (group, found) => {
			const handled = handledPhotos(run.value)
			const keys = group.map((target) => logKey(target.folderId, target.fileId))
			unreached.value = new Set([...unreached.value, ...keys.filter((key) => !handled.has(key))])
			await tagGroup(runId, group, found)
			unreached.value = new Set([...unreached.value].filter((key) => !keys.includes(key)))
		}) && restReached
		if (report.value === null) {
			end(reachedAll ? 'done' : 'stopped')
		}
	}

	/** Tags the targets in a new run over the folders. */
	async function start(list: readonly TagTarget[], folderIds: readonly number[]) {
		begin('tag', list.length, 0)
		targets = list
		try {
			run.value = withRecorded(run.value, await deps.api.start(folderIds))
		} catch (error) {
			onError(error)
			status.value = 'failed'
			return
		}
		await tagAll(run.value.runId, list, true)
	}

	/** Tries the photos that failed again in the same run, but none that is gone. */
	async function retryFailed() {
		const failed = report.value?.failed ?? []
		const again = new Set(failed.filter(canRetry).map((failure) => failure.fileId))
		const retry = targets.filter((target) => again.has(target.fileId))
		const runId = run.value?.runId
		if (runId === undefined || retry.length === 0) {
			return
		}
		begin('tag', targets.length, done.value, failed.filter((failure) => !canRetry(failure)))
		await tagAll(runId, retry, reachedAll)
	}

	/** Takes the logged tags of the folders off the photos and marks their entries removed (SELFOLDERS-004.7). */
	async function remove(runId: string, list: readonly TagTarget[], folderIds: readonly number[]) {
		begin('remove', list.length, 0)
		const reached = await walk(list, (group, found) => removeGroup(runId, group, found, folderIds))
		if (report.value === null) {
			end(reached ? 'done' : 'stopped')
		}
	}

	/** Ends the run after the photos in flight. */
	function stop() {
		if (status.value === 'running') {
			stopRequested = true
			status.value = 'stopping'
		}
	}

	/** Lets the ended job leave the job list. */
	function dismiss() {
		if (status.value !== 'running' && status.value !== 'stopping') {
			status.value = 'idle'
		}
	}

	/** The run in the job strip, none while idle. */
	function row(): JobRow | null {
		const at = place.value
		const current = status.value
		if (at === null || current === 'idle') {
			return null
		}
		return { title: mode.value === 'tag' ? tagJobTitle() : untagJobTitle(), status: current, done: at.done, total: at.total, detail: '', pausable: false }
	}

	const job: Job = { kind: 'selection-folders-tag', row, stop, dismiss }

	return { status, mode, run, report, place, failedIds, unreached, retryable, job, load, written, start, retryFailed, remove, stop, dismiss }
}
