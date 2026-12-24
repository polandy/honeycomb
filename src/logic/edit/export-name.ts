// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Every name here is without the fixed ending; the names of a folder's files have theirs.

/** The fixed ending of an exported copy. */
const ENDING = '.jpg'
const EDITED_SUFFIX = '-edited'
const UNEDITED_SUFFIX = '-export'

/** The longest name in UTF-8 bytes with its ending; a counter still fits below a file system's 255. */
const MAX_NAME_BYTES = 250
const FORBIDDEN = /[/\\:*?"<>|\p{Cc}]/u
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
	if (FORBIDDEN.test(name) || BAD_EDGE.test(name)) {
		return CHARACTER
	}
	return new TextEncoder().encode(name + ENDING).length > MAX_NAME_BYTES ? TOO_LONG : null
}

/** The name itself, or with the next counter no file in `taken` has; upper and lower case count as the same. */
export function freeName(name: string, taken: ReadonlySet<string>): string {
	const used = new Set([...taken].map(folded))
	const [, base = name, counter] = COUNTER.exec(name) ?? []
	let next = counter === undefined ? FIRST_COUNTER : Number(counter) + 1
	let free = name
	while (used.has(folded(free + ENDING))) {
		free = `${base}-${next}`
		next += 1
	}
	return free
}

/** A file name as it is compared. */
function folded(name: string): string {
	return name.toLocaleLowerCase('en')
}
