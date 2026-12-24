// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SidecarFailure } from '../../../src/logic/sidecar-sync.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, ref } from 'vue'
import { EDIT_CONTEXT } from '../../../src/edit/edit-context.ts'
import { useGridPaste } from '../../../src/edit/use-grid-paste.ts'
import { deferred, exposed, fakeEditContext, photo, writeOf } from './edit-fakes.ts'

/** The grid's paste over a selection; writes wait until told. */
function setup({ withContext = true } = {}) {
	const gate = deferred<readonly SidecarFailure[]>()
	const { context, calls } = fakeEditContext({ write: () => gate.promise })
	const selected = ref([photo(1), photo(2)])
	const readOnly = ref(new Set<string>())
	const searching = ref(false)
	const note = vi.fn()
	let pasting: ReturnType<typeof useGridPaste> | undefined
	mount(defineComponent({ setup() {
		pasting = useGridPaste({ selected: () => selected.value, writabilityOf: ({ baseName }) => (readOnly.value.has(baseName) ? 'readOnly' : 'writable'), offers: () => !searching.value, note })
		return () => null
	} }), { global: { provide: withContext ? { [EDIT_CONTEXT as symbol]: context } : {} } })
	const copy = () => context.clipboard.copy(writeOf(exposed(1)), 'IMG_9', new Set(['exposure']))
	return { pasting: pasting!, context, calls, selected, readOnly, searching, note, gate, copy }
}

describe('Paste settings of the grid', () => {
	// spec: EDIT-006.11, EDIT-006.12
	it('says why it cannot run, and starts nothing then', () => {
		const { pasting, selected, readOnly, copy, calls } = setup()
		pasting.start()
		expect(pasting.blocked.value).toBe('Copy settings first')
		copy()
		expect(pasting.blocked.value).toBeNull()
		readOnly.value = new Set(['IMG_1'])
		expect(pasting.blocked.value).toBeNull()
		readOnly.value = new Set(['IMG_1', 'IMG_2'])
		expect(pasting.blocked.value).toBe('None of the selected photos can be edited')
		pasting.start()
		selected.value = []
		expect(pasting.blocked.value).toBe('Select photos first')
		pasting.start()

		expect(calls.writes).toEqual([])
	})

	// spec: EDIT-006.12
	it('pastes onto the selection and names the job while it runs', async () => {
		const { pasting, copy, calls, gate, note, context } = setup()
		copy()
		pasting.start()
		await flushPromises()
		expect(pasting.blocked.value).toBe('Paste settings is running')
		pasting.start()
		gate.resolve([])
		await flushPromises()

		expect(calls.writes.map(([change]) => change!.name)).toEqual(['IMG_1', 'IMG_2'])
		expect(note).toHaveBeenCalledTimes(1)
		expect(context.pasteJob.phase.value).toBe('done')
		expect(pasting.blocked.value).toBeNull()
	})

	it('is offered neither over search results nor without the editing', () => {
		const { pasting, searching } = setup()
		expect(pasting.offered.value).toBe(true)
		searching.value = true
		expect(pasting.offered.value).toBe(false)
		expect(setup({ withContext: false }).pasting.offered.value).toBe(false)
	})
})
