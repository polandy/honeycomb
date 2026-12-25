// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { FORBIDDEN_NAME_CHARACTERS } from '../folder-name.ts'

// Every name here is without the fixed ending; the names of a folder's files have theirs.

/** The fixed ending of an exported copy. */
const ENDING = '.jpg'
/** What the name of a copy ends in, with an edit and without one. */
export const EDITED_SUFFIX = '-edited'
export const UNEDITED_SUFFIX = '-export'

/** The longest name in UTF-8 bytes with its ending, the server's limit for a path segment (APP-004.10). */
const MAX_NAME_BYTES = 250
const BAD_EDGE = /^\.|[. ]$/

/** A counter without leading zeros and short enough to count exactly; `DSC-0412` has none. */
const COUNTER = /^(.*)-([1-9]\d{0,14})$/s
const FIRST_COUNTER = 2

const EMPTY = 'empty'
const TOO_LONG = 'too-long'
const CHARACTER = 'character'

/** Why a name cannot be used. */
type ExportNameError = typeof EMPTY | typeof TOO_LONG | typeof CHARACTER

/** The name the dialog starts with. */
export function defaultExportName(stem: string, hasEdit: boolean): string {
	return stem + (hasEdit ? EDITED_SUFFIX : UNEDITED_SUFFIX)
}

/** What is wrong with a typed name, or null. */
export function exportNameError(name: string): ExportNameError | null {
	if (name.trim() === '') {
		return EMPTY
	}
	if (FORBIDDEN_NAME_CHARACTERS.test(name) || BAD_EDGE.test(name)) {
		return CHARACTER
	}
	return fits(name) ? null : TOO_LONG
}

/** The name itself, or with the next counter no file in `taken` has, ignoring case; shortened where it would be too long. */
export function freeName(name: string, taken: ReadonlySet<string>): string {
	const used = new Set([...taken].map(folded))
	const [, base = name, counter] = COUNTER.exec(name) ?? []
	let next = counter === undefined ? FIRST_COUNTER : Number(counter) + 1
	let free = withSuffix(name, '')
	while (used.has(folded(free + ENDING))) {
		free = withSuffix(base, `-${next}`)
		next += 1
	}
	return free
}

/** The base and the suffix, the base shortened by whole characters until the name fits. */
function withSuffix(base: string, suffix: string): string {
	const characters = [...base]
	while (!fits(characters.join('') + suffix)) {
		characters.pop()
	}
	return characters.join('') + suffix
}

/** Whether a name with its ending is within the limit. */
function fits(name: string): boolean {
	return new TextEncoder().encode(name + ENDING).length <= MAX_NAME_BYTES
}

/** A file name as it is compared. */
function folded(name: string): string {
	return name.toLocaleLowerCase('en')
}
