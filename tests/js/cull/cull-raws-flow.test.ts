// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Decision } from '../../../src/logic/decision.ts'
import type { FolderRow } from '../../../src/logic/folder-row.ts'
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'

import { describe, expect, it, vi } from 'vitest'
import { useCullRaws } from '../../../src/cull/cull-raws-flow.ts'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { DEFAULT_PAIRING_SETTINGS } from '../../../src/logic/pairing.ts'
import { listingEntry, pictureOf } from '../logic/listing-entries.ts'

function pair(id: number): Picture<ListingEntry> {
	return pictureOf(listingEntry(id, `/Trip/P${id}.NEF`, { size: 1000 }), listingEntry(id + 100, `/Trip/P${id}.jpg`))
}

const ROW = { fileId: 7, path: '/Trip' } as FolderRow
const DONE = { by: 'admin', at: 1, photos: 3, rawsKeptAt: 2 }

function setup(options: { pictures?: Picture<ListingEntry>[], afterCheck?: (all: readonly Picture<ListingEntry>[]) => void, keepFails?: boolean } = {}) {
	const pictures = options.pictures ?? [pair(1), pair(2), pair(3)]
	const marked = new Set<Picture<ListingEntry>>()
	const calls: string[] = []
	const start = vi.fn((_queued: unknown, _names: ReadonlyMap<number, string>) => {
		calls.push('start')
		return Promise.resolve()
	})
	const keepRaws = vi.fn(() => (options.keepFails === true ? Promise.reject(new Error('down')) : Promise.resolve(DONE)))
	const refresh = vi.fn(() => Promise.resolve())
	const toastError = vi.fn()
	const check = vi.fn((all: readonly Picture<ListingEntry>[]) => {
		options.afterCheck?.(all)
		return Promise.resolve({ passed: [...all], skipped: [] as never[] })
	})
	const flow = useCullRaws({
		pictures: () => pictures,
		decisionOf: (picture): Decision => ({ ...UNDECIDED, keepRaw: marked.has(picture) }),
		flush: () => {
			calls.push('flush')
			return Promise.resolve()
		},
		check,
		start,
		folderMode: () => DEFAULT_PAIRING_SETTINGS.folderMode,
		keepRaws,
		refresh,
		toastError,
	})
	return { flow, pictures, marked, start, keepRaws, refresh, toastError, check, calls }
}

describe('useCullRaws', () => {
	// spec: FOLDERS-008.28
	it('queues the RAW of each removable pair after the writes are flushed, never a Keep RAW pair', async () => {
		const { flow, pictures, marked, start, calls } = setup()
		marked.add(pictures[1]!)

		await flow.apply('remove', ROW)

		expect(calls).toEqual(['flush', 'start'])
		const queued = start.mock.calls[0]![0] as { id: number, keep: number[] }[]
		expect(queued.map((each) => each.id)).toEqual([1, 3])
		expect(queued.map((each) => each.keep)).toEqual([[101], [103]])
		expect(start.mock.calls[0]![1].get(1)).toBe('P1.NEF')
	})

	// spec: FOLDERS-008.34
	it('drops a pair marked Keep RAW while the check ran, even when the check passes it', async () => {
		const { flow, pictures, marked, start } = setup({ afterCheck: (all) => {
			marked.add(all[0]!)
		} })

		await flow.apply('remove', ROW)

		const queued = start.mock.calls[0]![0] as { id: number }[]
		expect(queued.map((each) => each.id)).toEqual([2, 3])
		expect(pictures).toHaveLength(3)
	})

	// spec: FOLDERS-008.28
	it('queues nothing when no pair is removable', async () => {
		const { flow, marked, pictures, start, check } = setup()
		pictures.forEach((picture) => marked.add(picture))

		await flow.apply('remove', ROW)

		expect(start).not.toHaveBeenCalled()
		expect(check).not.toHaveBeenCalled()
	})

	// spec: FOLDERS-008.29
	it('keeps every RAW on the done mark and shows the answer', async () => {
		const { flow, keepRaws, refresh, start } = setup()

		await flow.apply('keep', ROW)

		expect(keepRaws).toHaveBeenCalledWith(7)
		expect(refresh).toHaveBeenCalledOnce()
		expect(start).not.toHaveBeenCalled()
	})

	// spec: FOLDERS-008.29
	it('says so when the keep did not save, and leaves the folder under RAWs to decide', async () => {
		const { flow, refresh, toastError } = setup({ keepFails: true })

		await flow.apply('keep', ROW)

		expect(refresh).not.toHaveBeenCalled()
		expect(toastError).toHaveBeenCalledWith('Could not keep the RAWs; the folder stays under RAWs to decide.')
	})

	// spec: FOLDERS-008.30
	it.each([['later'], [null]] as const)('does nothing more for %s', async (choice) => {
		const { flow, start, keepRaws, check } = setup()

		await flow.apply(choice, ROW)

		expect(start).not.toHaveBeenCalled()
		expect(keepRaws).not.toHaveBeenCalled()
		expect(check).not.toHaveBeenCalled()
	})

	// spec: FOLDERS-008.28
	it('says how many photos kept their RAW when the check skipped some', async () => {
		const { toastError, pictures } = setup()
		const skipping = useCullRaws({ pictures: () => pictures, decisionOf: () => UNDECIDED, flush: () => Promise.resolve(), check: (all) => Promise.resolve({ passed: [all[0]!], skipped: [{ picture: all[1]!, reason: 'changed' }, { picture: all[2]!, reason: 'changed' }] }), start: () => Promise.resolve(), folderMode: () => DEFAULT_PAIRING_SETTINGS.folderMode, keepRaws: vi.fn(), refresh: vi.fn(), toastError })

		await skipping.apply('remove', ROW)

		expect(toastError).toHaveBeenCalledWith('2 photos kept their RAW: they changed or their JPEG sidecar could not be written.')
	})
})
