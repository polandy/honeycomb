// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** The tokens the template editor offers as chips, in their order (MOVE-004.26). */
export const TOKEN_CHIPS: readonly string[] = ['{date:%Y-%m-%d}', '{date:%Y%m%d}', '{date:%H%M%S}', '{job}', '{number}', '{seq:3}', '{name}', '{camera}', '{make}']

/** Where the final extension token starts, the end of the name. */
const EXTENSION = '.{ext'
const JOB_IN_NAME = '_{job}'

/** The text with the token at the caret, never after the final `.{ext}`, and the caret after the token. */
export function insertToken(text: string, caret: number, token: string): { text: string, caret: number } {
	const extension = text.lastIndexOf(EXTENSION)
	const at = extension >= 0 && caret > extension ? extension : caret
	return { text: text.slice(0, at) + token + text.slice(at), caret: at + token.length }
}

/** The template with `_{job}` before its final `.{ext}`, or at its end without one (MOVE-005.5). */
export function addJobToName(text: string): string {
	return insertToken(text, text.length, JOB_IN_NAME).text
}
