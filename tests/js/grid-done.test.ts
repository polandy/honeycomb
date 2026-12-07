import type { FolderRow } from '../../src/logic/folder-row.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderSet } from '../../src/logic/folder-set.ts'

import { describe, expect, it } from 'vitest'
import { nextTick, ref, shallowRef } from 'vue'
import { useGridDone } from '../../src/folders/grid-done-flow.ts'
import { doneRow, row } from './logic/folder-fixtures.ts'

const TRIP = row({ fileId: 7, path: '/Photos/Trip', photos: 400 })
const SKITAG = row({ fileId: 8, path: '/Photos/Skitag', undecided: 19 })
const ONE: FolderSet = { paths: ['/Photos/Trip'], subfolders: false }

/** The flow over a cull of `set` with 412 photos, `undecided` of them undecided, recording each call. */
function flow(undecided = 98) {
	const set = shallowRef<FolderSet | null>(ONE)
	const rows = shallowRef<readonly FolderRow[]>([TRIP, SKITAG])
	const left = ref(undecided)
	const cut = ref(false)
	const calls: string[] = []
	const done = useGridDone({
		folderSet: () => set.value,
		rows: () => rows.value,
		progress: () => ({ decided: 412 - left.value, total: 412 }),
		cut: () => cut.value,
		markDone: async (folder, photos, still) => {
			calls.push(`mark ${folder.fileId} ${photos} ${still}`)
		},
		reopen: async (folder) => {
			calls.push(`reopen ${folder.fileId}`)
		},
		cull: (next) => calls.push(`cull ${next.paths.join()} ${next.subfolders}`),
	})
	return { done, set, rows, left, cut, calls }
}

describe('useGridDone', () => {
	// spec: FOLDERS-008.15
	it('offers Mark done while photos are undecided, without the banner, and marks with the cull\'s photos', async () => {
		const { done, calls } = flow()

		expect(done.offer.value).toEqual({ row: TRIP, state: 'open', undecided: 98, total: 412, next: SKITAG })
		expect(done.prompt.value).toBe(false)
		await done.markDone()
		expect(calls).toEqual(['mark 7 412 98'])
	})

	// spec: FOLDERS-008.16
	it('shows the banner once the last photo is decided, and Not yet hides it until a folder set opens again', async () => {
		const { done, left, set } = flow(1)
		expect(done.prompt.value).toBe(false)

		left.value = 0
		expect(done.offer.value?.state).toBe('complete')
		expect(done.prompt.value).toBe(true)
		done.notYet()
		expect(done.prompt.value).toBe(false)
		left.value = 1
		left.value = 0
		expect(done.prompt.value).toBe(false)

		set.value = { paths: ['/Photos/Trip'], subfolders: false }
		await nextTick()
		expect(done.prompt.value).toBe(true)
	})

	// spec: FOLDERS-008.17, FOLDERS-008.18
	it('offers Reopen for a done folder, without the banner', async () => {
		const { done, rows, calls } = flow(0)
		rows.value = [doneRow({ fileId: 7, path: '/Photos/Trip' }), SKITAG]

		expect(done.offer.value?.state).toBe('done')
		expect(done.prompt.value).toBe(false)
		await done.reopen()
		expect(calls).toEqual(['reopen 7'])
	})

	// spec: FOLDERS-008.19
	it('offers nothing, and marks nothing, for a cut set', async () => {
		const { done, cut, calls } = flow(0)
		cut.value = true

		expect(done.offer.value).toBeNull()
		expect(done.prompt.value).toBe(false)
		await done.markDone()
		await done.reopen()
		done.openNext()
		expect(calls).toEqual([])
	})

	// spec: FOLDERS-008.21
	it('opens the next suggested folder by itself, and none when there is none', () => {
		const { done, rows, calls } = flow()

		done.openNext()
		rows.value = [TRIP]
		expect(done.offer.value?.next).toBeNull()
		done.openNext()

		expect(calls).toEqual(['cull /Photos/Skitag false'])
	})
})
