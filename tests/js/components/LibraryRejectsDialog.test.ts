// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { RejectFolder } from '../../../src/logic/library-rejects.ts'
import type { LibraryRejectsApi, RejectsStart, RescueFlag } from '../../../src/trash/library-rejects-flow.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ConfirmDialog from '../../../src/components/ConfirmDialog.vue'
import LibraryRejectsDialog from '../../../src/components/LibraryRejectsDialog.vue'
import { useLibraryRejects } from '../../../src/trash/library-rejects-flow.ts'
import { DialogStub } from './stubs.ts'

const MB = 1024 * 1024

function folder(fileId: number, path: string, count: number, first: number, overrides: Partial<RejectFolder> = {}): RejectFolder {
	const pictures = Array.from({ length: count }, (_, index) => ({
		members: [{ fileId: first + index, name: `IMG_${first + index}.CR2`, size: 3 * MB, etag: 'r' }, { fileId: first + index + 50, name: `IMG_${first + index}.JPG`, size: MB, etag: 'j' }],
		sidecars: index === 0 ? [{ fileId: first + index + 90, name: `IMG_${first + index}.CR2.xmp`, size: 0, etag: 'x' }] : [],
		keepRaw: false,
	}))
	return { fileId, path, done: false, shared: false, writable: true, pictures, ...overrides }
}

const FOLDERS = [
	folder(11, '/Photos/Alps', 2, 100),
	folder(12, '/Photos/Beach', 1, 200),
	folder(13, '/Photos/Lena', 1, 300, { shared: true }),
	folder(14, '/Photos/Locked', 1, 400, { writable: false }),
]
const START: RejectsStart = { scope: 'level', folder: null, level: { path: '/Photos', name: 'Photos' }, roots: ['/Photos'] }

async function opened(api: Partial<LibraryRejectsApi> = {}, start: RejectsStart = START, startDelete = vi.fn()) {
	const flow = useLibraryRejects({
		list: vi.fn(async () => ({ folders: FOLDERS, truncated: false })),
		saveFlags: vi.fn(async (items: readonly RescueFlag[]) => ({ saved: items.map((item) => item.fileId), skipped: [] })),
		...api,
	}, { toastError: vi.fn(), startDelete })
	const wrapper = mount(LibraryRejectsDialog, { props: { flow }, global: { stubs: { NcDialog: DialogStub } } })
	await flow.start(start)
	await flushPromises()
	return { flow, wrapper }
}

function button(wrapper: Awaited<ReturnType<typeof opened>>['wrapper'], label: string) {
	const found = wrapper.findAll('button').find((each) => each.text() === label || each.attributes('aria-label') === label)
	if (found === undefined) {
		throw new Error(`No button ${label}`)
	}
	return found
}

describe('LibraryRejectsDialog', () => {
	// spec: DELETE-005.7
	it('offers the level and the whole library with counts, the switches off, the read-only folder and the XMP note', async () => {
		const { wrapper } = await opened()

		expect(wrapper.find('[role="dialog"]').attributes('name')).toBe('Delete rejected photos')
		const radios = wrapper.findAll('input[type="radio"]')
		expect(radios).toHaveLength(2)
		expect(wrapper.text()).toContain('Photos and subfolders')
		expect(wrapper.text()).toContain('Whole library')
		expect((radios[0]!.element as HTMLInputElement).checked).toBe(true)
		expect(wrapper.text()).toContain('Include folders shared by you')
		expect(wrapper.text()).toContain('Lena is shared by you: the people you share it with lose the photos too.')
		expect(wrapper.text()).toContain('Only folders marked done')
		expect(wrapper.text()).toContain('3 stay')
		expect(wrapper.text()).toContain('Locked is skipped: you may not delete there.')
		expect(wrapper.text()).toContain('Rejects saved only in XMP sidecars are not included.')
	})

	// spec: DELETE-005.2
	it('offers the folder alone when opened from a row', async () => {
		const { wrapper, flow } = await opened({}, { ...START, scope: 'folder', folder: { path: '/Photos/Beach', name: 'Beach' } })

		expect(wrapper.text()).toContain('Only Beach')
		expect(flow.scope.value).toBe('folder')
	})

	// spec: DELETE-005.8, DELETE-005.9
	it('rescues a picture in the review and summarises what moves and what stays', async () => {
		const { wrapper, flow } = await opened()
		await button(wrapper, 'Continue').trigger('click')

		await button(wrapper, 'IMG_200.CR2').trigger('click')
		await flushPromises()
		expect(wrapper.text()).toContain('Rescued')
		expect(button(wrapper, 'IMG_200.CR2').attributes('aria-pressed')).toBe('true')
		await button(wrapper, 'Continue: delete 2').trigger('click')

		expect(flow.step.value).toBe('summary')
		expect(wrapper.findComponent(ConfirmDialog).props()).toMatchObject({ focusCancel: true, danger: true, confirmLabel: 'Move 5 files to trash' })
		expect(wrapper.text()).toContain('2 pairs (JPEG + RAW) · 0 singles · 1 XMP sidecar. Every photo goes with all of its files.')
		expect(wrapper.text()).toContain('Alps (2)')
		expect(wrapper.text()).toContain('Not touched: Lena (shared), Locked (read-only).')
		expect(wrapper.text()).toContain('Files move to the Nextcloud trash bin')
		expect(wrapper.find('input[type="text"]').exists()).toBe(false)
	})

	// spec: DELETE-005.20
	it('asks for each tile the small grid tier of its own picture, in every folder', async () => {
		const { wrapper } = await opened()
		await button(wrapper, 'Continue').trigger('click')

		const sources = wrapper.findAll('.rejects-review img').map((image) => new URL(image.attributes('src')!, 'https://cloud.example').searchParams)
		expect(sources.map((params) => [params.get('fileId'), params.get('size')])).toEqual([['100', '256'], ['101', '256'], ['200', '256']])
	})

	// spec: DELETE-005.9
	it('names no untouched folder when the scope leaves none out', async () => {
		const { wrapper, flow } = await opened({ list: vi.fn(async () => ({ folders: FOLDERS.slice(0, 2), truncated: false })) })
		flow.toReview()
		flow.toSummary()
		await flushPromises()

		expect(wrapper.text()).toContain('Alps (2), Beach (1)')
		expect(wrapper.text()).not.toContain('Not touched')
	})

	// spec: DELETE-005.10
	it('asks for the typed word for the whole library', async () => {
		const { wrapper, flow } = await opened()
		flow.scope.value = 'library'
		flow.toReview()
		flow.toSummary()
		await flushPromises()

		expect(wrapper.findComponent(ConfirmDialog).props('confirmBlocked')).toBe('Type the word above first')
		const field = wrapper.find('input[type="text"]')
		expect([field.attributes('autocapitalize'), field.attributes('autocorrect')]).toEqual(['none', 'off'])
		await field.setValue('Delete')
		expect(wrapper.findComponent(ConfirmDialog).props('confirmBlocked')).toBeNull()
	})

	// spec: DELETE-005.11, DELETE-005.23
	it('Move N files hands the run to the background job and closes the dialog', async () => {
		const startDelete = vi.fn()
		const { wrapper, flow } = await opened({}, START, startDelete)
		flow.toReview()
		flow.toSummary()
		await flushPromises()

		await button(wrapper, 'Move 8 files to trash').trigger('click')
		await flushPromises()

		expect(startDelete.mock.calls[0]![0].map(({ id }: { id: number }) => id)).toEqual([100, 101, 200])
		expect(flow.step.value).toBe('closed')
		expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
	})

	// spec: DELETE-005.6
	it('says when the listing failed or was capped', async () => {
		const list = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ folders: FOLDERS, truncated: true })
		const { wrapper } = await opened({ list })

		expect(wrapper.text()).toContain('Could not list the rejected photos.')
		await button(wrapper, 'Try again').trigger('click')
		await flushPromises()
		expect(wrapper.text()).toContain('Only the first rejected photos are listed; delete again for the rest.')
	})
})
