// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { readonly, shallowRef } from 'vue'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'

/** The text of the loupe's status line, and whether it reports a save that failed (LOUPE-002.26, .29). */
export interface LoupeStatus {
	readonly text: string
	readonly failed: boolean
}

/** The status line for flags the server did not take: "Not saved: IMG_0001" (LOUPE-002.29). */
export function notSavedLine(names: readonly string[]): string {
	return names.length === 1
		? t('honeycomb', 'Not saved: {name}', { name: names[0]! }, undefined, PLAIN_TEXT)
		: n('honeycomb', 'Not saved: {count} photo', 'Not saved: {count} photos', names.length, { count: formatNumber(names.length) }, PLAIN_TEXT)
}

/** The loupe's status line in place of the toast per flag, and whether the loupe shows its bar, which routes the flag feedback there. */
export function useLoupeStatus() {
	const line = shallowRef<LoupeStatus | null>(null)
	const barShown = shallowRef(false)
	let retry: (() => void) | null = null

	/** Says a change, replacing what the line said. */
	function say(text: string) {
		line.value = { text, failed: false }
		retry = null
	}

	/** Says a save that failed, with *Try again* running `again`. */
	function fail(text: string, again: () => void) {
		line.value = { text, failed: true }
		retry = again
	}

	/** Runs the failed save's retry once and clears the line; nothing once a later change replaced it. */
	function tryAgain() {
		const again = retry
		if (again !== null) {
			retry = null
			line.value = null
			again()
		}
	}

	/** Empties the line. */
	function clear() {
		line.value = null
		retry = null
	}

	return { line: readonly(line), barShown, say, fail, tryAgain, clear }
}

/** The loupe's status line as the app provides it. */
export type LoupeStatusFlow = ReturnType<typeof useLoupeStatus>
