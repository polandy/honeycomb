// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { FOLDER_PAIRS_PAGE, useFolderPairs } from '../../../src/duplicates/folder-pairs-run.ts'
import { pair } from '../folder-pairs-fixtures.ts'

describe('useFolderPairs', () => {
	// spec: DUPLICATES-004.14
	it('is not loaded before the first page arrives and then lists the pairs', async () => {
		const pairs = vi.fn(async () => ({ pairs: [pair('1')], total: 1 }))
		const run = useFolderPairs({ pairs })
		expect(run.loaded.value).toBe(false)
		expect(run.failed.value).toBe(false)

		await run.open()

		expect(run.loaded.value).toBe(true)
		expect(run.pairs.value.map(({ id }) => id)).toEqual(['1'])
		expect(pairs).toHaveBeenCalledExactlyOnceWith(0, FOLDER_PAIRS_PAGE)
	})

	// spec: DUPLICATES-004.14
	it('appends the next pages and drops a pair it already lists', async () => {
		const pairs = vi.fn(async (offset: number) => offset === 0 ? { pairs: [pair('1'), pair('2')], total: 3 } : { pairs: [pair('2'), pair('3')], total: 3 })
		const run = useFolderPairs({ pairs })

		await run.open()

		expect(run.pairs.value.map(({ id }) => id)).toEqual(['1', '2', '3'])
		expect(pairs).toHaveBeenLastCalledWith(2, FOLDER_PAIRS_PAGE)
	})

	// spec: DUPLICATES-004.14
	it('says a first page that fails is not loaded and failed, and loads again on a retry', async () => {
		const pairs = vi.fn(async () => ({ pairs: [pair('1')], total: 1 }))
		pairs.mockRejectedValueOnce(new Error('offline'))
		const run = useFolderPairs({ pairs })

		await run.open()
		expect(run.failed.value).toBe(true)
		expect(run.loaded.value).toBe(false)

		await run.reload()
		expect(run.failed.value).toBe(false)
		expect(run.loaded.value).toBe(true)
		expect(run.pairs.value).toHaveLength(1)
	})

	// spec: DUPLICATES-004.14
	it('keeps the pairs shown when a later page fails and says nothing failed', async () => {
		const pairs = vi.fn(async (offset: number) => {
			if (offset > 0) {
				throw new Error('offline')
			}
			return { pairs: [pair('1')], total: 5 }
		})
		const run = useFolderPairs({ pairs })

		await run.open()

		expect(run.pairs.value).toHaveLength(1)
		expect(run.loaded.value).toBe(true)
		expect(run.failed.value).toBe(false)
	})

	it('stops at an empty later page', async () => {
		const pairs = vi.fn(async (offset: number) => offset === 0 ? { pairs: [pair('1')], total: 9 } : { pairs: [], total: 9 })
		const run = useFolderPairs({ pairs })

		await run.open()

		expect(pairs).toHaveBeenCalledTimes(2)
	})

	it('drops the pages of an older listing', async () => {
		const first: { release: () => void } = { release: () => {} }
		const pairs = vi.fn(async (_offset: number) => ({ pairs: [pair(String(pairs.mock.calls.length))], total: 1 }))
		pairs.mockImplementationOnce(async () => {
			await new Promise<void>((resolve) => {
				first.release = resolve
			})
			return { pairs: [pair('old')], total: 1 }
		})
		const run = useFolderPairs({ pairs })

		const older = run.open()
		await run.reload()
		first.release()
		await older

		expect(run.pairs.value.map(({ id }) => id)).toEqual(['2'])
	})
})
