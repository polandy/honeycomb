// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { AppModeSources } from '../../src/app/app-modes.ts'

import { describe, expect, it } from 'vitest'
import { computed } from 'vue'
import { useAppModes } from '../../src/app/app-modes.ts'

/** The app's view switch over search results in a Cull folder, noting what it does. */
function overResults() {
	const done: string[] = []
	const modes = useAppModes({
		cull: { folderSet: computed(() => ({ paths: ['/Trip'], subfolders: false })), pageView: computed(() => 'cull' as const), setPageView: () => {}, view: computed(() => []) },
		recent: { listing: computed(() => false), newest: async () => null, stored: computed(() => []) },
		browseTree: { browse: () => done.push('browse'), search: { showing: computed(() => true), clear: () => done.push('clear') } },
		browsePosition: { name: computed(() => null) },
		loupe: { keepOn: () => {} },
		grid: () => null,
		immich: () => false,
		away: () => false,
		groupView: () => false,
		closePages: () => done.push('close pages'),
		openRecent: () => {},
		showFolders: () => {},
		toast: () => {},
	} as unknown as AppModeSources)
	return { modes, done }
}

describe('the view entries over search results', () => {
	// spec: BROWSE-002.14
	it('close the search before the Browse entry opens the Browse position', () => {
		const { modes, done } = overResults()

		modes.choose('browse')

		expect(done).toEqual(['clear', 'close pages', 'browse'])
	})
})
