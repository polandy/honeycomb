// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** The parent of every trip tag (SELFOLDERS-001 *Owner decisions*). */
const TAG_PARENT = 'Selektion'

const LEADING_WORD = /^(?:selektion|selection|auswahl)[-_ ]*/i
const LEADING_NUMBER = /^\d+[-_ ]+/
const SEPARATOR = '/'
const ELLIPSIS = ' … '

/** Why a trip name is no single tag name (XMP-004); null when it is one. */
export type TripNameProblem = 'empty' | 'slash' | 'bar' | null

/** The trip of a folder name: without a leading selection word, its separators and a running number (SELFOLDERS-003.9). */
export function tripName(folderName: string): string {
	const rest = folderName.replace(LEADING_WORD, '')
	const trip = rest === folderName ? folderName : rest.replace(LEADING_NUMBER, '').trim()
	return trip === '' ? folderName : trip
}

/** The tag of a trip. */
export function tripTag(trip: string): string {
	return `${TAG_PARENT}/${trip.trim()}`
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
