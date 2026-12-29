// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import axios from '@nextcloud/axios'
import { afterEach, describe, expect, it } from 'vitest'
import { immichCopy, immichCopyCheck, immichCopyFacts, immichRemove, immichRestore } from '../../src/api/immich-copy.ts'
import { ApiResponseError } from '../../src/api/index.ts'

const realAdapter = axios.defaults.adapter

/** Answers each request with the next of `answers`, keeping the URL and body. */
function answer(...answers: unknown[]): { url: string | undefined, body: unknown }[] {
	const sent: { url: string | undefined, body: unknown }[] = []
	axios.defaults.adapter = async (config) => {
		sent.push({ url: config.url, body: JSON.parse(String(config.data)) })
		return { data: answers[sent.length - 1], status: 200, statusText: 'OK', headers: {}, config }
	}
	return sent
}

afterEach(() => {
	Object.assign(axios.defaults, { adapter: realAdapter })
})

const FACT = { assetId: 'a', name: 'A.jpg', size: 1, checksum: 's', takenAt: 0, make: null, model: null, kind: 'photo', motionId: null }
const PICTURE = { folder: '2026', name: 'n', files: [{ assetId: 'a', extension: 'jpg', size: 1, checksum: 's' }], sidecar: null }

describe('the copy api', () => {
	// spec: IMMICH-008.2
	it('reads the facts in blocks of 100 asset ids', async () => {
		const ids = Array.from({ length: 150 }, (_, index) => `id-${index}`)
		const sent = answer({ assets: [FACT] }, { assets: [{ ...FACT, assetId: 'b' }] })

		const facts = await immichCopyFacts('family', ids)

		expect(facts.map(({ assetId }) => assetId)).toEqual(['a', 'b'])
		expect(sent.map(({ url, body }) => [url, (body as { assetIds: string[] }).assetIds.length])).toEqual([
			[expect.stringMatching(/\/api\/v1\/immich\/family\/copy\/facts$/), 100],
			[expect.stringMatching(/\/copy\/facts$/), 50],
		])
	})

	// spec: IMMICH-008.11
	it('checks the names in blocks of 500 and is writable only when every block says so', async () => {
		const pictures = Array.from({ length: 501 }, () => PICTURE)
		const sent = answer({ writable: true, pictures: [{ state: 'new', suffix: null }] }, { writable: false, pictures: [{ state: 'conflict', suffix: 2 }] })

		const checked = await immichCopyCheck('family', '/Photos', pictures)

		expect(checked).toEqual({ writable: false, answers: [{ state: 'new', suffix: null }, { state: 'conflict', suffix: 2 }] })
		expect(sent.map(({ body }) => (body as { target: string, pictures: unknown[] }).pictures.length)).toEqual([500, 1])
		expect((sent[0]!.body as { target: string }).target).toBe('/Photos')
	})

	it('asks once for no picture, to learn whether the target is writable', async () => {
		const sent = answer({ writable: true, pictures: [] })

		await expect(immichCopyCheck('family', '/Photos', [])).resolves.toEqual({ writable: true, answers: [] })
		expect(sent).toHaveLength(1)
	})

	// spec: IMMICH-008.12
	it('sends one picture and reads its answer with the reason of a failure', async () => {
		const request = { target: '/Photos', picture: { folder: '2026', name: 'n', files: [{ assetId: 'a', extension: 'jpg' }], sidecar: null }, sidecar: null, conflict: 'suffix' as const }
		const sent = answer({ status: 'failed', folder: 'Photos/2026', files: [], suffix: null, reason: 'checksum' }, { status: 'verified', folder: 'Photos/2026', files: ['n.jpg'], suffix: null })

		await expect(immichCopy('family', request)).resolves.toEqual({ status: 'failed', folder: 'Photos/2026', files: [], reason: 'checksum' })
		await expect(immichCopy('family', request)).resolves.toEqual({ status: 'verified', folder: 'Photos/2026', files: ['n.jpg'] })
		expect(sent[0]).toEqual({ url: expect.stringMatching(/\/api\/v1\/immich\/family\/copy$/), body: request })
	})

	// spec: IMMICH-008.28
	it('reads the file that awaits its sidecar', async () => {
		const request = { target: '/Photos', picture: { folder: '2026', name: 'n', files: [{ assetId: 'a', extension: 'jpg' }], sidecar: 'jpg.xmp' }, sidecar: null, conflict: 'suffix' as const }
		answer({ status: 'verified', folder: 'Photos/2026', files: ['n.jpg', 'n.jpg.xmp'], suffix: null, awaitsSidecar: 41 }, { status: 'identical', folder: '', files: ['n.jpg'], awaitsSidecar: 41, replacesSidecar: { fileId: 44, etag: 'cut', size: 0 } })

		await expect(immichCopy('family', request)).resolves.toEqual({ status: 'verified', folder: 'Photos/2026', files: ['n.jpg', 'n.jpg.xmp'], awaitsSidecar: 41 })
		await expect(immichCopy('family', request)).resolves.toMatchObject({ awaitsSidecar: 41, replacesSidecar: { fileId: 44, etag: 'cut', size: 0 } })
	})

	// spec: IMMICH-009.7
	it('sends one block of asset ids to the removal and reads each asset\'s result', async () => {
		const results = [{ assetId: 'a', state: 'removed' }, { assetId: 'b', state: 'kept', reason: 'changed' }]
		const sent = answer({ results })

		await expect(immichRemove('family', ['a', 'b'])).resolves.toEqual(results)
		expect(sent).toEqual([{ url: expect.stringMatching(/\/api\/v1\/immich\/family\/remove$/), body: { assetIds: ['a', 'b'] } }])
	})

	// spec: IMMICH-009.22
	it('sends one block of asset ids to the restore and reads each asset\'s result', async () => {
		const results = [{ assetId: 'a', state: 'restored' }, { assetId: 'b', state: 'removed', reason: 'gone' }]
		const sent = answer({ results })

		await expect(immichRestore('family', ['a', 'b'])).resolves.toEqual(results)
		expect(sent).toEqual([{ url: expect.stringMatching(/\/api\/v1\/immich\/family\/restore$/), body: { assetIds: ['a', 'b'] } }])
	})

	it.each([
		['a restore of an unknown state', () => immichRestore('family', ['a']), { results: [{ assetId: 'a', state: 'kept' }] }],
		['a removal without results', () => immichRemove('family', ['a']), {}],
		['a removal of an unknown state', () => immichRemove('family', ['a']), { results: [{ assetId: 'a', state: 'deleted' }] }],
		['facts without assets', () => immichCopyFacts('family', ['a']), {}],
		['a check without pictures', () => immichCopyCheck('family', '/', [PICTURE]), { writable: true }],
		['a copy of an unknown status', () => immichCopy('family', { target: '/', picture: { folder: '', name: 'n', files: [], sidecar: null }, sidecar: null, conflict: 'skip' }), { status: 'moved', folder: '', files: [] }],
		['a copy that awaits a sidecar for no file', () => immichCopy('family', { target: '/', picture: { folder: '', name: 'n', files: [], sidecar: 'jpg.xmp' }, sidecar: null, conflict: 'skip' }), { status: 'verified', folder: '', files: ['n.jpg'], awaitsSidecar: 'x' }],
		['a copy that replaces a sidecar without its ETag', () => immichCopy('family', { target: '/', picture: { folder: '', name: 'n', files: [], sidecar: 'jpg.xmp' }, sidecar: null, conflict: 'skip' }), { status: 'verified', folder: '', files: ['n.jpg'], awaitsSidecar: 1, replacesSidecar: { fileId: 44 } }],
		['a copy whose files are no names', () => immichCopy('family', { target: '/', picture: { folder: '', name: 'n', files: [], sidecar: null }, sidecar: null, conflict: 'skip' }), { status: 'verified', folder: '', files: [3] }],
	])('refuses %s', async (_name, call, data) => {
		answer(data)

		await expect(call()).rejects.toThrow(ApiResponseError)
	})
})
