// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** What is wrong with the name of a folder to create; the server checks the same rules (MOVE-005.15). */
export type FolderNameProblem = 'empty' | 'invalid'

const MAX_LENGTH = 255
/** The characters no name honeycomb creates may hold, a folder's or an exported copy's. */
// eslint-disable-next-line no-control-regex -- control characters are what the rule refuses
export const FORBIDDEN_NAME_CHARACTERS = /[/\\:*?"<>|\u0000-\u001F\u007F]/

/** The problem of `name` as a new folder's name, null when it is fine. */
export function folderNameProblem(name: string): FolderNameProblem | null {
	if (name.trim() === '') {
		return 'empty'
	}
	const invalid = name !== name.trim() || name.startsWith('.') || [...name].length > MAX_LENGTH || FORBIDDEN_NAME_CHARACTERS.test(name)
	return invalid ? 'invalid' : null
}
