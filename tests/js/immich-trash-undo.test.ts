// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { WriteResult, WrittenState } from '../../src/logic/immich-write-plan.ts'
import type { WriteRequest } from '../../src/logic/immich-write-run.ts'
import type { ToastAction } from '../../src/shared/toast.ts'

import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useTrashUndo } from '../../src/immich/immich-trash-undo.ts'
import { logger } from '../../src/shared/logger.ts'

const TRASHED: WrittenState = { flag: 'rejected', rating: 2, immichRating: 2 }
const RESTORED: WrittenState = { flag: 'unflagged', rating: 2, immichRating: 2 }
const ids = (count: number) => Array.from({ length: count }, (_, index) => `a${index}`)
const trashed = (assetIds: readonly string[]) => new Map(assetIds.map((assetId) => [assetId, TRASHED]))

afterEach(() => {
	vi.restoreAllMocks()
})

/** The undo on a write endpoint that fails the assets named `refused`. */
function undoOn(write: (connectionId: string, requests: readonly WriteRequest[]) => Promise<WriteResult[]> = writesAllBut()) {
	const toast = { show: vi.fn(), showError: vi.fn() }
	const restored = vi.fn()
	const sent = vi.fn(write)
	return { undo: useTrashUndo({ write: sent, toast, restored }), toast, restored, sent }
}

/** A write endpoint that writes every asset but the refused ones. */
function writesAllBut(...refused: string[]) {
	return (_connectionId: string, requests: readonly WriteRequest[]) => Promise.resolve(requests.map(({ assetId }): WriteResult => refused.includes(assetId) ? { assetId, state: 'failed', error: 'scope' } : { assetId, state: 'written' }))
}

/** Takes the offered toast's *Undo*. */
async function takeUndo(toast: { show: ReturnType<typeof vi.fn> }) {
	(toast.show.mock.calls[0]![1] as ToastAction).run()
	await flushPromises()
}

describe('useTrashUndo', () => {
	// spec: IMMICH-004.33
	it('offers Undo after a trash, which restores and unflags the assets in blocks of 100 and says how many it restored', async () => {
		const { undo, toast, restored, sent } = undoOn()

		undo.offer('family', trashed(ids(250)))
		expect(toast.show).toHaveBeenCalledExactlyOnceWith('Moved 250 pictures to the Immich trash', { label: 'Undo', run: expect.any(Function) })
		await takeUndo(toast)

		expect(sent.mock.calls.map(([connectionId, requests]) => [connectionId, requests.length])).toEqual([['family', 100], ['family', 100], ['family', 50]])
		expect(sent.mock.calls[0]![1][0]).toEqual({ assetId: 'a0', restore: true, unflag: true, immichRating: 2 })
		expect(restored).toHaveBeenCalledExactlyOnceWith('family', new Map(ids(250).map((assetId) => [assetId, RESTORED])))
		expect(toast.show).toHaveBeenLastCalledWith('Restored 250 pictures from the Immich trash')
		expect(toast.showError).not.toHaveBeenCalled()
	})

	// spec: IMMICH-004.33
	it('keeps an asset Immich does not restore rejected and names it in the error toast', async () => {
		const { undo, toast, restored } = undoOn(writesAllBut('a1'))

		undo.offer('family', trashed(ids(3)))
		await takeUndo(toast)

		expect(restored).toHaveBeenCalledExactlyOnceWith('family', new Map([['a0', RESTORED], ['a2', RESTORED]]))
		expect(toast.showError).toHaveBeenCalledExactlyOnceWith('Could not restore 1 picture from the Immich trash. It stays rejected.')
		expect(toast.show).toHaveBeenCalledTimes(1)
	})

	// spec: IMMICH-004.33
	it('fails every asset once a request fails, logs it and restores none', async () => {
		const error = vi.spyOn(logger, 'error').mockImplementation(() => {})
		const down = new Error('unreachable')
		const { undo, toast, restored } = undoOn(() => Promise.reject(down))

		undo.offer('family', trashed(ids(2)))
		await takeUndo(toast)

		expect(restored).not.toHaveBeenCalled()
		expect(toast.showError).toHaveBeenCalledExactlyOnceWith('Could not restore 2 pictures from the Immich trash. They stay rejected.')
		expect(error).toHaveBeenCalledWith('Could not restore the pictures from the Immich trash', { error: down })
	})

	// spec: IMMICH-004.33
	it('offers nothing when the write trashed nothing', () => {
		const { undo, toast } = undoOn()

		undo.offer('family', new Map())

		expect(toast.show).not.toHaveBeenCalled()
	})
})
