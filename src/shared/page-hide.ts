// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** The visibility state of a tab in the background. */
export const HIDDEN_STATE: DocumentVisibilityState = 'hidden'

/** Runs `run` each time the page turns hidden or is left, until the returned stop is called. */
export type OnPageHide = (run: () => void) => () => void

/** The browser's page hiding: the tab turning hidden, or the page being left; runs once per hiding until the page is shown again (ADR 0032, XMP-008.20). */
export const onBrowserPageHide: OnPageHide = (run) => {
	let ran = false
	const once = () => {
		if (!ran) {
			ran = true
			run()
		}
	}
	const changed = () => {
		if (document.visibilityState === HIDDEN_STATE) {
			once()
		} else {
			ran = false
		}
	}
	const shown = () => (ran = false)
	document.addEventListener('visibilitychange', changed)
	window.addEventListener('pagehide', once)
	window.addEventListener('pageshow', shown)
	return () => {
		document.removeEventListener('visibilitychange', changed)
		window.removeEventListener('pagehide', once)
		window.removeEventListener('pageshow', shown)
	}
}

/** The browser's page showing again: the tab turning visible after another tab or app was used (DECISIONS-002.25). */
export const onBrowserPageShow: OnPageHide = (run) => {
	const changed = () => {
		if (document.visibilityState !== HIDDEN_STATE) {
			run()
		}
	}
	document.addEventListener('visibilitychange', changed)
	return () => document.removeEventListener('visibilitychange', changed)
}
