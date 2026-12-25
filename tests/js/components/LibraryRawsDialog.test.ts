// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { LibraryRawsApi } from '../../../src/trash/library-raws-flow.ts'
import type { RejectsStart, RescueFlag } from '../../../src/trash/library-rejects-flow.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import LibraryRawsDialog from '../../../src/components/LibraryRawsDialog.vue'
import { useLibraryRaws } from '../../../src/trash/library-raws-flow.ts'
import { rawFolder, rawPair } from '../logic/raw-folders.ts'
import { DialogStub } from './stubs.ts'

const FOLDERS = [
	rawFolder(11, '/Photos/Alps', [rawPair(100), rawPair(110, { keepRaw: true })]),
	rawFolder(12, '/Photos/Beach', [rawPair(200)]),
	rawFolder(14, '/Photos/Locked', [rawPair(400)], { writable: false }),
]
const START: RejectsStart = { scope: 'level', folder: null, level: { path: '/Photos', name: 'Photos' }, roots: ['/Photos'] }

async function opened(start: RejectsStart = START, api: Partial<LibraryRawsApi> = {}) {
	const startDelete = vi.fn()
	const flow = useLibraryRaws({
		list: vi.fn(async () => ({ folders: FOLDERS, truncated: true })),
		saveFlags: vi.fn(async (items: readonly RescueFlag[]) => ({ saved: items.map((item) => item.fileId), skipped: [] })),
		keepRaws: vi.fn(async () => ({})),
		...api,
	}, { toastError: vi.fn(), startDelete, refresh: vi.fn(), check: vi.fn(async () => ({ passed: [], skipped: [] })) })
	const wrapper = mount(LibraryRawsDialog, { props: { flow }, global: { stubs: { NcDialog: DialogStub } } })
	await flow.start(start)
	await flushPromises()
	return { flow, wrapper, startDelete }
}

function button(wrapper: Awaited<ReturnType<typeof opened>>['wrapper'], label: string) {
	const found = wrapper.findAll('button').find((each) => each.text() === label || each.attributes('aria-label') === label)
	if (found === undefined) {
		throw new Error(`No button ${label}`)
	}
	return found
}

describe('LibraryRawsDialog', () => {
	// spec: DELETE-006.7
	it('offers the level and the whole library with their RAWs, the done switch fixed on and the cap note', async () => {
		const { wrapper } = await opened()

		expect(wrapper.find('[role="dialog"]').attributes('name')).toBe('Remove RAWs')
		expect(wrapper.findAll('input[type="radio"]')).toHaveLength(2)
		expect(wrapper.text()).toContain('Photos and subfolders')
		expect(wrapper.text()).toContain('2 RAWs')
		expect(wrapper.text()).toContain('Only folders marked done')
		expect(wrapper.text()).toContain('Only the first RAWs are listed; remove again for the rest.')
	})

	// spec: DELETE-006.7, DELETE-006.9
	it('walks the table to the summary, which names what stays and moves the RAWs', async () => {
		const { wrapper, startDelete, flow } = await opened()
		await button(wrapper, 'Continue').trigger('click')

		expect(wrapper.text()).toContain('Choose the folders')
		expect(wrapper.text()).toContain('Locked (read-only)')
		expect(wrapper.findAll('input[type="checkbox"]')).toHaveLength(2)
		await button(wrapper, 'Review Beach…').trigger('click')
		expect(wrapper.text()).toContain('RAW will be removed (1)')
		await button(wrapper, 'Back to the folders').trigger('click')
		await button(wrapper, 'Continue: 2 RAWs').trigger('click')
		expect(wrapper.text()).toContain('Move the RAWs to the trash bin?')
		expect(wrapper.text()).toContain('Not touched: Locked (read-only)')
		expect(wrapper.text()).toContain('The JPEGs, their decisions and every photo marked Keep RAW stay.')
		expect(wrapper.text()).not.toContain('Type remove to confirm')
		await button(wrapper, 'Remove RAWs of 2 photos').trigger('click')
		await flushPromises()

		expect(startDelete.mock.calls[0]?.[0].map((picture: { id: number }) => picture.id)).toEqual([100, 200])
		expect(flow.step.value).toBe('closed')
	})

	// spec: DELETE-006.9
	it('holds the whole library until remove is typed', async () => {
		const { wrapper, flow } = await opened({ ...START, scope: 'library', level: null })
		flow.toTable()
		flow.toSummary()
		await flushPromises()

		expect(wrapper.text()).toContain('Type remove to confirm')
		expect(button(wrapper, 'Remove RAWs of 2 photos').attributes('aria-disabled')).toBe('true')
		await wrapper.find('input[type="text"]').setValue('remove')
		expect(button(wrapper, 'Remove RAWs of 2 photos').attributes('aria-disabled')).toBeUndefined()
	})

	// spec: DELETE-006.8, DELETE-006.10
	it('opens a row at its two groups, moves a tapped photo to the other group and keeps every RAW', async () => {
		const { wrapper, flow } = await opened({ ...START, scope: 'folder', folder: { path: '/Photos/Alps', name: 'Alps' } })

		expect(wrapper.find('[role="dialog"]').attributes('name')).toBe('RAWs of Alps')
		expect(wrapper.text()).toContain('RAW will be removed (1)')
		expect(wrapper.text()).toContain('RAW stays (Keep RAW) (1)')
		await button(wrapper, 'IMG_100.JPG').trigger('click')
		await flushPromises()
		expect(wrapper.text()).toContain('RAW will be removed (0)')
		expect(wrapper.text()).toContain('None')
		expect(button(wrapper, 'Remove RAWs of 0 photos').attributes('aria-disabled')).toBe('true')
		await button(wrapper, 'Keep all RAWs').trigger('click')
		await flushPromises()
		expect(flow.step.value).toBe('closed')
	})

	// spec: DELETE-006.4
	it('says when the listing failed and tries again', async () => {
		const list = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue({ folders: FOLDERS, truncated: false })
		const { wrapper } = await opened(START, { list })

		expect(wrapper.text()).toContain('Could not list the RAWs.')
		await button(wrapper, 'Try again').trigger('click')
		await flushPromises()
		expect(wrapper.text()).toContain('Which RAWs?')
	})
})
