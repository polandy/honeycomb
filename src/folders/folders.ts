// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref, ShallowRef } from 'vue'
import type { LibraryPage, LibraryScanning } from '../api/index.ts'
import type { FolderDone, FolderRow } from '../logic/folder-row.ts'

import { ref, shallowRef, watch } from 'vue'
import { isRecord } from '../api/core.ts'
import { undecidedOf } from '../logic/folder-row.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'

/** The server seams of the list (FOLDERS-005). */
export interface LibraryApi {
	listLibraryFolders(root: string, after?: number, limit?: number): Promise<LibraryPage>
	checkLibraryRoot(root: string): Promise<void>
	scanLibrary(root: string): Promise<LibraryScanning>
}

/** Whether folders may still be missing from the rows, also while a quiet re-read shows no scan. */
export const FOLDER_SCAN = { DONE: 'done', RUNNING: 'running', FAILED: 'failed' } as const
export type FolderScanState = typeof FOLDER_SCAN[keyof typeof FOLDER_SCAN]

/** What the *Folders* screen shows of the list. */
export interface FolderList {
	readonly rows: Readonly<ShallowRef<readonly FolderRow[]>>
	readonly state: Ref<'idle' | 'loading' | 'ready' | 'failed'>
	/** The summarised and all folders of the roots still scanning; null while none is. */
	readonly updating: Readonly<Ref<LibraryScanning | null>>
	/** True once a scan failed, until the next read. */
	readonly updateFailed: Readonly<Ref<boolean>>
	/** Per library root, how many of its folders hold no photo and so have no row. */
	readonly withoutPhotos: Readonly<Ref<Readonly<Record<string, number>>>>
	/** False while a cull opened from anywhere hides the list. */
	readonly shown: Readonly<Ref<boolean>>
	refresh(): Promise<void>
}

/** What the list needs of the app. */
export interface FoldersOptions {
	/** The library roots; null until the settings are read. */
	roots(): readonly string[] | null
	/** Writes the cull's pending decisions, so the rows read after count them. */
	flush(): Promise<void>
}

/** The answers that refuse a folder as a root: not on the user's own storage, or not theirs to read (FOLDERS-005). */
const REFUSED_STATUSES = new Set([400, 403])

/** The rows of every library root, read again while the server summarises stale folders (FOLDERS-007). */
export function useFolders(api: LibraryApi, options: FoldersOptions) {
	const rows = shallowRef<readonly FolderRow[]>([])
	const state = ref<FolderList['state']['value']>('idle')
	const updating = ref<LibraryScanning | null>(null)
	const updateFailed = ref(false)
	const scanState = ref<FolderScanState>(FOLDER_SCAN.DONE)
	const withoutPhotos = ref<Readonly<Record<string, number>>>({})
	const shown = ref(true)
	/** Whether the settings and a first read of the rows are in, so the done folders count (DECISIONS-002.24). */
	const settled = ref(false)
	/** Whether the rows could not be read at all, so which folders are done is unknown (DECISIONS-002.26). */
	const failed = ref(false)
	const fromList = ref(false)
	let reads = 0

	/** Every page of one root's folders, and how far its summaries are. */
	async function readRoot(root: string): Promise<{ rows: FolderRow[], withoutPhotos: number, scanning: LibraryScanning | null }> {
		const first = await api.listLibraryFolders(root, 0)
		const read = [...first.folders]
		for (let next = first.nextCursor; next !== null;) {
			const page = await api.listLibraryFolders(root, next)
			read.push(...page.folders)
			next = page.nextCursor
		}
		return { rows: read, withoutPhotos: first.withoutPhotos, scanning: first.scanning }
	}

	/** Reads the rows of every root, then summarises the stale roots one after another. */
	async function read(quiet: boolean): Promise<void> {
		const roots = options.roots() ?? []
		const generation = ++reads
		updating.value = null
		updateFailed.value = false
		if (roots.length === 0) {
			settled.value = options.roots() !== null
			scanState.value = FOLDER_SCAN.DONE
			failed.value = false
			rows.value = []
			withoutPhotos.value = {}
			state.value = 'idle'
			return
		}
		if (rows.value.length === 0) {
			state.value = 'loading'
		}
		let read: Awaited<ReturnType<typeof readRoot>>[]
		try {
			read = await Promise.all(roots.map(readRoot))
		} catch (error: unknown) {
			if (generation === reads) {
				logger.error('Could not read the library folders', { error })
				state.value = 'failed'
				failed.value = rows.value.length === 0
				settled.value = true
				// The scan this read superseded no longer goes on.
				if (scanState.value === FOLDER_SCAN.RUNNING) {
					scanState.value = FOLDER_SCAN.FAILED
				}
			}
			return
		}
		if (generation !== reads) {
			return
		}
		settled.value = true
		failed.value = false
		const byRoot = new Map(roots.map((root, index) => [root, read[index]!.rows]))
		const empty = new Map(roots.map((root, index) => [root, read[index]!.withoutPhotos]))
		const show = () => {
			rows.value = roots.flatMap((root) => byRoot.get(root)!)
			withoutPhotos.value = Object.fromEntries(empty)
		}
		show()
		state.value = 'ready'
		const scanning = new Map(roots.flatMap((root, index) => (read[index]!.scanning === null ? [] : [[root, read[index]!.scanning!] as const])))
		await scan(scanning, generation, quiet, async (root) => {
			const again = await readRoot(root)
			byRoot.set(root, again.rows)
			empty.set(root, again.withoutPhotos)
			show()
		})
	}

	/** Summarises each root of `scanning` until it is done or a call brings no progress, then reads it again. */
	async function scan(scanning: Map<string, LibraryScanning>, generation: number, quiet: boolean, reread: (root: string) => Promise<void>): Promise<void> {
		const strip = () => {
			scanState.value = scanning.size === 0 ? FOLDER_SCAN.DONE : FOLDER_SCAN.RUNNING
			if (!quiet) {
				updating.value = scanning.size === 0 ? null : [...scanning.values()].reduce((sum, each) => ({ done: sum.done + each.done, total: sum.total + each.total }))
			}
		}
		strip()
		try {
			for (const [root, start] of [...scanning]) {
				for (let last = start; last.done < last.total;) {
					const next = await api.scanLibrary(root)
					if (generation !== reads) {
						return
					}
					if (next.done <= last.done) {
						break
					}
					last = next
					scanning.set(root, next)
					strip()
				}
				await reread(root)
				if (generation !== reads) {
					return
				}
				scanning.delete(root)
				strip()
			}
		} catch (error: unknown) {
			if (generation === reads) {
				logger.error('Could not update the library folders', { error })
				updateFailed.value = true
				scanState.value = FOLDER_SCAN.FAILED
				updating.value = null
			}
		}
	}

	const refresh = () => read(false)
	/** Reads the rows again and summarises the stale folders without showing the scan, so the totals stay until the new rows land (DELETE-005.43). */
	const refreshQuietly = () => read(true)

	/** Shows the list again once the cull's decisions are written, with its rows read again. */
	async function show(): Promise<void> {
		shown.value = true
		try {
			await options.flush()
		} catch (error: unknown) {
			logger.error('Could not write the decisions before the folders showed again', { error })
		}
		await refresh()
	}

	/** Hides the list for a cull; `opened` says whether the list opened it. */
	function leave(opened: boolean) {
		shown.value = false
		fromList.value = opened
	}

	/** Shows the folder's new done status in its row and its undecided photos under it (FOLDERS-008, FOLDERS-006.19). */
	function setDone(fileId: number, done: FolderDone | null) {
		rows.value = rows.value.map((each) => (each.fileId === fileId ? { ...each, done, undecided: undecidedOf({ ...each, done }) } : each))
	}

	/** Whether the server takes `root` as a library root: a folder of the user's own storage. */
	async function check(root: string): Promise<boolean> {
		try {
			await api.checkLibraryRoot(root)
			return true
		} catch (error: unknown) {
			if (isRecord(error) && isRecord(error.response) && REFUSED_STATUSES.has(error.response.status as number)) {
				return false
			}
			throw error
		}
	}

	watch(() => JSON.stringify(options.roots()), () => fireAndLog(refresh(), 'Could not refresh the folders'), { immediate: true })

	return { rows, state, settled, failed, updating, updateFailed, scanState, withoutPhotos, shown, fromList, refresh, refreshQuietly, show, leave, check, setDone }
}
