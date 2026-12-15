// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import axios from '@nextcloud/axios'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkDownload, downloadState, startDownload } from '../../src/api/index.ts'

const realAdapter = axios.defaults.adapter

interface Sent {
	readonly method: string | undefined
	readonly url: string | undefined
	readonly body: unknown
}

/** Answers every request with `data` through a fake transport, and keeps what was sent. */
function answer(data: unknown): Sent[] {
	const sent: Sent[] = []
	axios.defaults.adapter = async (config) => {
		sent.push({ method: config.method, url: config.url, body: config.data as unknown })
		return { data, status: 200, statusText: 'OK', headers: {}, config }
	}
	return sent
}

describe('the download endpoints through axios', () => {
	afterEach(() => {
		Object.assign(axios.defaults, { adapter: realAdapter })
		vi.restoreAllMocks()
	})

	// spec: DOWNLOAD-001.18
	it('posts the check to its URL and gets the ticket', async () => {
		const sent = answer({ pictures: 1, files: 1, skipped: 0, bytes: 5, ticket: 'T1' })

		await expect(checkDownload([[7]])).resolves.toEqual({ pictures: 1, files: 1, skipped: 0, bytes: 5, ticket: 'T1' })
		expect(sent).toEqual([{ method: 'post', url: expect.stringMatching(/\/apps\/honeycomb\/api\/v1\/download\/check$/), body: JSON.stringify({ pictures: [[7]] }) }])
	})

	// spec: DOWNLOAD-001.18
	it('gets the ticket\'s state from its URL', async () => {
		const sent = answer({ state: 'started' })

		await expect(downloadState('T1')).resolves.toBe('started')
		expect(sent).toEqual([{ method: 'get', url: expect.stringMatching(/\/apps\/honeycomb\/api\/v1\/download\/T1\/state$/), body: undefined }])
	})

	// spec: DOWNLOAD-001.18
	it('navigates the page itself to the ticket\'s download', () => {
		const assign = vi.spyOn(window.location, 'assign').mockImplementation(() => undefined)

		startDownload('T1')

		expect(assign).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/\/apps\/honeycomb\/api\/v1\/download\/T1$/))
	})
})
