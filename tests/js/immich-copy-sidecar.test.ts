// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CopyRequest } from '../../src/api/immich-copy.ts'
import type { EmbeddedXmpAnswer } from '../../src/logic/embedded-xmp.ts'
import type { CopyAnswer } from '../../src/logic/immich-copy-queue.ts'
import type { SidecarSaveAnswer, SidecarSaveItem } from '../../src/logic/sidecar-sync.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { useImmichCopyJob } from '../../src/immich/immich-copy-job.ts'
import { copyThenSidecar, SidecarNotWrittenError } from '../../src/immich/immich-copy-sidecar.ts'
import { copyReasonText } from '../../src/immich/immich-copy-text.ts'
import { createCopyQueue, markCopying } from '../../src/logic/immich-copy-queue.ts'
import { serialiseCopy } from '../../src/logic/immich-copy-storage.ts'
import { RequestTimeoutError } from '../../src/logic/timed-request.ts'
import { writeSidecar } from '../../src/logic/xmp/merge.ts'
import { readXmp } from '../../src/logic/xmp/parse.ts'
import { fakeStorage } from './app-cull.ts'
import { decided, queued } from './logic/immich-copy-fixtures.ts'
import { CANONICAL_TIME, fixtureBytes, itemsOf, textOf } from './logic/xmp/xmp-builders.ts'

const FILE_ID = 41
const DECIDED = writeSidecar(null, decided({ flag: 'picked' }), false, CANONICAL_TIME)
const SAVED: SidecarSaveAnswer = { result: 'saved', fileId: 42, etag: 'e', size: 1, mtime: 1 }
const EMBEDDED: EmbeddedXmpAnswer = { result: 'read', bytes: fixtureBytes('../tag-writer/sidecars/embedded-everything.xmp') }

/** The request of a picture whose sidecar has the extension. */
function requestOf(extension: string | null): CopyRequest {
	return { target: '/Photos', picture: { folder: 'Trip', name: 'a', files: [{ assetId: 'id-a', extension: 'jpg' }], sidecar: extension }, sidecar: extension === null ? null : btoa(String.fromCharCode(...DECIDED)), conflict: 'suffix' }
}

/** A server that places the JPEG, waits for its sidecar and, once one was saved, answers identical; `steps` keeps what it was asked. */
function server(options: { embedded?: () => EmbeddedXmpAnswer, save?: () => SidecarSaveAnswer, folder?: string, stillAwaits?: boolean, thereAlready?: boolean, placed?: boolean, owed?: boolean, files?: string[], cut?: { fileId: number, etag: string, size: number }, again?: () => CopyAnswer } = {}) {
	const steps: string[] = []
	const requests: CopyRequest[] = []
	const saves: SidecarSaveItem[] = []
	let placed = options.placed ?? false
	let whole = options.thereAlready ?? false
	const copy = copyThenSidecar({
		copy: async (_connectionId, request) => {
			steps.push('copy')
			requests.push(request)
			const answered = request.sidecarWritten === true ? options.again?.() : undefined
			if (answered !== undefined) {
				return answered
			}
			const status = placed ? 'identical' : 'verified'
			placed = true
			const answer: CopyAnswer = { status, folder: options.folder ?? 'Photos/Trip', files: options.files ?? ['a.jpg', 'a.jpg.xmp'] }
			return (request.sidecar !== null && options.owed !== true) || whole ? answer : { ...answer, awaitsSidecar: FILE_ID, ...(options.cut === undefined ? {} : { replacesSidecar: options.cut }) }
		},
		lookupEmbeddedXmp: async (fileIds) => {
			steps.push(`embedded ${fileIds.join()}`)
			return [options.embedded?.() ?? EMBEDDED]
		},
		saveSidecars: async (items) => {
			steps.push('save')
			saves.push(...items)
			const answer = options.save?.() ?? SAVED
			whole = (answer.result === 'saved' || answer.result === 'changed') && options.stillAwaits !== true
			return [answer]
		},
		now: () => CANONICAL_TIME,
	})
	return { copy, steps, requests, saves }
}

describe('the sidecar of a copied JPEG alone', () => {
	// spec: IMMICH-008.28
	it('is written after the copy from the placed file, with all it embeds and the decision over it, then the copy is asked again', async () => {
		const { copy, steps, requests, saves } = server()

		const answer = await copy('family', requestOf('jpg.xmp'))

		expect(answer.status).toBe('verified')
		expect(steps).toEqual(['copy', `embedded ${FILE_ID}`, 'save', 'copy'])
		expect(requests.map(({ picture, sidecar }) => [picture.sidecar, sidecar])).toEqual([['jpg.xmp', null], ['jpg.xmp', null]])
		expect(requests.map(({ sidecarWritten }) => sidecarWritten)).toEqual([undefined, true])
		expect(saves).toHaveLength(1)
		expect(saves[0]).toMatchObject({ path: '/Photos/Trip/a.jpg.xmp' })
		const written = readXmp(saves[0]!.bytes)
		expect(itemsOf(written, 'digiKam:TagsList')).toEqual(['Places/Lisbon'])
		expect(written.properties.get('http://purl.org/dc/elements/1.1/ title')).toEqual(readXmp(fixtureBytes('../tag-writer/sidecars/embedded-everything.xmp')).properties.get('http://purl.org/dc/elements/1.1/ title'))
		expect(textOf(written, 'digiKam:PickLabel')).toBe('3')
		expect(textOf(written, 'xmp:Rating'), 'no stars given in Immich leaves the embedded ones').toBe('4')
	})

	// spec: IMMICH-008.28
	it.each([['none', { result: 'none' }], ['refused XMP', { result: 'read', bytes: new Uint8Array([60, 120]) }]] as const)('holds the decision alone for a JPEG with %s', async (_name, embedded) => {
		const { copy, saves } = server({ embedded: () => embedded })

		await copy('family', requestOf('jpg.xmp'))

		expect(saves[0]!.bytes).toEqual(DECIDED)
	})

	// spec: IMMICH-008.17
	it.each(['RAF.xmp', 'heic.xmp', null])('goes along with the copy for the sidecar %s', async (extension) => {
		const { copy, steps, requests } = server({ thereAlready: true })

		await copy('family', requestOf(extension))

		expect(steps).toEqual(['copy'])
		expect(requests[0]).toEqual(requestOf(extension))
	})

	// spec: IMMICH-008.30
	it('is not written while the server finds one there', async () => {
		const { copy, steps } = server({ thereAlready: true })

		expect((await copy('family', requestOf('JPEG.xmp'))).status).toBe('verified')
		expect(steps).toEqual(['copy'])
	})

	// spec: IMMICH-008.30
	it('is left as it is when another program created it meanwhile, and the server is told so', async () => {
		const { copy, steps, requests } = server({ save: () => ({ result: 'changed', fileId: 43 }) })

		expect((await copy('family', requestOf('jpg.xmp'))).status).toBe('verified')
		expect(steps).toEqual(['copy', `embedded ${FILE_ID}`, 'save', 'copy'])
		expect(requests.map(({ sidecarWritten }) => sidecarWritten)).toEqual([undefined, false])
	})

	// spec: IMMICH-008.29
	it.each([
		['of a photo no longer decided, from what it embeds alone', { ...requestOf(null) }, '4', '2'],
		['of a pair\'s JPEG, with the pair\'s decision', { ...requestOf('RAF.xmp'), picture: { folder: 'Trip', name: 'a', files: [{ assetId: 'id-r', extension: 'RAF' }, { assetId: 'id-a', extension: 'jpg' }], sidecar: 'RAF.xmp' } }, '4', '3'],
	])('writes the one still owed %s', async (_name, request, rating, pick) => {
		const { copy, requests, saves } = server({ placed: true, files: ['a.RAF', 'a.jpg', 'a.RAF.xmp'], owed: true })

		expect((await copy('family', request)).status).toBe('identical')

		expect(saves[0]).toMatchObject({ path: '/Photos/Trip/a.jpg.xmp' })
		const written = readXmp(saves[0]!.bytes)
		expect([textOf(written, 'xmp:Rating'), textOf(written, 'digiKam:PickLabel')]).toEqual([rating, pick])
		expect(requests).toEqual([request, { ...request, sidecarWritten: true }])
	})

	// spec: IMMICH-008.29
	it('keeps the reason the server answers the second copy request with, as the sidecar is written', async () => {
		const failed: CopyAnswer = { status: 'failed', folder: 'Photos/Trip', files: [], reason: 'noAnswer' }
		const { copy } = server({ again: () => failed })

		expect(await copy('family', requestOf('jpg.xmp'))).toEqual(failed)
	})

	// spec: IMMICH-008.29
	it('replaces one a broken write cut short', async () => {
		const { copy, saves } = server({ placed: true, cut: { fileId: 44, etag: 'cut', size: 0 } })

		expect((await copy('family', requestOf('jpg.xmp'))).status).toBe('identical')
		expect(saves[0]).toMatchObject({ fileId: 44, etag: 'cut', size: 0 })
		expect(saves[0]).not.toHaveProperty('path')
	})

	// spec: IMMICH-008.29
	it('keeps the reason of a second copy request that fails, as the sidecar is written', async () => {
		const late = new RequestTimeoutError(1)
		const { copy } = server({ again: () => {
			throw late
		} })

		await expect(copy('family', requestOf('jpg.xmp'))).rejects.toBe(late)
	})

	it('lands beside a photo in the root of the files', async () => {
		const { copy, saves } = server({ folder: '' })

		await copy('family', requestOf('jpg.xmp'))

		expect(saves[0]).toMatchObject({ path: '/a.jpg.xmp' })
	})

	const failures: [string, Parameters<typeof server>[0], string[]][] = [
		['the embedded XMP cannot be read', { embedded: () => ({ result: 'locked' }) }, ['copy', `embedded ${FILE_ID}`]],
		['its lookup throws', { embedded: () => {
			throw new Error('offline')
		} }, ['copy', `embedded ${FILE_ID}`]],
		['the save is refused', { save: () => ({ result: 'noSpace' }) }, ['copy', `embedded ${FILE_ID}`, 'save']],
		['the server still finds no whole one', { stillAwaits: true }, ['copy', `embedded ${FILE_ID}`, 'save', 'copy']],
	]

	// spec: IMMICH-008.29
	it.each(failures)('fails the picture when %s', async (_name, options, steps) => {
		const asked = server(options)

		await expect(asked.copy('family', requestOf('jpg.xmp'))).rejects.toThrow(SidecarNotWrittenError)
		expect(asked.steps).toEqual(steps)
	})
})

describe('the copy job with a sidecar that fails', () => {
	// spec: IMMICH-008.29
	it('fails the picture as sidecar and never removes it from Immich', async () => {
		const { copy } = server({ save: () => ({ result: 'noSpace' }) })
		const removed: string[] = []
		const job = useImmichCopyJob({
			copy,
			remove: async (_connectionId, assetIds) => {
				removed.push(...assetIds)
				return assetIds.map((assetId) => ({ assetId, state: 'removed' as const }))
			},
			restore: async () => [],
			storage: fakeStorage(),
			user: 'alice',
		})
		job.start(createCopyQueue('copy-1', 'family', '/Photos', [queued('a', { extension: 'jpg.xmp', bytes: requestOf('jpg.xmp').sidecar! })]))
		await ended(job)

		expect(job.queue.value!.items.map(({ state, reason }) => [state, reason])).toEqual([['failed', 'sidecar']])
		expect(job.headline.value).toBe('Copied, but could not write 1 sidecar. Nothing left Immich. Try again.')
		job.startRemoval()
		await ended(job)
		expect(removed).toEqual([])
	})

	// spec: IMMICH-008.29
	it('does not call the photos copied when one lacks its sidecar and another failed otherwise', async () => {
		const { copy } = server({ save: () => ({ result: 'noSpace' }) })
		const job = useImmichCopyJob({ copy: async (connectionId, request) => request.picture.name === 'name-b' ? { status: 'failed', folder: '', files: [], reason: 'gone' } : copy(connectionId, request), remove: async () => [], restore: async () => [], storage: fakeStorage(), user: 'alice' })
		job.start(createCopyQueue('copy-1', 'family', '/Photos', [queued('a', { extension: 'jpg.xmp', bytes: requestOf('jpg.xmp').sidecar! }), queued('b')]))
		await ended(job)

		expect(job.queue.value!.items.map(({ reason }) => reason)).toEqual(['sidecar', 'gone'])
		expect(job.headline.value).toBe('Could not finish copying 2 photos. Nothing left Immich. Try again.')
	})

	// spec: IMMICH-008.29
	it('does not call the photos copied that were never sent after three failures', async () => {
		const { copy } = server({ save: () => ({ result: 'noSpace' }) })
		const job = useImmichCopyJob({ copy, remove: async () => [], restore: async () => [], storage: fakeStorage(), user: 'alice' })
		job.start(createCopyQueue('copy-1', 'family', '/Photos', ['a', 'b', 'c', 'd'].map((key) => queued(key, { extension: 'jpg.xmp', bytes: requestOf('jpg.xmp').sidecar! }))))
		await ended(job)

		expect(job.queue.value!.items.map(({ state }) => state)).toEqual(['failed', 'failed', 'failed', 'notCopied'])
		expect(job.headline.value).toBe('Could not finish copying 4 photos. Nothing left Immich. Try again.')
	})

	// spec: IMMICH-008.29
	it('writes the sidecar on Try again', async () => {
		let full = true
		const { copy, saves } = server({ save: () => (full ? { result: 'noSpace' } : SAVED) })
		const job = useImmichCopyJob({ copy, remove: async () => [], restore: async () => [], storage: fakeStorage(), user: 'alice' })
		job.start(createCopyQueue('copy-1', 'family', '/Photos', [queued('a', { extension: 'jpg.xmp', bytes: requestOf('jpg.xmp').sidecar! })]))
		await ended(job)

		full = false
		job.again('failed')
		await ended(job)

		expect([job.status.value, job.queue.value!.items[0]!.state, saves.length]).toEqual(['done', 'identical', 2])
	})

	// spec: IMMICH-008.29
	it('writes the sidecar on Resume when the tab closed between the copy and it', async () => {
		const { copy, steps } = server({ placed: true })
		const before = markCopying(createCopyQueue('copy-1', 'family', '/Photos', [queued('a', { extension: 'jpg.xmp', bytes: requestOf('jpg.xmp').sidecar! })]), 'a')
		const job = useImmichCopyJob({ copy, remove: async () => [], restore: async () => [], storage: fakeStorage({ 'honeycomb.immichCopy.alice': serialiseCopy(before) }), user: 'alice' })
		job.offerStored()
		expect(job.status.value).toBe('paused')

		job.resume()
		await ended(job)

		expect(steps).toEqual(['copy', `embedded ${FILE_ID}`, 'save', 'copy'])
		expect([job.status.value, job.queue.value!.items[0]!.state]).toEqual(['done', 'identical'])
	})

	// spec: IMMICH-008.29
	it('keeps the reason for a reload', async () => {
		const stored: Record<string, string> = {}
		const { copy } = server({ save: () => ({ result: 'locked' }) })
		const job = useImmichCopyJob({ copy, remove: async () => [], restore: async () => [], storage: fakeStorage(stored), user: 'alice' })
		job.start(createCopyQueue('copy-1', 'family', '/Photos', [queued('a', { extension: 'jpg.xmp', bytes: requestOf('jpg.xmp').sidecar! })]))
		await ended(job)

		const reloaded = useImmichCopyJob({ copy, remove: async () => [], restore: async () => [], storage: fakeStorage(stored), user: 'alice' })
		reloaded.offerStored()

		expect(reloaded.queue.value!.items[0]).toMatchObject({ state: 'failed', reason: 'sidecar' })
		expect(copyReasonText('sidecar')).toBe('Copied, but its sidecar could not be written; the next try writes it. Stays in Immich.')
	})
})

/** Waits until the job's run ended. */
async function ended(job: ReturnType<typeof useImmichCopyJob>) {
	for (let tick = 0; tick < 50 && job.busy.value; tick++) {
		await flushPromises()
	}
}
