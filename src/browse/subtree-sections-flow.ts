// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListEntries } from '../folders/folder-count.ts'
import type { FolderNode } from '../logic/folder-hierarchy.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { PairingSettings } from '../logic/pairing.ts'
import type { SubtreeSection } from '../logic/subtree-sections.ts'
import type { ListedAccess } from '../logic/writability.ts'

import { shallowRef, watch } from 'vue'
import { countFolderSet } from '../logic/cull.ts'
import { sectionsToList, subtreeSections, withState } from '../logic/subtree-sections.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'

/** What the sections of a large subtree read from the app and ask of the cull. */
export interface SubtreeSectionsOptions {
	readonly listEntries: ListEntries
	readonly pairing: () => PairingSettings
	readonly compareNames: (a: string, b: string) => number
	/** Whether the open cull is the subtree listed by section. */
	readonly sectioned: () => boolean
	/** Stops another folder set still opening, such as one of *Recent*. */
	readonly stop: () => void
	/** Opens the subtree's cull with no picture listed yet. */
	readonly openEmpty: (set: FolderSet) => void
	/** Adds a listed folder to the open cull. */
	readonly append: (entries: readonly ListingEntry[], access: ListedAccess) => void
}

/** A large subtree's sections, each folder listed alone when the grid comes near it (BROWSE-005). */
export function useSubtreeSections(options: SubtreeSectionsOptions) {
	const sections = shallowRef<readonly SubtreeSection[]>([])
	let run = new AbortController()
	/** The sections the grid last named near, nearest first. */
	let nearPaths: readonly string[] = []

	/** Opens the subtree below `node` with one waiting section per folder. */
	function open(node: FolderNode) {
		run.abort()
		run = new AbortController()
		nearPaths = []
		sections.value = subtreeSections(node, options.compareNames)
		options.stop()
		options.openEmpty({ paths: [node.path], subfolders: true })
	}

	/** Lists the waiting sections nearest the viewport, two at a time. */
	function near(paths: readonly string[]) {
		nearPaths = paths
		for (const path of sectionsToList(sections.value, paths)) {
			fireAndLog(list(path, run.signal), 'Could not list a section of the subtree')
		}
	}

	/** Lists the section's folder alone and adds its pictures, each folder within the picture limit (BROWSE-005.4). */
	async function list(path: string, signal: AbortSignal) {
		sections.value = withState(sections.value, path, 'listing')
		try {
			const listing = await options.listEntries(path, false, [], { pairing: options.pairing(), signal })
			if (signal.aborted) {
				return
			}
			const counted = countFolderSet([listing], options.pairing())
			options.append(counted.entries, counted.access)
			sections.value = withState(sections.value, path, 'listed')
		} catch (error: unknown) {
			if (signal.aborted) {
				return
			}
			logger.error('Could not list the folder of a subtree section', { error })
			sections.value = withState(sections.value, path, 'failed')
		}
		near(nearPaths)
	}

	/** Lists a failed section again (BROWSE-005.8). */
	function retry(path: string) {
		sections.value = withState(sections.value, path, 'waiting')
		near(nearPaths.includes(path) ? nearPaths : [path, ...nearPaths])
	}

	watch(options.sectioned, (on) => {
		if (!on) {
			run.abort()
			sections.value = []
		}
	})

	return { sections, open, near, retry }
}

/** The sections of a large subtree as the app wires them. */
export type SubtreeSectionsFlow = ReturnType<typeof useSubtreeSections>
