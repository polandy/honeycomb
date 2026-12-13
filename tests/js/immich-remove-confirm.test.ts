// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { WriteCheck } from '../../src/logic/immich-write-run.ts'

import { describe, expect, it, vi } from 'vitest'
import { useImmichRemoveConfirm } from '../../src/immich/immich-remove-confirm.ts'
import { fakeCopy, flushed, SELECTION } from './immich-copy-fixtures.ts'

/** Immich's check of the assets, `shared` of them in the album of that name. */
function checked(assetIds: readonly string[], shared: Record<string, string> = {}, canDelete = true): WriteCheck {
	return { assets: assetIds.map((assetId) => ({ assetId, updatedAt: 'u', rating: null, favorite: false, trashed: false, archived: false, sharedAlbum: shared[assetId] === undefined ? null : { name: shared[assetId]!, others: 2 }, stackSize: null })), canDelete }
}

describe('the removal confirmation', () => {
	// spec: IMMICH-009.3
	it('checks the assets in blocks of 100 and names each shared album once', async () => {
		const asked: number[] = []
		const confirm = useImmichRemoveConfirm({ originalsProtected: false, check: async (_connectionId, assetIds) => {
			asked.push(assetIds.length)
			return checked(assetIds, { a0: 'Family', a1: 'Family', a120: 'Club' })
		} })
		const start = vi.fn()

		const pictures = Array.from({ length: 150 }, (_, index) => ({ assetIds: [`a${index}`] }))
		const opening = confirm.ask('family', pictures, start)
		confirm.confirm()
		await opening

		expect(start).not.toHaveBeenCalled()
		expect(asked).toEqual([100, 50])
		expect(confirm.count.value).toBe(150)
		expect(confirm.albums.value.map(({ name }) => name)).toEqual(['Family', 'Club'])
		confirm.confirm()
		expect(start).toHaveBeenCalledOnce()
		expect(confirm.open.value).toBe(false)
	})

	// spec: IMMICH-009.4, IMMICH-009.16
	it('starts nothing on Cancel, after a failed check, or while the originals are protected', async () => {
		const start = vi.fn()
		const failing = useImmichRemoveConfirm({ originalsProtected: false, check: async () => Promise.reject(new Error('Immich is down')) })
		const shielded = useImmichRemoveConfirm({ originalsProtected: true, check: async (_connectionId, ids) => checked(ids) })
		const cancelled = useImmichRemoveConfirm({ originalsProtected: false, check: async (_connectionId, ids) => checked(ids) })

		await failing.ask('family', [{ assetIds: ['a'] }], start)
		failing.confirm()
		await shielded.ask('family', [{ assetIds: ['a'] }], start)
		await cancelled.ask('family', [{ assetIds: ['a'] }], start)
		cancelled.cancel()
		cancelled.confirm()
		await cancelled.ask('family', [], start)

		expect(start).not.toHaveBeenCalled()
		expect([failing.open.value, failing.failed.value]).toEqual([true, true])
		expect([shielded.open.value, shielded.allowed]).toEqual([false, false])
		expect(cancelled.open.value).toBe(false)
	})
})

describe('the In Nextcloud photos', () => {
	// spec: IMMICH-009.17, IMMICH-009.18
	it('marks the listing\'s and this run\'s verified assets, not the removed ones, and removes later tiles each by its asset', async () => {
		const { copy, removals } = fakeCopy()
		await copy.flow.start('family', SELECTION, 'Trip')
		await flushed()
		await copy.flow.toNames()
		copy.flow.copy()
		await flushed()

		expect([copy.inNextcloud({ assetId: 'r' }), copy.inNextcloud({ assetId: 'zz', inNextcloud: true }), copy.inNextcloud({ assetId: 'zz' })]).toEqual([true, true, false])
		copy.job.dismiss()
		copy.removeLater('family', [{ assetId: 'zz', name: 'ZZ.jpg' }])
		await flushed()
		copy.confirm.confirm()
		await flushed()

		expect(removals).toEqual([['zz']])
		expect(copy.inNextcloud({ assetId: 'zz', inNextcloud: true })).toBe(false)
		expect(copy.job.run.value!.items).toEqual([{ key: 'zz', label: 'ZZ.jpg', assetIds: ['zz'], state: 'removed', reason: null }])
	})
})
