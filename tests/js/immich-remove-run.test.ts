// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CopyQueue } from '../../src/logic/immich-copy-queue.ts'
import type { RemovalResult } from '../../src/logic/immich-remove-queue.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { useImmichCopyJob } from '../../src/immich/immich-copy-job.ts'
import { removalItemText, removalReasonText } from '../../src/immich/immich-remove-text.ts'
import { answerItem, createCopyQueue } from '../../src/logic/immich-copy-queue.ts'
import { serialiseCopy } from '../../src/logic/immich-copy-storage.ts'
import { createRemoval, markRemoving, REMOVAL_REASONS } from '../../src/logic/immich-remove-queue.ts'
import { RequestTimeoutError } from '../../src/logic/timed-request.ts'
import { fakeStorage } from './app-cull.ts'
import { queued } from './logic/immich-copy-fixtures.ts'

const KEY = 'honeycomb.immichCopy.alice'

/** A copy run of the keys, every picture verified. */
function copied(...keys: string[]): CopyQueue {
	let queue = createCopyQueue('copy-1', 'family', '/Photos', keys.map((key) => queued(key)))
	for (const key of keys) {
		queue = answerItem(queue, key, { status: 'verified', folder: 'Photos', files: [`${key}.jpg`] })
	}
	return queue
}

/** A removal endpoint that answers each block from `answer`, keeping the blocks it was sent. */
function endpoint(answer: (assetIds: readonly string[], call: number) => RemovalResult[] | Error | Promise<RemovalResult[]>) {
	const blocks: string[][] = []
	const remove = async (_connectionId: string, assetIds: readonly string[]): Promise<RemovalResult[]> => {
		blocks.push([...assetIds])
		const answered = await answer(assetIds, blocks.length)
		if (answered instanceof Error) {
			throw answered
		}
		return answered
	}
	return { blocks, remove }
}

const REMOVED = (assetIds: readonly string[]): RemovalResult[] => assetIds.map((assetId) => ({ assetId, state: 'removed' }))

/** A copy job over the removal endpoint, the run stored in `stored`, its copy ended as `queue`. */
function job(remove: ReturnType<typeof endpoint>['remove'], stored: Record<string, string> = {}, queue: CopyQueue | null = null) {
	if (queue !== null) {
		stored[KEY] = serialiseCopy(queue)
	}
	const made = useImmichCopyJob({ copy: async () => Promise.reject(new Error('no copy here')), remove, restore: async () => [], storage: fakeStorage(stored), user: 'alice' })
	made.offerStored()
	return made
}

/** Waits until the run ended. */
async function settled(made: ReturnType<typeof useImmichCopyJob>) {
	for (let tick = 0; tick < 50 && made.busy.value; tick++) {
		await flushPromises()
	}
}

describe('the removal from Immich', () => {
	// spec: IMMICH-009.2, IMMICH-009.7, IMMICH-009.15
	it('removes the verified pictures of an ended copy and ends done in the job list', async () => {
		const { blocks, remove } = endpoint(REMOVED)
		const made = job(remove, {}, copied('a', 'b'))

		made.startRemoval()
		expect(made.job.row()).toMatchObject({ title: 'Removing 0 of 2 photos from Immich…', status: 'running', done: 0, total: 2, detail: 'Each photo is rechecked in Nextcloud right before it leaves' })
		await settled(made)

		expect(blocks).toEqual([['id-a', 'id-b']])
		expect(made.job.row()).toMatchObject({ title: 'Moved 2 photos to Nextcloud · removed from Immich', status: 'done', done: 2, total: 2, detail: 'In Immich’s trash, restorable there for 30 days' })
		made.startRemoval()
		expect(blocks).toHaveLength(1)
	})

	// spec: IMMICH-009.12, IMMICH-009.15
	it('keeps the block whose call fails halfway through the run, the earlier block removed, and offers Try again', async () => {
		const pictures = Array.from({ length: 101 }, (_, index) => `p${index}`)
		const { blocks, remove } = endpoint((assetIds, call) => (call === 2 ? new RequestTimeoutError(1) : REMOVED(assetIds)))
		const made = job(remove, {}, copied(...pictures))

		made.startRemoval()
		await settled(made)

		expect(blocks.map((block) => block.length)).toEqual([100, 1])
		expect(made.status.value).toBe('partial')
		expect(made.run.value!.items.at(-1)).toMatchObject({ state: 'kept', reason: 'noAnswer' })
		expect(made.headline.value).toBe('Removed 100 of 101 photos from Immich · 1 stay in Immich')
		made.againRemoval('kept')
		await settled(made)
		expect(blocks.map((block) => block.length)).toEqual([100, 1, 1])
		expect(made.status.value).toBe('done')
	})

	// spec: IMMICH-009.12, IMMICH-009.15
	it('ends failed after three failed blocks in a row, nothing removed', async () => {
		const pictures = Array.from({ length: 400 }, (_, index) => `p${index}`)
		const { blocks, remove } = endpoint(() => new Error('500'))
		const made = job(remove, {}, copied(...pictures))

		made.startRemoval()
		await settled(made)

		expect(blocks).toHaveLength(3)
		expect(made.status.value).toBe('failed')
		expect(made.headline.value).toBe('Could not remove the photos from Immich. Nothing left Immich.')
		expect(made.detail.value).toBe('')
	})

	// spec: IMMICH-009.14, IMMICH-009.15
	it('lets Stop end after the block in flight, and a reload resumes the rest each picture once', async () => {
		const pictures = Array.from({ length: 150 }, (_, index) => `p${index}`)
		let release = () => {}
		const held = new Promise<void>((resolve) => {
			release = resolve
		})
		const { blocks, remove } = endpoint(async (assetIds) => {
			await held
			return REMOVED(assetIds)
		})
		const stored: Record<string, string> = {}
		const made = job(remove, stored, copied(...pictures))

		made.startRemoval()
		made.stop()
		expect(made.status.value).toBe('stopping')
		release()
		await settled(made)
		expect(made.status.value).toBe('stopped')
		expect(made.headline.value).toBe('Stopped: removed 100 of 150 photos from Immich')

		const reloadedQueue = JSON.parse(stored[KEY]!)
		reloadedQueue.removal = reloadedQueue.removal.map((item: { state: string }) => (item.state === 'notRemoved' ? { ...item, state: 'waiting' } : item))
		const after = job(remove, { [KEY]: JSON.stringify(reloadedQueue) })
		expect(after.status.value).toBe('paused')
		expect(after.headline.value).toBe('Paused: removed 100 of 150 photos from Immich')
		after.resume()
		await settled(after)

		expect(blocks.map((block) => block.length)).toEqual([100, 50])
		expect(after.status.value).toBe('done')
	})

	// spec: IMMICH-009.14
	it('sends a block a reload broke off again, and a paused run stops where it is', async () => {
		const { blocks, remove } = endpoint(REMOVED)
		const queue = copied('a', 'b')
		const inFlight = { ...queue, removal: markRemoving(createRemoval([{ key: 'a', label: 'a', assetIds: ['id-a'] }, { key: 'b', label: 'b', assetIds: ['id-b'] }]), ['a']) }

		const stopping = job(remove, {}, inFlight)
		expect(stopping.status.value).toBe('paused')
		stopping.stop()
		expect(stopping.status.value).toBe('stopped')

		const resumed = job(remove, {}, inFlight)
		resumed.resume()
		await settled(resumed)
		expect(blocks).toEqual([['id-a', 'id-b']])
		expect(resumed.status.value).toBe('done')
		resumed.againRemoval('notRemoved')
		expect(blocks).toHaveLength(1)
	})

	// spec: IMMICH-009.6, IMMICH-009.18
	it('keeps a copy in Immich on request, and runs a later removal of In Nextcloud tiles as a run of its own', async () => {
		const { blocks, remove } = endpoint(REMOVED)
		const made = job(remove, {}, copied('a'))

		made.keep()
		expect(made.headline.value).toBe('Copied 1 photo to Nextcloud · kept in Immich')
		made.dismiss()
		made.startLater('remove-1', 'family', [{ key: 'x', label: 'X.jpg', assetIds: ['x'] }])
		await settled(made)

		expect(blocks).toEqual([['x']])
		expect(made.queue.value).toMatchObject({ runId: 'remove-1', connectionId: 'family', items: [] })
		expect(made.status.value).toBe('done')
		expect(made.panelOpen.value).toBe(true)
		made.startLater('remove-2', 'family', [])
		expect(made.queue.value!.runId).toBe('remove-1')
	})

	it('words each state and reason of a picture', () => {
		expect((['waiting', 'removing', 'removed', 'kept', 'notRemoved'] as const).map((state) => removalItemText({ key: 'k', label: 'l', assetIds: ['a'], state, reason: null }))).toEqual(['Waiting', 'Rechecking and moving to Immich’s trash', '✓ In Immich’s trash', 'Stays in Immich', 'Not removed'])
		expect(removalReasonText('changed')).toBe('The copy in Nextcloud changed; kept in Immich.')
		expect(removalReasonText('notCopied')).toBe('Not every part of it has a verified copy; kept in Immich.')
		expect(new Set(REMOVAL_REASONS.map(removalReasonText)).size).toBe(REMOVAL_REASONS.length)
	})
})
