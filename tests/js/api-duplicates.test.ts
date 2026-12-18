// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import axios from '@nextcloud/axios'
import { afterEach, describe, expect, it } from 'vitest'
import { dismissDuplicateGroup, listDuplicateGroups, listFolderPairs, loadDuplicateRun, loadPairRulePreview, savePairRule, startDuplicateRun, stopDuplicateRun, trashDuplicates } from '../../src/api/duplicates.ts'
import { ApiResponseError } from '../../src/api/index.ts'
import { group } from './duplicates-fixtures.ts'
import { pair } from './folder-pairs-fixtures.ts'

const realAdapter = axios.defaults.adapter
const RUN = { state: 'running', done: 1, total: 5, phases: [{ phase: 'content', done: 1, total: 2 }] }

/** Answers every request with `data` and keeps the method and URL. */
function answer(data: unknown): { method: string | undefined, url: string | undefined }[] {
	const sent: { method: string | undefined, url: string | undefined }[] = []
	axios.defaults.adapter = async (config) => {
		sent.push({ method: config.method, url: config.url })
		return { data, status: 200, statusText: 'OK', headers: {}, config }
	}
	return sent
}

afterEach(() => {
	Object.assign(axios.defaults, { adapter: realAdapter })
})

describe('the duplicates api', () => {
	// spec: DUPLICATES-002.14
	it('lists one page of the groups with the total', async () => {
		const sent = answer({ groups: [group('g')], total: 3 })

		await expect(listDuplicateGroups(2, 1)).resolves.toEqual({ groups: [group('g')], total: 3 })

		expect(sent).toEqual([{ method: 'get', url: expect.stringMatching(/\/apps\/honeycomb\/api\/v1\/duplicates\?offset=2&limit=1$/) }])
	})

	it.each([
		['no groups array', { total: 0 }],
		['a group that is malformed', { groups: [{ id: 'x' }], total: 1 }],
		['no total', { groups: [] }],
		['a negative total', { groups: [], total: -1 }],
		['a total that is no whole number', { groups: [], total: 1.5 }],
	])('refuses an answer with %s', async (_name, data) => {
		answer(data)

		await expect(listDuplicateGroups(0, 1)).rejects.toBeInstanceOf(ApiResponseError)
	})

	// spec: DUPLICATES-004.2
	it('loads, starts and stops the run', async () => {
		const sent = answer({ run: RUN })

		await expect(loadDuplicateRun()).resolves.toEqual(RUN)
		await expect(startDuplicateRun()).resolves.toEqual(RUN)
		await expect(stopDuplicateRun()).resolves.toEqual(RUN)

		expect(sent.map(({ method }) => method)).toEqual(['get', 'post', 'delete'])
		expect(sent.every(({ url }) => /\/apps\/honeycomb\/api\/v1\/duplicates\/run$/.test(url!))).toBe(true)
	})

	it('refuses a run that is malformed', async () => {
		answer({ run: { ...RUN, state: 'paused' } })

		await expect(loadDuplicateRun()).rejects.toBeInstanceOf(ApiResponseError)
	})

	// spec: DUPLICATES-005.7
	it('dismisses a group with a post of its id', async () => {
		const sent: { method: string | undefined, url: string | undefined, data: unknown }[] = []
		axios.defaults.adapter = async (config) => {
			sent.push({ method: config.method, url: config.url, data: config.data })
			return { data: { dismissed: 'g' }, status: 200, statusText: 'OK', headers: {}, config }
		}

		await dismissDuplicateGroup('g')

		expect(sent).toHaveLength(1)
		expect(sent[0]).toMatchObject({ method: 'post', url: expect.stringMatching(/\/apps\/honeycomb\/api\/v1\/duplicates\/dismissals$/) })
		expect(JSON.parse(String(sent[0]!.data))).toEqual({ id: 'g' })
	})

	// spec: DUPLICATES-006.6
	it('posts the groups to trash and answers each file by group and copy', async () => {
		const sent: { url: string | undefined, data: unknown }[] = []
		const groups = [[[{ fileId: 4, result: 'trashed' }]]]
		axios.defaults.adapter = async (config) => {
			sent.push({ url: config.url, data: config.data })
			return { data: { groups }, status: 200, statusText: 'OK', headers: {}, config }
		}
		const request = { tier: 'exact' as const, keeper: [{ fileId: 1, etag: 'e1' }], copies: [[{ fileId: 4, etag: 'e4' }]] }

		await expect(trashDuplicates([request])).resolves.toEqual(groups)

		expect(sent).toEqual([{ url: expect.stringMatching(/\/api\/v1\/duplicates\/trash$/), data: JSON.stringify({ groups: [request] }) }])
	})

	it.each([
		['no groups array', {}],
		['a file without a result', { groups: [[[{ fileId: 4 }]]] }],
		['fewer groups than sent', { groups: [] }],
	])('refuses a trash answer with %s', async (_name, data) => {
		answer(data)

		await expect(trashDuplicates([{ tier: 'same', keeper: [{ fileId: 1, etag: 'e' }], copies: [[{ fileId: 2, etag: 'e' }]] }])).rejects.toThrow(ApiResponseError)
	})
})

describe('listFolderPairs', () => {
	// spec: DUPLICATES-004.12
	it('asks for a page of the folder pairs and gives the pairs with their total', async () => {
		const answered = JSON.parse(JSON.stringify({ pairs: [pair('1')], total: 7 })) as unknown
		const sent = answer(answered)

		const page = await listFolderPairs(500, 250)

		expect(page).toEqual(answered)
		expect(sent).toHaveLength(1)
		expect(sent[0]!.method).toBe('get')
		expect(sent[0]!.url).toContain('/api/v1/duplicates/folders?offset=500&limit=250')
	})

	// spec: DUPLICATES-004.12
	it('refuses an answer that is no page of pairs', async () => {
		answer({ pairs: [{ id: 'x' }], total: 1 })
		await expect(listFolderPairs(0, 10)).rejects.toThrow(ApiResponseError)
		answer({ pairs: [] })
		await expect(listFolderPairs(0, 10)).rejects.toThrow('without their total')
	})
})

describe('the pair rule api', () => {
	// spec: DUPLICATES-007.9
	it('puts a rule with both paths and the kept one', async () => {
		const sent: { method: string | undefined, url: string | undefined, data: unknown }[] = []
		axios.defaults.adapter = async (config) => {
			sent.push({ method: config.method, url: config.url, data: JSON.parse(String(config.data)) })
			return { data: {}, status: 200, statusText: 'OK', headers: {}, config }
		}

		await savePairRule('Photos/A', 'Photos/B & C', null)

		expect(sent).toEqual([{ method: 'put', url: expect.stringContaining('/api/v1/duplicates/folders/rule'), data: { a: 'Photos/A', b: 'Photos/B & C', keep: null } }])
	})

	// spec: DUPLICATES-007.10
	it('reads the preview of a rule and refuses a malformed one', async () => {
		const preview = { groups: 2, follow: 1, decide: 1, check: 0, reasons: { 'flags-disagree': 1 }, merge: { ratings: 1, tagSets: 0, flags: 0, labels: 0, keepRaw: 0 } }
		const sent = answer(preview)

		expect(await loadPairRulePreview('Photos/A', 'Photos/B & C', 'Photos/A')).toEqual(preview)
		expect(sent[0]!.method).toBe('get')
		expect(sent[0]!.url).toContain('/api/v1/duplicates/folders/preview?a=Photos%2FA&b=Photos%2FB+%26+C&keep=Photos%2FA')

		answer({ groups: 1 })
		await expect(loadPairRulePreview('a', 'b', 'a')).rejects.toThrow(ApiResponseError)
	})
})
