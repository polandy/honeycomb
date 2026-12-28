// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserContext } from '@playwright/test'

/** Hides the installed version from the pages of `context`, so no notice of what is new covers a case and the account's seen version stays (APP-007.9). */
export async function withoutWhatsNew(context: BrowserContext): Promise<void> {
	await context.addInitScript(() => {
		new MutationObserver((_changes, observer) => {
			const root = document.querySelector('#honeycomb[data-version]')
			if (root !== null) {
				root.removeAttribute('data-version')
				observer.disconnect()
			}
		}).observe(document, { childList: true, subtree: true })
	})
}
