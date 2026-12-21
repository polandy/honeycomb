// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { PageView } from '../../src/logic/browse-preset.ts'
import type { FolderRow } from '../../src/logic/folder-row.ts'
import type { FolderSet } from '../../src/logic/folder-set.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { nextTick, ref, shallowRef } from 'vue'
import { useGridDone } from '../../src/folders/grid-done-flow.ts'
import { buildHierarchy } from '../../src/logic/folder-hierarchy.ts'
import { doneRow, row } from './logic/folder-fixtures.ts'

const TRIP = row({ fileId: 7, path: '/Photos/Trip', photos: 400 })
const SKITAG = row({ fileId: 8, path: '/Photos/Zermatt', undecided: 19 })
const ONE: FolderSet = { paths: ['/Photos/Trip'], subfolders: false }

/** The flow over a cull of `set` with 412 photos, `undecided` of them undecided, recording each call. */
function flow(undecided = 98) {
	const set = shallowRef<FolderSet | null>(ONE)
	const rows = shallowRef<readonly FolderRow[]>([TRIP, SKITAG])
	const left = ref(undecided)
	const cut = ref(false)
	const view = ref<PageView>('cull')
	const marking = shallowRef<ReadonlySet<number>>(new Set())
	/** Whether the next `PUT` takes; a taken one shows the row done, as the list does. */
	const takes = ref(false)
	const calls: string[] = []
	const done = useGridDone({
		folderSet: () => set.value,
		rows: () => rows.value,
		progress: () => ({ decided: 412 - left.value, total: 412 }),
		cut: () => cut.value,
		marking: () => marking.value,
		markDone: async (folder, photos, still) => {
			calls.push(`mark ${folder.fileId} ${photos} ${still}`)
			if (takes.value) {
				rows.value = rows.value.map((each) => (each.fileId === folder.fileId ? doneRow({ fileId: each.fileId, path: each.path }) : each))
			}
		},
		reopen: async (folder) => {
			calls.push(`reopen ${folder.fileId}`)
		},
		tree: () => buildHierarchy(['/Photos'], rows.value),
		markAllDone: async (node) => {
			calls.push(`mark all ${node.path}`)
			if (takes.value) {
				rows.value = rows.value.map((each) => doneRow({ fileId: each.fileId, path: each.path }))
			}
		},
		reopenAll: async (node) => {
			calls.push(`reopen all ${node.path}`)
		},
		cull: (next) => calls.push(`cull ${next.paths.join()} ${next.subfolders}`),
		step: () => calls.push('step'),
		pageView: () => view.value,
	})
	return { done, set, rows, left, cut, view, marking, takes, calls }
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

	// spec: FOLDERS-008.35
	it('offers nothing and writes nothing while Browse shows, and everything again in Cull', async () => {
		const { done, view, calls, left } = flow()
		left.value = 0
		view.value = 'browse'

		expect(done.offer.value).toBeNull()
		expect(done.endOffer.value).toBeNull()
		expect(done.prompt.value).toBe(false)
		expect(done.folderState.value).toBe('complete')
		await done.markDone()
		await done.markDoneAndStep()
		expect(calls).toEqual([])

		view.value = 'cull'
		expect(done.offer.value?.state).toBe('complete')
		expect(done.endOffer.value?.state).toBe('complete')
		expect(done.prompt.value).toBe(true)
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
	it('opens the next open folder by itself, and none when there is none', () => {
		const { done, rows, calls } = flow()

		done.openNext()
		rows.value = [TRIP]
		expect(done.offer.value?.next).toBeNull()
		done.openNext()

		expect(calls).toEqual(['cull /Photos/Zermatt false'])
	})

	// spec: BROWSE-003.27
	it('offers the first folder after the open one that is not done, and none once every later folder is done', () => {
		const { done, rows } = flow()
		const later = row({ fileId: 9, path: '/Photos/Zurich' })

		rows.value = [TRIP, doneRow({ fileId: 8, path: '/Photos/Zermatt' }), later]
		expect(done.offer.value?.next).toBe(later)
		rows.value = [TRIP, doneRow({ fileId: 8, path: '/Photos/Zermatt' }), doneRow({ fileId: 9, path: '/Photos/Zurich' })]
		expect(done.offer.value?.next).toBeNull()
	})

	// spec: BROWSE-003.27
	it('sees a folder marked done in this session at once, and offers none while the folders are not loaded', () => {
		const { done, rows } = flow()

		expect(done.offer.value?.next).toBe(SKITAG)
		rows.value = [TRIP, doneRow({ fileId: 8, path: '/Photos/Zermatt' })]
		expect(done.offer.value?.next).toBeNull()
		rows.value = []
		expect(done.offer.value).toBeNull()
	})

	// spec: BROWSE-003.9, BROWSE-003.14
	it('marks the folder done and then steps to the next folder of the tree', async () => {
		const { done, takes, calls } = flow()
		takes.value = true

		await done.markDoneAndStep()

		expect(calls).toEqual(['mark 7 412 98', 'step'])
		expect(done.offer.value?.state).toBe('done')
	})

	// spec: BROWSE-003.13
	it('stays when the write did not take', async () => {
		const { done, calls } = flow()

		await done.markDoneAndStep()

		expect(calls).toEqual(['mark 7 412 98'])
	})

	// spec: BROWSE-003.13
	it('stays when another folder opened while the write ran', async () => {
		const { done, set, rows, calls } = flow()
		const write = done.markDoneAndStep()
		set.value = { paths: ['/Photos/Zermatt'], subfolders: false }
		rows.value = [doneRow({ fileId: 7, path: '/Photos/Trip' }), doneRow({ fileId: 8, path: '/Photos/Zermatt' })]

		await write

		expect(calls).toEqual(['mark 7 412 98'])
	})

	// spec: BROWSE-003.14
	it('only steps for a done folder, and does nothing where Mark done is not offered', async () => {
		const { done, rows, cut, calls } = flow(0)
		rows.value = [doneRow({ fileId: 7, path: '/Photos/Trip' }), SKITAG]
		await done.markDoneAndStep()
		expect(calls).toEqual(['step'])

		cut.value = true
		await done.markDoneAndStep()
		expect(calls).toEqual(['step'])
	})

	// spec: BROWSE-003.10
	it('is busy while the folder\'s write runs, and not for another folder\'s', () => {
		const { done, marking } = flow()
		expect(done.busy.value).toBe(false)

		marking.value = new Set([8])
		expect(done.busy.value).toBe(false)
		marking.value = new Set([7])
		expect(done.busy.value).toBe(true)
	})

	describe('a folder set with subfolders', () => {
		const MARCH = row({ fileId: 20, path: '/Photos/03_March', photos: 40, undecided: 30 })
		const DAY = row({ fileId: 21, path: '/Photos/03_March/05', photos: 39, undecided: 38 })

		/** The flow over `/Photos/03_March` taken with its subfolders, 3 of 79 decided. */
		function subtree() {
			const made = flow(76)
			made.rows.value = [MARCH, DAY, SKITAG]
			made.set.value = { paths: ['/Photos/03_March'], subfolders: true }
			return made
		}

		// spec: BROWSE-003.16
		it('offers Mark done at the end, not in the toolbar, while photos are undecided', () => {
			const { done } = subtree()

			expect(done.offer.value).toBeNull()
			expect(done.endOffer.value).toEqual({ state: 'open', doneLine: null })
		})

		// spec: BROWSE-003.16
		it('marks the whole subtree done and then steps to the next folder', async () => {
			const { done, takes, calls } = subtree()
			takes.value = true

			done.markDoneAndStep()
			await flushPromises()

			expect(calls).toEqual(['mark all /Photos/03_March', 'step'])
		})

		// spec: BROWSE-003.16
		it('marks the subtree by itself, and stays when the write did not take', async () => {
			const { done, calls } = subtree()

			done.markDone()
			await flushPromises()
			done.markDoneAndStep()
			await flushPromises()

			expect(calls).toEqual(['mark all /Photos/03_March', 'mark all /Photos/03_March'])
		})

		// spec: BROWSE-003.16
		it('reads done once every folder is done, and reopens them all', async () => {
			const { done, rows, calls } = subtree()
			rows.value = [doneRow({ fileId: 20, path: '/Photos/03_March' }), doneRow({ fileId: 21, path: '/Photos/03_March/05' }), SKITAG]

			expect(done.endOffer.value).toEqual({ state: 'done', doneLine: 'All 2 folders done' })
			done.reopen()
			await flushPromises()
			expect(calls).toEqual(['reopen all /Photos/03_March'])
		})

		// spec: BROWSE-003.16
		it('offers nothing for a cut set, for two folders and for a subtree without a folder to mark', () => {
			const { done, cut, set, rows } = subtree()

			cut.value = true
			expect(done.endOffer.value).toBeNull()
			cut.value = false
			set.value = { paths: ['/Photos/03_March', '/Photos/Zermatt'], subfolders: true }
			expect(done.endOffer.value).toBeNull()
			set.value = { paths: ['/Photos/03_March'], subfolders: true }
			rows.value = [row({ ...MARCH, permissions: 0 }), row({ ...DAY, permissions: 0 })]
			expect(done.endOffer.value).toBeNull()
		})
	})

	// spec: BROWSE-003.10
	it('gives the end offer of one folder its state and done line', () => {
		const { done, rows } = flow()
		expect(done.endOffer.value).toEqual({ state: 'open', doneLine: null })

		rows.value = [doneRow({ fileId: 7, path: '/Photos/Trip' }), SKITAG]
		expect(done.endOffer.value).toEqual({ state: 'done', doneLine: expect.stringMatching(/^Done \d{4}-\d{2}-\d{2} · by Andy$/) })
	})
})
