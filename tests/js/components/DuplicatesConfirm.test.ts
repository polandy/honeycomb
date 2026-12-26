// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { KeeperMerge } from '../../../src/logic/duplicates-merge.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import DuplicatesConfirm from '../../../src/components/DuplicatesConfirm.vue'
import { copy, group } from '../duplicates-fixtures.ts'
import { DialogStub } from './stubs.ts'

const f = (fileId: number) => ({ fileId, name: `IMG_${fileId}.jpg`, size: 1024, etag: `e${fileId}`, role: 'rendered' as const })
const removal = (id: string, base: number) => ({ group: group(id, { copies: [copy(base, f(base)), copy(base + 1, f(base + 1))] }), keeper: 0, removed: [1] })
const NOTHING: KeeperMerge = { decision: {}, tags: [] }
const RATED: KeeperMerge = { decision: { rating: 4 }, tags: [] }

/** The merge line and the unread note of a batch of two groups with these merges; null for a line that is not shown. */
async function linesOf(merges: (KeeperMerge | null)[]) {
	const wrapper = mount(DuplicatesConfirm, {
		props: { removals: [removal('a', 10), removal('b', 20)], readMerges: async () => merges },
		global: { stubs: { NcDialog: DialogStub } },
	})
	await flushPromises()
	const line = (selector: string) => wrapper.find(selector).exists() ? wrapper.find(selector).text() : null
	const lines = { merge: line('[data-duplicate-merge]'), unread: line('[data-duplicate-unread]') }
	wrapper.unmount()
	return lines
}

describe('the merge line of the confirmation', () => {
	// spec: DUPLICATES-006.23
	it('never says that there is nothing to merge while a group could not be read', async () => {
		const { merge, unread } = await linesOf([NOTHING, null])

		expect(merge).toBeNull()
		expect(unread).toContain('of 1 group could not be read')
	})

	// spec: DUPLICATES-006.23
	it('still names the merges of the groups it could read', async () => {
		const { merge, unread } = await linesOf([RATED, null])

		expect(merge).toBe('Written to the kept copy before anything is trashed: ratings, flags, colour labels and tags, in 1 of 1 group.')
		expect(unread).toContain('of 1 group could not be read')
	})

	// spec: DUPLICATES-006.22
	it('says that there is nothing to merge once every group was read', async () => {
		expect(await linesOf([NOTHING, NOTHING])).toEqual({ merge: 'Nothing to merge: the kept copies already have every rating, flag and tag.', unread: null })
	})
})
