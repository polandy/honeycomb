// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { generateUrl } from '@nextcloud/router'

/** The folder at `path` in the Files app, for *Open in Files*. */
export const filesAppHref = (path: string) => `${generateUrl('/apps/files/')}?dir=${encodeURIComponent(path)}`

/** An entry a module adds to the *Organise* group of a folder's ⋯ menu; the menu closes before `run` (FOLDERS-007.12, ADR 0104). */
export interface FolderMenuEntry {
	readonly label: string
	/** A small badge after the label, null for none. */
	readonly badge: string | null
	/** Why the entry is disabled, null while it is enabled. */
	readonly disabledReason: string | null
	/** True while the module still reads what the entry says: a blank placeholder of the entry's size, never a label that changes. */
	readonly pending?: boolean
	readonly run: () => void
}

/** The folder a menu entry is asked for. */
export interface FolderMenuFolder {
	readonly path: string
	readonly photos: number
	readonly rateable: boolean
}

/** A module's entry of the folder menu: `prepare` when a menu opens, `entry` per folder, null for none. */
export interface FolderMenuExtension {
	readonly prepare: () => void
	readonly entry: (folder: FolderMenuFolder) => FolderMenuEntry | null
}
