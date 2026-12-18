// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** The two kinds of selection folder (SELFOLDERS-003.13). */
export const FOLDER_KIND = { SELECTION: 'selection', SLIDESHOW: 'slideshow' } as const

/** The kind of a selection folder. */
export type FolderKind = typeof FOLDER_KIND[keyof typeof FOLDER_KIND]

/** The kinds in the order the confirm names them. */
export const FOLDER_KINDS: readonly FolderKind[] = [FOLDER_KIND.SELECTION, FOLDER_KIND.SLIDESHOW]

/** The parent of every trip tag, by kind (SELFOLDERS-001 *Owner decisions*). */
export const TAG_PARENTS: Readonly<Record<FolderKind, string>> = { selection: 'Selektion', slideshow: 'Diashow' }

const LEADING_WORD = /^(?:selektion|selection|auswahl|(?:dia|slide)[-_ ]?show)[-_ ]*/i
const LEADING_NUMBER = /^\d+[-_ ]+/
const SEPARATOR = '/'
const ELLIPSIS = ' … '

/** Why a trip name is no single tag name (XMP-004); null when it is one. */
export type TripNameProblem = 'empty' | 'slash' | 'bar' | null

/** The trip of a folder name: without a leading selection or slideshow word, its separators and a running number (SELFOLDERS-003.9). */
export function tripName(folderName: string): string {
	const rest = folderName.replace(LEADING_WORD, '')
	const trip = rest === folderName ? folderName : rest.replace(LEADING_NUMBER, '').trim()
	return trip === '' ? folderName : trip
}

/** The tag of a trip in a folder of the kind. */
export function tripTag(trip: string, kind: FolderKind): string {
	return `${TAG_PARENTS[kind]}/${trip.trim()}`
}

/** Why the text is no valid trip name, or null (SELFOLDERS-003.10). */
export function tripNameProblem(text: string): TripNameProblem {
	if (text.trim() === '') {
		return 'empty'
	}
	if (text.includes('/')) {
		return 'slash'
	}
	return text.includes('|') ? 'bar' : null
}

/**
 *
 */
function parentName(path: string): string {
	const parent = path.slice(0, path.lastIndexOf(SEPARATOR))
	return parent === '' ? SEPARATOR : parent.slice(parent.lastIndexOf(SEPARATOR) + 1)
}

/** The folders holding the originals by name, the first and the last when more than two; null without any (SELFOLDERS-003.4). */
export function tripFolderText(originalPaths: readonly string[]): string | null {
	const names = [...new Set(originalPaths.map(parentName))].sort()
	if (names.length === 0) {
		return null
	}
	return names.length > 2 ? `${names[0]}${ELLIPSIS}${names[names.length - 1]}` : names.join(', ')
}
