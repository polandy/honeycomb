// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SourceCapabilities } from './opened-source.ts'

import { DECISIONS_ONLY, PROTECTED_ORIGINALS } from './opened-source.ts'

/** The key map's entries each capability stands for. */
const KEYS_OF: Readonly<Partial<Record<keyof SourceCapabilities, readonly string[]>>> = {
	series: ['series-jump', 'compare', 'pick-rest'],
	tags: ['tag'],
	delete: ['delete', 'review-rejects'],
	move: ['move'],
	keepRaw: ['keep-raw'],
	download: ['download'],
	rotate: ['rotate-left', 'rotate-right'],
}

/** The keys of the folder grid's toolbar, filter bar and search, which the Immich screen does not have (IMMICH-003.25). */
const TOOLBAR_KEYS = ['header', 'filter-bar', 'filters-off', 'search']
/** The keys of actions on a folder's files that an Immich asset has no counterpart of: *Copy…* copies files to a Nextcloud folder (MOVE-006). */
const FOLDER_ONLY_KEYS = ['copy']
/** The folder steps of the tree and the view switch, which the Immich screen does not have (BROWSE-002, BROWSE-003). */
const FOLDER_KEYS = ['previous-folder', 'next-folder', 'done-next-folder', 'toggle-view']

/** The key map's entries of what the source does not offer, left out of the shortcut sheet (IMMICH-002.17). */
export function unofferedKeys(capabilities: SourceCapabilities): ReadonlySet<string> {
	return new Set(Object.entries(KEYS_OF).flatMap(([capability, keys]) => (capabilities[capability as keyof SourceCapabilities] ? [] : keys)))
}

/** The key map's entries the shortcut sheet leaves out on an Immich connection. */
export function immichHiddenKeys(): ReadonlySet<string> {
	return new Set([...unofferedKeys(DECISIONS_ONLY), ...TOOLBAR_KEYS, ...FOLDER_KEYS, ...FOLDER_ONLY_KEYS])
}

/** The key map's entries the shortcut sheet leaves out while the originals are protected (DELETE-002.37, MOVE-004.31). */
export function protectedHiddenKeys(): ReadonlySet<string> {
	return unofferedKeys(PROTECTED_ORIGINALS)
}
