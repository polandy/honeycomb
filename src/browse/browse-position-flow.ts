// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowsePosition } from '../logic/browse-position.ts'
import type { PageView } from '../logic/browse-preset.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { Schedule } from '../logic/long-press.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { OnPageHide } from '../shared/page-hide.ts'

import { computed, onScopeDispose, shallowReactive, shallowRef, watch } from 'vue'
import { browsedFolder } from '../logic/browse-address.ts'
import { browsePositionName, storedBrowsePosition, UNREAD_BROWSE_POSITION } from '../logic/browse-position.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'

/** How long the focus rests before the Browse position is written (BROWSE-004.6). */
const FOCUS_REST_MS = 2000

/** What the Browse position reads from the page and how it is stored. */
export interface BrowsePositionOptions {
	folderSet(): FolderSet | null
	pageView(): PageView
	/** True while *Folders* covers the grid. */
	hidden(): boolean
	/** The photo the loupe shows, null while it is closed. */
	shown(): PictureId | null
	/** The stored view state (LOUPE-003). */
	viewState(): Promise<unknown>
	save(position: BrowsePosition): Promise<void>
	schedule: Schedule
	onPageHide: OnPageHide
}

/** Keeps the Browse position per user (BROWSE-004) and the focused photo of each folder of the visit (BROWSE-006.3). */
export function useBrowsePosition(options: BrowsePositionOptions) {
	const focused = shallowReactive(new Map<string, PictureId>())
	let last: BrowsePosition | null = null
	/** The folder of the position, for the navigation's target word. */
	const known = shallowRef<string | null>(null)
	let sent = ''
	let waiting: BrowsePosition | null = null
	let cancel: (() => void) | null = null
	// Not reactive: a photo is owned by the folder open when it is first shown.
	const shownIn = new Map<PictureId, string>()

	/** The shown photo, null once it belongs to another folder than the one open (a step leaves the loupe's photo behind for a moment). */
	function shownFileId(path: string): PictureId | null {
		const fileId = options.shown()
		if (fileId === null) {
			return null
		}
		const owner = shownIn.get(fileId) ?? path
		shownIn.set(fileId, owner)
		return owner === path ? fileId : null
	}

	const current = computed<BrowsePosition | null>(() => {
		const set = options.folderSet()
		const path = browsedFolder(set)
		if (path === null || options.pageView() !== 'browse' || options.hidden()) {
			return null
		}
		return { path, subfolders: set!.subfolders, fileId: shownFileId(path) ?? focused.get(path) ?? null }
	})

	/** Sends the position unless it was the last one sent; a failure is logged and the next write sends again (BROWSE-004.7). */
	function write(position: BrowsePosition) {
		cancel?.()
		cancel = null
		waiting = null
		const json = JSON.stringify(position)
		if (json === sent) {
			return
		}
		sent = json
		last = position
		known.value = position.path
		options.save(position).catch((error: unknown) => {
			sent = ''
			logger.error('Could not save the Browse position', { error })
		})
	}

	/** Writes the position once the focus has rested. */
	function later(position: BrowsePosition) {
		cancel?.()
		waiting = position
		cancel = options.schedule(() => write(position), FOCUS_REST_MS)
	}

	watch(current, (next, previous) => {
		if (next !== null) {
			(previous?.path === next.path && previous.subfolders === next.subfolders ? later : write)(next)
		}
	})
	onScopeDispose(options.onPageHide(() => waiting !== null && write(waiting)))

	/** The stored Browse position, the one written in this visit first; null when there is none or it cannot be read. */
	async function stored(): Promise<BrowsePosition | null> {
		if (last !== null) {
			return last
		}
		try {
			const position = storedBrowsePosition(await options.viewState())
			known.value ??= position?.path ?? null
			return position
		} catch (error: unknown) {
			logger.error(UNREAD_BROWSE_POSITION, { error })
			return null
		}
	}
	fireAndLog(stored(), UNREAD_BROWSE_POSITION)

	return {
		/** The name of the position's folder, null without one (BROWSE-002.16). */
		name: computed(() => browsePositionName(known.value)),
		/** Notes the photo focused in the open folder. */
		focus(fileId: PictureId) {
			const path = browsedFolder(options.folderSet())
			if (path !== null) {
				focused.set(path, fileId)
			}
		},
		/** The photo last focused in the folder during this visit, null for none. */
		focusOf: (path: string) => focused.get(path) ?? null,
		stored,
	}
}

/** The Browse position as the app wires it. */
export type BrowsePositionFlow = ReturnType<typeof useBrowsePosition>
