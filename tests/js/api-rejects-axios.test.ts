// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import axios from '@nextcloud/axios'
import { afterEach, describe, expect, it } from 'vitest'
import { listRejects, restorePictures } from '../../src/api/index.ts'

const realAdapter = axios.defaults.adapter

interface Sent {
	readonly method: string | undefined
	readonly url: string | undefined
	readonly params: unknown
	readonly body: unknown
}

/** Answers every request with `data` through a fake transport, and keeps what was sent. */
function answer(data: unknown): Sent[] {
	const sent: Sent[] = []
	axios.defaults.adapter = async (config) => {
		sent.push({ method: config.method, url: config.url, params: config.params as unknown, body: config.data as unknown })
		return { data, status: 200, statusText: 'OK', headers: {}, config }
	}
	return sent
}

describe('the rejects endpoints through axios', () => {
	afterEach(() => {
		Object.assign(axios.defaults, { adapter: realAdapter })
	})

	// spec: DELETE-005.4
	it('gets the rejects listing from its URL', async () => {
		const sent = answer({ folders: [], truncated: false })

		await expect(listRejects('/Photos', '/Photos/Trip', false)).resolves.toEqual({ folders: [], truncated: false })
		expect(sent).toEqual([{ method: 'get', url: expect.stringMatching(/\/apps\/honeycomb\/api\/v1\/library\/rejects$/), params: { root: '/Photos', folder: '/Photos/Trip', subfolders: 0 }, body: undefined }])
	})

	// spec: DELETE-005.16
	it('posts the restore to its URL', async () => {
		const sent = answer({ pictures: [[{ fileId: 1, result: 'restored' }]] })

		await expect(restorePictures([[1]])).resolves.toEqual([[{ fileId: 1, result: 'restored' }]])
		expect(sent).toEqual([{ method: 'post', url: expect.stringMatching(/\/apps\/honeycomb\/api\/v1\/trash\/restore$/), params: undefined, body: JSON.stringify({ pictures: [[1]] }) }])
	})
})
