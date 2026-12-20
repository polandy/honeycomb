// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import axios from '@nextcloud/axios'
import { afterEach, describe, expect, it } from 'vitest'
import { ApiResponseError } from '../../src/api/index.ts'
import { lookupLookalikes } from '../../src/api/lookalikes.ts'

const realAdapter = axios.defaults.adapter

/** Answers every request with `data` and keeps the URL. */
function answer(data: unknown): string[] {
	const sent: string[] = []
	axios.defaults.adapter = async (config) => {
		sent.push(config.url ?? '')
		return { data, status: 200, statusText: 'OK', headers: {}, config }
	}
	return sent
}

afterEach(() => {
	Object.assign(axios.defaults, { adapter: realAdapter })
})

describe('lookupLookalikes', () => {
	// spec: LOUPE-001.44
	it('asks for the own folder, its siblings and its parent and returns the answer', async () => {
		const given = { copies: null, similar: [{ fileId: 9 }] }
		const sent = answer(given)

		await expect(lookupLookalikes(42, new AbortController().signal)).resolves.toEqual(given)

		expect(sent).toEqual([expect.stringMatching(/\/apps\/honeycomb\/api\/v1\/photos\/42\/lookalikes\?scope=own,siblings,parent$/)])
	})

	// spec: LOUPE-001.44
	it('rejects an answer without its groups', async () => {
		answer({ nonsense: true })

		await expect(lookupLookalikes(42, new AbortController().signal)).rejects.toThrow(ApiResponseError)
	})
})
