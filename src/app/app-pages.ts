// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '../folders/navigation-items.ts'

import { computed } from 'vue'

/** The pages the navigation opens inside the app rather than on a page of their own (APP-001.34). */
export const IN_APP_PAGES: readonly Page[] = ['similarity', 'orphaned-sidecars', 'duplicates', 'selection-folders']

/** What the shell needs of an in-app page. */
export interface InAppPage {
	readonly shown: { readonly value: boolean }
	readonly open: () => void
	readonly close: () => void
}

/** Shows one in-app page at a time, and none once a folder is chosen. */
export function useAppPages(pages: Readonly<Record<string, InAppPage>>) {
	const all = Object.values(pages)
	/** Closes the in-app pages, so a folder choice shows the grid again. */
	const closePages = () => all.forEach((page) => page.close())
	return {
		closePages,
		/** Shows the in-app page, one at a time. */
		openPage(page: Page) {
			closePages()
			pages[page]?.open()
		},
		pageShown: computed(() => all.some((page) => page.shown.value)),
	}
}
