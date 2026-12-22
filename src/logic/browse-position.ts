// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PictureId } from './picture-id.ts'

/** Where the person last looked in *Browse*, one per user in the view state (BROWSE-004). */
export interface BrowsePosition {
	readonly path: string
	readonly subfolders: boolean
	/** The focused photo, null for none. */
	readonly fileId: PictureId | null
}

/** The path with one leading slash and no empty segment; an empty path stays empty (BROWSE-004.9). */
export function normaliseBrowsePath(path: string): string {
	return path === '' ? '' : `/${path.split('/').filter((segment) => segment !== '').join('/')}`
}

/** The stored Browse position, null for anything but one. */
export function parseBrowsePosition(value: unknown): BrowsePosition | null {
	if (typeof value !== 'object' || value === null) {
		return null
	}
	const { path, subfolders, fileId } = value as Record<string, unknown> // cast: every field is checked below
	if (typeof path !== 'string' || path === '' || typeof subfolders !== 'boolean' || (fileId !== null && (typeof fileId !== 'number' || !Number.isInteger(fileId) || fileId < 1))) {
		return null
	}
	return { path: normaliseBrowsePath(path), subfolders, fileId }
}

/** The name of the folder at the path, null without one. */
export function browsePositionName(path: string | null): string | null {
	return path?.split('/').pop() || null
}

/** The log line of a view state that cannot be read. */
export const UNREAD_BROWSE_POSITION = 'Could not read the Browse position'

/** The Browse position of a stored view state, null without a valid one. */
export function storedBrowsePosition(state: unknown): BrowsePosition | null {
	return parseBrowsePosition(typeof state === 'object' && state !== null && 'browse_position' in state ? state.browse_position : null)
}
