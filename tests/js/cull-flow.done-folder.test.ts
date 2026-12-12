// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderRow } from '../../src/logic/folder-row.ts'
import type { ListingEntry } from '../../src/logic/listing.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { shallowRef } from 'vue'
import { useCull } from '../../src/cull/cull-flow.ts'
import { DEFAULT_SETTINGS } from '../../src/logic/settings.ts'
import { fakeFlags, fakeStorage, NO_SERIES, NO_SIDECARS, NO_TAGS, SAVED_SERIES, SET, stored } from './app-cull.ts'
import { row } from './logic/folder-fixtures.ts'
import { listingEntry } from './logic/listing-entries.ts'

/** A cull of `/Trip` over the entries and flag rows, with the folder rows of *Folders*. */
function openedCull(entries: readonly ListingEntry[], rows: ReturnType<typeof stored>[], folders: () => readonly FolderRow[]) {
	const flags = fakeFlags(rows)
	const cull = useCull({
		hashImage: () => new Promise(() => undefined),
		saveVisualHashes: async () => undefined,
		measureImage: async () => ({ sharpness: 0, focusTile: 0 }),
		saveQualityValues: async () => undefined,
		wait: async () => {},
		warmPreviews: async () => undefined,
		flags: flags.api,
		lookupSeries: NO_SERIES,
		saveSeries: SAVED_SERIES,
		tags: NO_TAGS,
	}, fakeStorage(), () => DEFAULT_SETTINGS, NO_SIDECARS)
	cull.takeFolderRows(folders)
	cull.open(SET, flags.listed(entries))
	return cull
}

/** Five photos far apart in time, so no series forms; E is the latest modified. */
const ENTRIES = ['A', 'B', 'C', 'D', 'E'].map((name, index) => listingEntry(index + 1, `/Trip/${name}.JPG`, { captureTime: index * 1000, mtime: 1000 + index }))
const TRIP = row({ path: '/Trip', photos: 5, picked: 1, rejected: 1, unflagged: 3, undecided: 3 })

describe('useCull: a done folder', () => {
	// spec: FOLDERS-006.19
	it('counts its unflagged photos as decided and reopened as undecided again, the flags untouched', async () => {
		const folders = shallowRef<readonly FolderRow[]>([TRIP])
		const cull = openedCull(ENTRIES, [stored(1, 'picked'), stored(2, 'rejected')], () => folders.value)
		await flushPromises()
		expect(cull.progress.value).toEqual({ decided: 2, total: 5 })

		folders.value = [{ ...TRIP, done: { by: 'andy', at: 9, photos: 5 } }]
		const [, , C] = cull.pictures.value
		expect([cull.progress.value, cull.decidedOf(C!), cull.decisionOf(C!).flag]).toEqual([{ decided: 5, total: 5 }, true, 'unflagged'])

		folders.value = [TRIP]
		expect(cull.progress.value).toEqual({ decided: 2, total: 5 })
	})

	// spec: FOLDERS-006.19
	it('leaves the photos added since *Mark done* undecided, the latest modified', async () => {
		const folders = shallowRef<readonly FolderRow[]>([{ ...TRIP, done: { by: 'andy', at: 9, photos: 4 } }])
		const cull = openedCull(ENTRIES, [stored(1, 'picked'), stored(2, 'rejected')], () => folders.value)
		await flushPromises()

		expect(cull.progress.value).toEqual({ decided: 4, total: 5 })
		expect(cull.pictures.value.filter((picture) => !cull.decidedOf(picture)).map((picture) => picture.baseName)).toEqual(['E'])
	})
})
