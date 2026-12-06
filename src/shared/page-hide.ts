// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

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
		if (document.visibilityState === 'hidden') {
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
