// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CopyQueue } from '../../src/logic/immich-copy-queue.ts'
import type { RemovalResult, RestoreResult } from '../../src/logic/immich-remove-queue.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { useImmichCopyJob } from '../../src/immich/immich-copy-job.ts'
import { restoreReasonText } from '../../src/immich/immich-restore-text.ts'
import { answerItem, createCopyQueue } from '../../src/logic/immich-copy-queue.ts'
import { serialiseCopy } from '../../src/logic/immich-copy-storage.ts'
import { answerBlock, createRemoval, removablePictures, REMOVAL_REASONS } from '../../src/logic/immich-remove-queue.ts'
import { RequestTimeoutError } from '../../src/logic/timed-request.ts'
import { fakeStorage } from './app-cull.ts'
import { queued } from './logic/immich-copy-fixtures.ts'

const KEY = 'honeycomb.immichCopy.alice'
const RESTORED = (assetIds: readonly string[]): RestoreResult[] => assetIds.map((assetId) => ({ assetId, state: 'restored' }))
const REMOVED = (assetIds: readonly string[]): RemovalResult[] => assetIds.map((assetId) => ({ assetId, state: 'removed' }))

/** A copy run of the keys whose removal ended, those in `kept` still in Immich. */
function moved(keys: readonly string[], kept: readonly string[] = []): CopyQueue {
	let queue = createCopyQueue('copy-1', 'family', '/Photos', keys.map((key) => queued(key)))
	for (const key of keys) {
		queue = answerItem(queue, key, { status: 'verified', folder: 'Photos', files: [`${key}.jpg`] })
	}
	const removal = answerBlock(createRemoval(removablePictures(queue)), keys, keys.map((key) => (kept.includes(key) ? { assetId: `id-${key}`, state: 'kept', reason: 'changed' } : { assetId: `id-${key}`, state: 'removed' })))
	return { ...queue, removal }
}

/** The job of the stored run, its restore answered by `answer`, the blocks it sent, and what is stored. */
function job(queue: CopyQueue, answer: (assetIds: readonly string[], call: number) => RestoreResult[] | Error | Promise<RestoreResult[]> = RESTORED) {
	const blocks: string[][] = []
	const removals: string[][] = []
	const stored: Record<string, string> = { [KEY]: serialiseCopy(queue) }
	const context = {
		copy: async () => Promise.reject(new Error('no copy here')),
		remove: async (_connectionId: string, assetIds: readonly string[]) => {
			removals.push([...assetIds])
			return REMOVED(assetIds)
		},
		restore: async (_connectionId: string, assetIds: readonly string[]) => {
			blocks.push([...assetIds])
			const answered = await answer(assetIds, blocks.length)
			if (answered instanceof Error) {
				throw answered
			}
			return answered
		},
		storage: fakeStorage(stored),
		user: 'alice',
	}
	const made = useImmichCopyJob(context)
	made.offerStored()
	return { made, blocks, removals, reload: () => {
		const again = useImmichCopyJob(context)
		again.offerStored()
		return again
	} }
}

/** Waits until the run ended. */
async function settled(made: ReturnType<typeof useImmichCopyJob>) {
	for (let tick = 0; tick < 50 && made.busy.value; tick++) {
		await flushPromises()
	}
}

describe('Restore in Immich', () => {
	// spec: IMMICH-009.22
	it('takes the removed photos back and ends as a copy whose removal is offered again', async () => {
		const { made, blocks, removals, reload } = job(moved(['a', 'b']))

		made.restore()
		expect(made.job.row()).toMatchObject({ title: 'Restoring 0 of 2 photos in Immich…', status: 'running', done: 0, total: 2, detail: '' })
		made.restore()
		await settled(made)

		expect(blocks).toEqual([['id-a', 'id-b']])
		expect(made.job.row()).toMatchObject({ title: 'Copied 2 photos to Nextcloud · restored in Immich', status: 'done', detail: 'The photos are back in Immich' })
		expect(made.run.value).toBeNull()
		expect(reload().headline.value).toBe('Copied 2 photos to Nextcloud · restored in Immich')
		made.startRemoval()
		await settled(made)
		expect(removals).toEqual([['id-a', 'id-b']])
		expect(made.headline.value).toBe('Moved 2 photos to Nextcloud · removed from Immich')
	})

	// spec: IMMICH-009.22
	it('sends only the removed photos, in blocks of at most 100 assets', async () => {
		const keys = Array.from({ length: 151 }, (_, index) => `p${index}`)
		const { made, blocks } = job(moved(keys, ['p3']))

		made.restore()
		await settled(made)

		expect(blocks.map((block) => block.length)).toEqual([100, 50])
		expect(blocks.flat()).not.toContain('id-p3')
		expect(made.run.value).toBeNull()
	})

	// spec: IMMICH-009.23
	it('keeps the photos that did not come back with their reason and tries only them again, also after a reload', async () => {
		const { made, blocks, reload } = job(moved(['a', 'b']), (assetIds, call) => (call === 1 ? [{ assetId: 'id-a', state: 'restored' }, { assetId: 'id-b', state: 'removed', reason: 'noAnswer' }] : RESTORED(assetIds)))

		made.restore()
		await settled(made)

		expect([made.status.value, made.headline.value]).toEqual(['partial', 'Restored 1 of 2 photos in Immich'])
		expect(made.run.value!.items.map(({ state, reason }) => [state, reason])).toEqual([['restored', null], ['removed', 'noAnswer']])
		const after = reload()
		expect([after.status.value, after.headline.value]).toEqual(['partial', 'Restored 1 of 2 photos in Immich'])
		after.restore()
		await settled(after)
		expect(blocks).toEqual([['id-a', 'id-b'], ['id-b']])
		expect(after.headline.value).toBe('Copied 2 photos to Nextcloud · restored in Immich')
	})

	// spec: IMMICH-009.23
	it('ends failed when nothing came back, the photos still in the trash', async () => {
		const { made } = job(moved(['a']), () => new RequestTimeoutError(1))

		made.restore()
		await settled(made)

		expect([made.status.value, made.headline.value]).toEqual(['failed', 'Could not restore the photos in Immich. They are still in its trash.'])
		expect(made.run.value!.items[0]).toMatchObject({ state: 'removed', reason: 'noAnswer' })
	})

	// spec: IMMICH-009.23
	it('lets Stop end after the block in flight, the rest still restorable', async () => {
		let release = () => {}
		const held = new Promise<void>((resolve) => {
			release = resolve
		})
		const { made, blocks } = job(moved(Array.from({ length: 150 }, (_, index) => `p${index}`)), async (assetIds) => {
			await held
			return RESTORED(assetIds)
		})

		made.restore()
		made.stop()
		expect(made.status.value).toBe('stopping')
		release()
		await settled(made)

		expect([made.status.value, made.headline.value, blocks.length]).toEqual(['stopped', 'Stopped: restored 100 of 150 photos in Immich', 1])
	})

	// spec: IMMICH-009.22
	it('ends a removal from the tiles as restored, with no copy to go back to', async () => {
		const { made } = job({ ...createCopyQueue('remove-1', 'family', '', []), removal: { items: [{ key: 'x', label: 'X.jpg', assetIds: ['x'], state: 'removed', reason: null }], stopping: false } })

		made.restore()
		await settled(made)

		expect([made.status.value, made.headline.value, made.detail.value]).toEqual(['done', 'Restored 1 photo in Immich', 'The photos are back in Immich'])
	})

	// spec: IMMICH-009.15, IMMICH-009.23
	it('keeps the restored photos as back and out of the count when a kept one is removed after a partial restore', async () => {
		const { made, removals } = job(moved(['a', 'b', 'c'], ['c']), () => [{ assetId: 'id-a', state: 'restored' }, { assetId: 'id-b', state: 'removed', reason: 'noAnswer' }])
		made.restore()
		await settled(made)

		made.againRemoval('kept')
		await settled(made)

		expect(removals).toEqual([['id-c']])
		expect(made.run.value!.items.map(({ state, reason }) => [state, reason])).toEqual([['restored', null], ['removed', 'noAnswer'], ['removed', null]])
		expect(made.headline.value).toBe('Moved 2 photos to Nextcloud · removed from Immich')
		expect(made.removal.value).toMatchObject({ total: 2, settled: 2, removed: 2 })
	})

	// spec: IMMICH-009.22
	it('ends a copy with a failed photo as that copy, live as after a reload, and copying it again is no restore', async () => {
		const queue = moved(['a', 'b'])
		const partly = { ...queue, items: [...queue.items, { ...queued('c'), state: 'failed', reason: 'checksum', path: null } as const] }
		const { made, reload } = job(partly)

		made.restore()
		await settled(made)

		const end = ['partial', 'Copied 2 photos to Nextcloud · 1 failed', 'The photos are back in Immich']
		expect([made.status.value, made.headline.value, made.detail.value]).toEqual(end)
		const after = reload()
		expect([after.status.value, after.headline.value, after.detail.value]).toEqual(end)
		after.again('failed')
		await settled(after)
		expect(after.detail.value).toBe('2 verified · nothing has left Immich')
		expect(after.queue.value!).toMatchObject({ kept: false, restored: false })
	})

	// spec: IMMICH-009.23
	it('shows a restore a reload broke off as stopped, the photos not yet back restorable', async () => {
		const queue = moved(['a', 'b'])
		const { made, blocks } = job({ ...queue, removal: { ...queue.removal!, restoring: true } })

		expect([made.status.value, made.headline.value]).toEqual(['stopped', 'Stopped: restored 0 of 2 photos in Immich'])
		made.restore()
		await settled(made)
		expect(blocks).toEqual([['id-a', 'id-b']])
	})

	// spec: IMMICH-009.22
	it('does nothing without a removed photo', () => {
		const { made, blocks } = job(moved(['a'], ['a']))

		made.restore()

		expect(blocks).toEqual([])
		expect(made.status.value).toBe('failed')
	})

	it('words why a photo did not come back', () => {
		expect(restoreReasonText('gone')).toBe('Immich no longer holds this photo in its trash.')
		expect(restoreReasonText('scope')).toBe('Your API key lacks asset.delete; the photo stays in Immich’s trash.')
		expect(restoreReasonText('noAnswer')).toBe('No answer in time: the photo may be back in Immich; the next try checks it.')
		expect(new Set(REMOVAL_REASONS.map(restoreReasonText)).size).toBe(4)
	})
})
