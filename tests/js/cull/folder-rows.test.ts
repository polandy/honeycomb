// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { useFolderRows } from '../../../src/cull/folder-rows.ts'
import { COUNT_STATE } from '../../../src/logic/decision.ts'
import { row } from '../logic/folder-fixtures.ts'

/** The cull's folder rows with the count's two sources as plain flags the test sets by hand, no time and no network. */
function setup(start: { reading?: boolean, open?: boolean } = {}) {
	const reading = ref(start.reading ?? false)
	const open = ref(start.open ?? false)
	return { reading, open, ...useFolderRows({ reading: () => reading.value, open: () => open.value }) }
}

describe('useFolderRows', () => {
	// spec: DECISIONS-002.26
	it('starts without rows and holds the count final before the first take', () => {
		const { rows, countState } = setup({ open: true })
		expect(rows()).toEqual([])
		expect(countState.value).toBe(COUNT_STATE.FINAL)
	})

	// spec: DECISIONS-002.26
	it('says settling while the sidecars are still read, even of settled rows', () => {
		const { take, countState } = setup({ reading: true })
		take(() => [row()], () => true, () => false)
		expect(countState.value).toBe(COUNT_STATE.SETTLING)
	})

	// spec: DECISIONS-002.26
	it('says settling while the taken rows are not settled yet', () => {
		const { take, countState } = setup({ open: true })
		take(() => [row()], () => false, () => false)
		expect(countState.value).toBe(COUNT_STATE.SETTLING)
	})

	// spec: DECISIONS-002.26
	it('says unknown when the rows of an open folder set cannot be read', () => {
		const { take, countState } = setup({ open: true })
		take(() => [row()], () => true, () => true)
		expect(countState.value).toBe(COUNT_STATE.UNKNOWN)
	})

	// spec: DECISIONS-002.26
	it('says final when the rows of a closed folder set cannot be read', () => {
		const { take, countState } = setup({ open: false })
		take(() => [row()], () => true, () => true)
		expect(countState.value).toBe(COUNT_STATE.FINAL)
	})

	// spec: DECISIONS-002.26
	it('says final when the rows of an open folder set are read without failing', () => {
		const { take, countState } = setup({ open: true })
		take(() => [row()], () => true, () => false)
		expect(countState.value).toBe(COUNT_STATE.FINAL)
	})

	// spec: DECISIONS-002.26
	it('lets the count follow the sources and the taken rows as they change', () => {
		const { reading, open, take, countState } = setup({ reading: true, open: true })
		expect(countState.value).toBe(COUNT_STATE.SETTLING)

		take(() => [row()], () => false)
		reading.value = false
		expect(countState.value).toBe(COUNT_STATE.SETTLING)

		open.value = false
		take(() => [row()], () => true)
		expect(countState.value).toBe(COUNT_STATE.FINAL)
	})

	// spec: DECISIONS-002.26
	it('reads the taken rows and their state anew after one take', () => {
		const { open, take, rows, countState } = setup({ open: true })
		const taken = ref([row({ fileId: 1 })])
		const settled = ref(false)
		const failed = ref(false)
		take(() => taken.value, () => settled.value, () => failed.value)
		expect(countState.value).toBe(COUNT_STATE.SETTLING)

		taken.value = []
		expect(rows()).toEqual([])
		settled.value = true
		expect(countState.value).toBe(COUNT_STATE.FINAL)
		failed.value = true
		expect(countState.value).toBe(COUNT_STATE.UNKNOWN)
		open.value = false
		expect(countState.value).toBe(COUNT_STATE.FINAL)
		open.value = true
		expect(countState.value).toBe(COUNT_STATE.UNKNOWN)
	})

	it('takes rows, settled and failed defaulting to read and whole', () => {
		const { take, rows, countState } = setup({ open: true })
		const trip = row({ fileId: 7, path: '/Photos/Trip' })
		take(() => [trip])
		expect(rows()).toEqual([trip])
		// The defaults say read and whole, so the open folder set ends up final: not settled would say settling, failed would say unknown.
		expect(countState.value).toBe(COUNT_STATE.FINAL)
	})

	it('replaces the taken rows completely with every take', () => {
		const { take, rows } = setup()
		const first = row({ fileId: 1, path: '/Photos/First' })
		const second = row({ fileId: 2, path: '/Photos/Second' })
		const third = row({ fileId: 3, path: '/Photos/Third' })

		take(() => [first, second])
		expect(rows()).toEqual([first, second])
		take(() => [third])
		expect(rows()).toEqual([third])
		take(() => [])
		expect(rows()).toEqual([])
	})
})
