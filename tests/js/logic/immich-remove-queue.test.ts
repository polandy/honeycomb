// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyQueue } from '../../../src/logic/immich-copy-queue.ts'

import { describe, expect, it } from 'vitest'
import { answerItem, failItem } from '../../../src/logic/immich-copy-queue.ts'
import { restoreCopy, serialiseCopy, StoredCopyError } from '../../../src/logic/immich-copy-storage.ts'
import { answerBlock, blockAssetIds, createRemoval, failBlock, markRemoving, nextBlock, reloadedRemoval, removablePictures, REMOVAL_BLOCK, removalEnd, removalProgress, requeueRemoval, settleRemoval, stopRemoval } from '../../../src/logic/immich-remove-queue.ts'
import { run } from './immich-copy-fixtures.ts'

const VERIFIED = { status: 'verified', folder: 'Photos', files: ['a.jpg'] } as const

/** A copy run whose pictures `a` to `e` ended verified, identical, skipped, failed and not copied. */
function ended(): CopyQueue {
	let queue = run('a', 'b', 'c', 'd', 'e')
	queue = answerItem(queue, 'a', VERIFIED)
	queue = answerItem(queue, 'b', { ...VERIFIED, status: 'identical' })
	queue = answerItem(queue, 'c', { status: 'skipped', folder: 'Photos', files: [] })
	queue = failItem(queue, 'd', 'checksum')
	return { ...queue, items: queue.items.map((item) => (item.key === 'e' ? { ...item, state: 'notCopied' } : item)) }
}

/** A picture `key` of the asset ids. */
function picture(key: string, ...assetIds: string[]) {
	return { key, label: `${key}.jpg`, assetIds }
}

describe('the removal queue', () => {
	// spec: IMMICH-009.10
	it('takes only the verified and identical pictures of a copy, never a skipped, failed or not copied one', () => {
		expect(removablePictures(ended())).toEqual([picture('a', 'id-a'), picture('b', 'id-b')])
		expect(removablePictures(run('a'))).toEqual([])
	})

	// spec: IMMICH-009.7, IMMICH-009.9
	it('sends blocks of at most 100 asset ids and never splits a picture', () => {
		const pictures = [...Array.from({ length: 49 }, (_, index) => picture(`p${index}`, `r${index}`, `j${index}`)), picture('live', 's', 'm'), picture('last', 'x')]
		let removal = createRemoval(pictures)

		const first = nextBlock(removal)
		removal = answerBlock(markRemoving(removal, first.map(({ key }) => key)), first.map(({ key }) => key), blockAssetIds(first).map((assetId) => ({ assetId, state: 'removed' })))
		const second = nextBlock(removal)

		expect(blockAssetIds(first)).toHaveLength(REMOVAL_BLOCK)
		expect(first.at(-1)!.key).toBe('live')
		expect(second.map(({ key }) => key)).toEqual(['last'])
		expect(nextBlock(createRemoval([picture('big', ...Array.from({ length: 101 }, (_, index) => `a${index}`))]))).toHaveLength(1)
		expect(blockAssetIds([picture('a', 'x', 'y'), picture('b', 'y')])).toEqual(['x', 'y'])
	})

	// spec: IMMICH-009.9, IMMICH-009.8
	it('removes a picture only when every asset of it left, else keeps it whole with the first reason', () => {
		const removal = createRemoval([picture('pair', 'r', 'j'), picture('single', 's'), picture('odd', 'o'), picture('silent', 'q')])
		const keys = removal.items.map(({ key }) => key)

		const answered = answerBlock(markRemoving(removal, keys), keys, [
			{ assetId: 'r', state: 'removed' },
			{ assetId: 'j', state: 'kept', reason: 'changed' },
			{ assetId: 's', state: 'removed' },
			{ assetId: 'o', state: 'kept', reason: 'shrugged' },
		])

		expect(answered.items.map(({ state, reason }) => [state, reason])).toEqual([['kept', 'changed'], ['removed', null], ['kept', 'failed'], ['kept', 'failed']])
	})

	// spec: IMMICH-009.12, IMMICH-009.15
	it('keeps a failed block, stops, settles, requeues and ends in each of the four ends', () => {
		const removal = createRemoval([picture('a', 'a'), picture('b', 'b'), picture('c', 'c')])
		const failed = failBlock(removal, ['a', 'b', 'c'], 'noAnswer')
		const partial = answerBlock(failBlock(removal, ['b'], 'gone'), ['a', 'c'], [{ assetId: 'a', state: 'removed' }, { assetId: 'c', state: 'removed' }])
		const stopped = settleRemoval(stopRemoval(answerBlock(markRemoving(removal, ['a']), ['a'], [{ assetId: 'a', state: 'removed' }])))

		expect([removalEnd(failed), removalEnd(partial), removalEnd(stopped), removalEnd(answerBlock(removal, ['a', 'b', 'c'], ['a', 'b', 'c'].map((assetId) => ({ assetId, state: 'removed' as const }))))]).toEqual(['failed', 'partial', 'stopped', 'done'])
		expect(nextBlock(stopRemoval(removal))).toEqual([])
		expect(removalProgress(stopped)).toEqual({ total: 3, settled: 1, removed: 1, kept: 0, notRemoved: 2 })
		expect(requeueRemoval(partial, ['kept']).items.map(({ state, reason }) => [state, reason])).toEqual([['removed', null], ['waiting', null], ['removed', null]])
		expect(reloadedRemoval(stopRemoval(markRemoving(removal, ['a']))).items.map(({ state }) => state)).toEqual(['waiting', 'waiting', 'waiting'])
		expect(reloadedRemoval(stopRemoval(removal)).stopping).toBe(false)
	})
})

describe('the stored removal', () => {
	// spec: IMMICH-009.14
	it('keeps the removal and Keep in Immich across a reload, and reads a run stored before the removal existed', () => {
		const queue = { ...ended(), kept: true, removal: markRemoving(createRemoval([picture('a', 'id-a')]), ['a']) }
		const old = JSON.stringify({ ...JSON.parse(serialiseCopy(run('a'))), version: 1, removal: undefined, kept: undefined })

		expect(restoreCopy(serialiseCopy(queue))).toEqual(queue)
		expect(restoreCopy(old)).toMatchObject({ removal: null, kept: false })
	})

	it.each([
		['a removal that is no list', { removal: 'x' }],
		['a kept that is no boolean', { kept: 'yes' }],
		['a removal without assets', { removal: [{ key: 'a', label: 'a', assetIds: [], state: 'waiting', reason: null }] }],
		['a removal of an unknown state', { removal: [{ key: 'a', label: 'a', assetIds: ['x'], state: 'lost', reason: null }] }],
		['a removal of an unknown reason', { removal: [{ key: 'a', label: 'a', assetIds: ['x'], state: 'kept', reason: 'why' }] }],
		['a version from the future', { version: 3 }],
	])('drops %s', (_name, change) => {
		expect(() => restoreCopy(JSON.stringify({ ...JSON.parse(serialiseCopy(run('a'))), ...change }))).toThrow(StoredCopyError)
	})
})
