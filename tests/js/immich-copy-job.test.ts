// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CopyRequest } from '../../src/api/immich-copy.ts'
import type { CopyAnswer } from '../../src/logic/immich-copy-queue.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { useImmichCopyJob } from '../../src/immich/immich-copy-job.ts'
import { createCopyQueue, failItem, markCopying } from '../../src/logic/immich-copy-queue.ts'
import { serialiseCopy } from '../../src/logic/immich-copy-storage.ts'
import { RequestTimeoutError } from '../../src/logic/timed-request.ts'
import { fakeStorage } from './app-cull.ts'
import { queued } from './logic/immich-copy-fixtures.ts'

const KEY = 'honeycomb.immichCopy.alice'

/** A restore endpoint no copy reaches. */
async function noRestore(): Promise<never> {
	throw new Error('no restore here')
}

/** A removal endpoint the copy tests never reach. */
async function noRemoval(): Promise<never> {
	throw new Error('The copy sent a removal')
}

/** A copy endpoint that answers each request from `answer`, keeping the requests. */
function endpoint(answer: (request: CopyRequest) => CopyAnswer | Promise<CopyAnswer> | Error) {
	const requests: CopyRequest[] = []
	const copy = async (_connectionId: string, request: CopyRequest): Promise<CopyAnswer> => {
		requests.push(request)
		const answered = await answer(request)
		if (answered instanceof Error) {
			throw answered
		}
		return answered
	}
	return { requests, copy }
}

const VERIFIED = (request: CopyRequest): CopyAnswer => ({ status: 'verified', folder: `Photos/${request.picture.folder}`, files: [`${request.picture.name}.jpg`] })

/** Waits until the run ended. */
async function settled(job: ReturnType<typeof useImmichCopyJob>) {
	for (let tick = 0; tick < 50 && job.busy.value; tick++) {
		await flushPromises()
	}
}

describe('the copy job', () => {
	// spec: IMMICH-008.21, IMMICH-008.22
	it('copies picture by picture, keeps the run for a reload and ends done in the job list', async () => {
		const stored: Record<string, string> = {}
		const { requests, copy } = endpoint(VERIFIED)
		const job = useImmichCopyJob({ copy, remove: noRemoval, restore: noRestore, storage: fakeStorage(stored), user: 'alice' })

		job.start(createCopyQueue('copy-1', 'family', '/Photos', [queued('a', { extension: 'jpg.xmp', bytes: 'PHg+' }), queued('b')]))
		expect(job.job.row()).toMatchObject({ title: 'Copying 0 of 2 photos to Nextcloud…', status: 'running', done: 0, total: 2 })
		await settled(job)

		expect(requests[0]).toEqual({ target: '/Photos', picture: { folder: '2026/07_Juli/Trip', name: 'name-a', files: [{ assetId: 'id-a', extension: 'jpg' }], sidecar: 'jpg.xmp' }, sidecar: 'PHg+', conflict: 'suffix' })
		expect(requests[1]!.sidecar).toBeNull()
		expect(job.status.value).toBe('done')
		expect(job.job.row()).toMatchObject({ title: 'Copied 2 photos to Nextcloud · ready to remove from Immich', status: 'done', done: 2, total: 2, detail: '2 verified · nothing has left Immich' })
		expect(JSON.parse(stored[KEY]!).items.map((item: { state: string }) => item.state)).toEqual(['verified', 'verified'])
	})

	// spec: IMMICH-008.19, IMMICH-008.22
	it('marks a request without answer as no answer, and ends failed after three failures in a row without a copy', async () => {
		const { requests, copy } = endpoint((request) => (request.picture.name === 'name-a' ? new RequestTimeoutError(1) : new Error('500')))
		const job = useImmichCopyJob({ copy, remove: noRemoval, restore: noRestore, storage: fakeStorage(), user: 'alice' })

		job.start(createCopyQueue('copy-1', 'family', '/Photos', ['a', 'b', 'c', 'd'].map((key) => queued(key))))
		await settled(job)

		expect(requests).toHaveLength(3)
		expect(job.queue.value!.items.map(({ state, reason }) => [state, reason])).toEqual([['failed', 'noAnswer'], ['failed', 'failed'], ['failed', 'failed'], ['notCopied', null]])
		expect(job.status.value).toBe('failed')
	})

	// spec: IMMICH-008.31
	it('copies two photos at a time once the folder has its first, and Stop lets both finish', async () => {
		const waiting: (() => void)[] = []
		let most = 0
		const { requests, copy } = endpoint(async (request) => {
			await new Promise<void>((resolve) => {
				waiting.push(resolve)
				most = Math.max(most, waiting.length)
			})
			return VERIFIED(request)
		})
		const job = useImmichCopyJob({ copy, remove: noRemoval, restore: noRestore, storage: fakeStorage(), user: 'alice' })
		job.start(createCopyQueue('copy-1', 'family', '/Photos', ['a', 'b', 'c', 'd', 'e'].map((key) => queued(key))))
		await flushPromises()
		expect(requests).toHaveLength(1)

		waiting.pop()!()
		await flushPromises()
		expect(requests.map(({ picture }) => picture.name)).toEqual(['name-a', 'name-b', 'name-c'])
		expect(job.queue.value!.items.map(({ state }) => state)).toEqual(['verified', 'copying', 'copying', 'waiting', 'waiting'])
		waiting.pop()!()
		await flushPromises()
		expect(requests).toHaveLength(4)
		job.stop()
		waiting.splice(0).forEach((answer) => answer())
		await settled(job)

		expect([most, requests.length, job.status.value]).toEqual([2, 4, 'stopped'])
		expect(job.queue.value!.items.map(({ state }) => state)).toEqual(['verified', 'verified', 'verified', 'verified', 'notCopied'])
	})

	// spec: IMMICH-008.32
	it('sends a picture copied before as such, also after a reload', async () => {
		const paused = createCopyQueue('copy-1', 'family', '/Photos', [{ ...queued('a'), before: true }, queued('b')])
		const { requests, copy } = endpoint(VERIFIED)
		const job = useImmichCopyJob({ copy, remove: noRemoval, restore: noRestore, storage: fakeStorage({ [KEY]: serialiseCopy(paused) }), user: 'alice' })
		job.offerStored()

		job.resume()
		await settled(job)

		expect(requests.map(({ before }) => before)).toEqual([true, undefined])
	})

	// spec: IMMICH-008.21
	it('lets the picture in flight finish on Stop and starts no other', async () => {
		let release = () => {}
		const { requests, copy } = endpoint(async (request) => {
			await new Promise<void>((resolve) => {
				release = resolve
			})
			return VERIFIED(request)
		})
		const job = useImmichCopyJob({ copy, remove: noRemoval, restore: noRestore, storage: fakeStorage(), user: 'alice' })
		job.start(createCopyQueue('copy-1', 'family', '/Photos', [queued('a'), queued('b')]))
		await nextTick()

		job.stop()
		expect(job.status.value).toBe('stopping')
		release()
		await settled(job)

		expect(requests).toHaveLength(1)
		expect(job.queue.value!.items.map(({ state }) => state)).toEqual(['verified', 'notCopied'])
		expect(job.headline.value).toBe('Stopped: copied 1 of 2 photos to Nextcloud')
	})

	// spec: IMMICH-008.23
	it('offers a run a reload interrupted as paused and resumes it where it was', async () => {
		const before = markCopying(createCopyQueue('copy-1', 'family', '/Photos', [queued('a'), queued('b')]), 'a')
		const stored = { [KEY]: serialiseCopy({ ...before, items: [{ ...before.items[0]!, state: 'verified', path: 'Photos/a.jpg' }, { ...before.items[1]!, state: 'copying' }] }) }
		const { requests, copy } = endpoint(VERIFIED)
		const job = useImmichCopyJob({ copy, remove: noRemoval, restore: noRestore, storage: fakeStorage(stored), user: 'alice' })

		job.offerStored()
		expect([job.status.value, job.headline.value, job.panelOpen.value]).toEqual(['paused', 'Paused: copied 1 of 2 photos to Nextcloud', true])
		job.job.resume!()
		await settled(job)

		expect(requests.map(({ picture }) => picture.name)).toEqual(['name-b'])
		expect(job.status.value).toBe('done')
	})

	it('shows an ended stored run as it ended, and Stop on a paused run ends it stopped', () => {
		const ended = failItem(createCopyQueue('copy-1', 'family', '/Photos', [queued('a')]), 'a', 'checksum')
		const endedJob = useImmichCopyJob({ copy: endpoint(VERIFIED).copy, remove: noRemoval, restore: noRestore, storage: fakeStorage({ [KEY]: serialiseCopy(ended) }), user: 'alice' })
		endedJob.offerStored()
		const paused = useImmichCopyJob({ copy: endpoint(VERIFIED).copy, remove: noRemoval, restore: noRestore, storage: fakeStorage({ [KEY]: serialiseCopy(createCopyQueue('copy-1', 'family', '/Photos', [queued('a')])) }), user: 'alice' })
		paused.offerStored()

		paused.stop()

		expect(endedJob.status.value).toBe('failed')
		expect(endedJob.headline.value).toBe('Could not copy the photos. Nothing was copied, nothing left Immich. Try again.')
		expect(paused.status.value).toBe('stopped')
	})

	it('drops a stored run it cannot read, and stores nothing without a user', () => {
		const stored: Record<string, string> = { [KEY]: '{' }
		const job = useImmichCopyJob({ copy: endpoint(VERIFIED).copy, remove: noRemoval, restore: noRestore, storage: fakeStorage(stored), user: 'alice' })
		job.offerStored()
		const nobody = useImmichCopyJob({ copy: endpoint(VERIFIED).copy, remove: noRemoval, restore: noRestore, storage: fakeStorage(stored), user: null })
		nobody.offerStored()

		expect([job.queue.value, stored[KEY], nobody.job.row()]).toEqual([null, undefined, null])
	})

	// spec: IMMICH-008.22
	it('copies the failed pictures again on Try again and forgets the run on Dismiss', async () => {
		const stored: Record<string, string> = {}
		let fail = true
		const { requests, copy } = endpoint((request) => (fail ? { status: 'failed', folder: '', files: [], reason: 'checksum' } : VERIFIED(request)))
		const job = useImmichCopyJob({ copy, remove: noRemoval, restore: noRestore, storage: fakeStorage(stored), user: 'alice' })
		job.start(createCopyQueue('copy-1', 'family', '/Photos', [queued('a')]))
		await settled(job)
		expect(job.headline.value).toBe('Could not copy the photos. Nothing was copied, nothing left Immich. Try again.')

		fail = false
		job.again('failed')
		await settled(job)
		expect([requests.length, job.status.value]).toEqual([2, 'done'])

		job.job.dismiss()
		job.job.open!()
		expect([job.queue.value, stored[KEY], job.job.row()]).toEqual([null, undefined, null])
	})
})
