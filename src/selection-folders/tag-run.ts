// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { SidecarFailure } from '../logic/sidecar-sync.ts'
import type { Tag, TagChange } from '../logic/tag.ts'
import type { RunState } from '../shared/feedback.ts'
import type { Job, JobRow } from '../shared/jobs.ts'
import type { TagLogItem, TagRun } from './selection-folders-api.ts'
import type { TagTarget } from './tag-plan.ts'

import { computed, ref, shallowRef } from 'vue'
import { tagJobTitle, untagJobTitle } from './selection-folders-text.ts'

type Pic = Picture<ListingEntry>

/** Why a file did not get its tag, or lose it (SELFOLDERS-004 *Ends*). */
export type TagFailureReason = 'changed' | 'read-only' | 'unsaved' | 'missing'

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
	readonly removed: (runId: string, fileIds: readonly number[]) => Promise<TagRun>
}

/** What the job needs of the app: the run log, the pictures behind the targets and the tag writer. */
export interface TagRunDeps {
	readonly api: TagRunApi
	/** Pictures per chunk. */
	readonly chunk?: number
	/** The listed picture of each target, by file id; a target without one is missing. */
	readonly pictures: (targets: readonly TagTarget[]) => Promise<ReadonlyMap<number, Pic>>
	readonly writable: (picture: Pic) => boolean
	readonly read: (pictures: readonly Pic[]) => Promise<{ readonly tagged: readonly { readonly picture: Pic, readonly tags: readonly Tag[] }[] }>
	readonly writeTags: (pictures: readonly Pic[], change: TagChange) => Promise<{ readonly written: number, readonly failed: readonly Pick<SidecarFailure, 'picture' | 'reason'>[] }>
}

const CHUNK = 100
const READ_ONLY: ReadonlySet<string> = new Set(['notPermitted', 'locked'])

/**
 *
 */
function reasonOf(reason: string): TagFailureReason {
	return reason === 'changed' ? 'changed' : READ_ONLY.has(reason) ? 'read-only' : 'unsaved'
}

/** The tagging and tag-removal job of step 1: chunk by chunk, the log before each write (SELFOLDERS-004, ADR 0107). */
export function useTagRun(deps: TagRunDeps, onError: (error: unknown) => void) {
	const status = ref<'idle' | RunState>('idle')
	const mode = ref<'tag' | 'remove'>('tag')
	const run = shallowRef<TagRun | null>(null)
	const report = shallowRef<TagReport | null>(null)
	const total = ref(0)
	const done = ref(0)
	let stopRequested = false
	let failures: TagFailure[] = []
	let targets: readonly TagTarget[] = []

	const place = computed(() => (status.value === 'idle' ? null : { done: done.value, total: total.value }))
	const failedIds = computed(() => report.value?.failed.map((failure) => failure.fileId) ?? [])

	/** Takes the log of a run read from the server as the current one. */
	function load(next: TagRun | null) {
		run.value = next
	}

	/** Whether the folder's tags are written and not all taken off: its tag is fixed (SELFOLDERS-004.8). */
	function written(folderId: number): boolean {
		return run.value?.folders.includes(folderId) === true && run.value.entries.some((entry) => entry.folderId === folderId && entry.action === 'tagged' && entry.removedAt === null)
	}

	/**
	 *
	 */
	function begin(kind: 'tag' | 'remove', count: number, kept: number) {
		stopRequested = false
		mode.value = kind
		status.value = 'running'
		total.value = count
		done.value = kept
		failures = []
		report.value = null
	}

	/**
	 *
	 */
	function end(state: 'done' | 'partial' | 'stopped') {
		report.value = { done: done.value, failed: failures }
		status.value = state === 'done' && failures.length > 0 ? 'partial' : state
	}

	/** Ends after an error: failed when nothing was written, else partial. */
	function failedEnd() {
		end('partial')
		status.value = done.value === 0 ? 'failed' : 'partial'
	}

	/** Resolves the chunk's pictures; a target without a writable picture fails at once. */
	async function usable(chunk: readonly TagTarget[]) {
		const found = await deps.pictures(chunk)
		const ready: { target: TagTarget, picture: Pic }[] = []
		for (const target of chunk) {
			const picture = found.get(target.fileId)
			if (picture === undefined) {
				failures.push({ fileId: target.fileId, path: target.path, reason: 'missing' })
			} else if (!deps.writable(picture)) {
				failures.push({ fileId: target.fileId, path: target.path, reason: 'read-only' })
			} else {
				ready.push({ target, picture })
			}
		}
		return ready
	}

	/** Writes the changes grouped by tag set; answers the files that were written. */
	async function write(items: readonly { target: TagTarget, picture: Pic, tags: readonly string[] }[], change: (tags: readonly string[]) => TagChange): Promise<TagTarget[]> {
		const groups = new Map<string, typeof items[number][]>()
		for (const item of items) {
			groups.set(item.tags.join('\n'), [...(groups.get(item.tags.join('\n')) ?? []), item])
		}
		const succeeded: TagTarget[] = []
		for (const group of groups.values()) {
			const { failed } = await deps.writeTags(group.map((item) => item.picture), change(group[0]!.tags))
			const reasons = new Map(failed.map((failure) => [failure.picture, reasonOf(failure.reason)]))
			for (const item of group) {
				const reason = reasons.get(item.picture)
				if (reason === undefined) {
					succeeded.push(item.target)
				} else {
					failures.push({ fileId: item.target.fileId, path: item.target.path, reason })
				}
			}
		}
		return succeeded
	}

	/**
	 *
	 */
	async function tagChunk(runId: string, chunk: readonly TagTarget[]) {
		const ready = await usable(chunk)
		const held = new Map((await deps.read(ready.map((item) => item.picture))).tagged.map((one) => [one.picture, new Set<string>(one.tags)]))
		const missing = ready.map((item) => ({ ...item, tags: item.target.tags.filter((tag) => !held.get(item.picture)?.has(tag)) }))
		const needed = missing.filter((item) => item.tags.length > 0)
		done.value += missing.length - needed.length
		if (needed.length > 0) {
			run.value = await deps.api.log(runId, needed.map((item) => ({ folderId: item.target.folderId, fileId: item.target.fileId, tags: item.tags })))
			done.value += (await write(needed, (tags) => ({ added: tags, removed: [] }))).length
		}
	}

	/**
	 *
	 */
	async function tagAll(runId: string, list: readonly TagTarget[]) {
		let at = 0
		try {
			do {
				await tagChunk(runId, list.slice(at, at + (deps.chunk ?? CHUNK)))
				at += deps.chunk ?? CHUNK
			} while (at < list.length && !stopRequested)
		} catch (error) {
			onError(error)
			const left = list.slice(at).filter((target) => !failures.some((failure) => failure.fileId === target.fileId))
			left.forEach((target) => failures.push({ fileId: target.fileId, path: target.path, reason: 'unsaved' }))
			failedEnd()
			return
		}
		end(stopRequested && at < list.length ? 'stopped' : 'done')
	}

	/** Tags the targets in a new run over the folders. */
	async function start(list: readonly TagTarget[], folderIds: readonly number[]) {
		begin('tag', list.length, 0)
		targets = list
		try {
			run.value = await deps.api.start(folderIds)
		} catch (error) {
			onError(error)
			status.value = 'failed'
			return
		}
		await tagAll(run.value.runId, list)
	}

	/** Tries the files that failed again in the same run. */
	async function retryFailed() {
		const again = new Set(failedIds.value)
		const retry = targets.filter((target) => again.has(target.fileId))
		const runId = run.value?.runId
		if (runId === undefined || retry.length === 0) {
			return
		}
		const kept = done.value
		begin('tag', targets.length, kept)
		await tagAll(runId, retry)
	}

	/** Takes the logged tags off the files and marks their entries removed (SELFOLDERS-004.7). */
	async function remove(runId: string, list: readonly TagTarget[]) {
		begin('remove', list.length, 0)
		let at = 0
		try {
			do {
				const chunk = list.slice(at, at + (deps.chunk ?? CHUNK))
				const ready = await usable(chunk)
				const succeeded = await write(ready.map((item) => ({ ...item, tags: item.target.tags })), (tags) => ({ added: [], removed: tags }))
				if (succeeded.length > 0) {
					run.value = await deps.api.removed(runId, succeeded.map((target) => target.fileId))
					done.value += succeeded.length
				}
				at += deps.chunk ?? CHUNK
			} while (at < list.length && !stopRequested)
		} catch (error) {
			onError(error)
			list.slice(at).filter((target) => !failures.some((failure) => failure.fileId === target.fileId)).forEach((target) => failures.push({ fileId: target.fileId, path: target.path, reason: 'unsaved' }))
			failedEnd()
			return
		}
		end(stopRequested && at < list.length ? 'stopped' : 'done')
	}

	/** Ends the run after the chunk in flight. */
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

	/**
	 *
	 */
	function row(): JobRow | null {
		const at = place.value
		const current = status.value
		if (at === null || current === 'idle') {
			return null
		}
		return { title: mode.value === 'tag' ? tagJobTitle() : untagJobTitle(), status: current, done: at.done, total: at.total, detail: '', pausable: false }
	}

	const job: Job = { kind: 'selection-folders-tag', row, stop, dismiss }

	return { status, mode, run, report, place, failedIds, job, load, written, start, retryFailed, remove, stop, dismiss }
}
