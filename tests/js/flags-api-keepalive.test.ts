// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import axios from '@nextcloud/axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiStatusError } from '../../src/api/index.ts'
import { saveFlags } from '../../src/cull/flags-api.ts'

vi.mock('@nextcloud/axios', () => ({ default: { put: vi.fn() } }))
vi.mock('@nextcloud/router', () => ({ generateUrl: (url: string) => `/index.php${url}` }))

const ITEMS = [{ fileId: 3, flag: 'picked', keepRaw: true }] as const
const ANSWER = { saved: [3], skipped: [] }
const fetchMock = vi.fn()
const schedule = () => () => {}

beforeEach(() => {
	document.head.dataset.requesttoken = 'token-1'
	vi.stubGlobal('fetch', fetchMock)
	fetchMock.mockReset()
	vi.mocked(axios.put).mockReset()
})

afterEach(() => {
	vi.unstubAllGlobals()
})

describe('saveFlags with keepalive', () => {
	// spec: XMP-008.20
	it('puts the flags through fetch as keepalive with the request token, not through axios', async () => {
		fetchMock.mockResolvedValue(Response.json(ANSWER))

		await expect(saveFlags(ITEMS, schedule, { keepalive: true })).resolves.toEqual(ANSWER)

		expect(axios.put).not.toHaveBeenCalled()
		expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/index.php/apps/honeycomb/api/v1/flags', expect.objectContaining({ method: 'PUT', keepalive: true, body: JSON.stringify({ flags: ITEMS }) }))
		const init = fetchMock.mock.calls[0]![1] as RequestInit
		expect(init.headers).toEqual({ 'Content-Type': 'application/json', requesttoken: 'token-1' })
	})

	// spec: DECISIONS-001.51
	it('sends the save order beside the flags, through fetch and through axios alike', async () => {
		const order = { session: 'page-a', seq: 4 }
		fetchMock.mockResolvedValue(Response.json(ANSWER))
		vi.mocked(axios.put).mockResolvedValue({ data: ANSWER })

		await saveFlags(ITEMS, schedule, { keepalive: true, order })
		await saveFlags(ITEMS, schedule, { order })

		expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/index.php/apps/honeycomb/api/v1/flags', expect.objectContaining({ body: JSON.stringify({ flags: ITEMS, order }) }))
		expect(axios.put).toHaveBeenCalledExactlyOnceWith('/index.php/apps/honeycomb/api/v1/flags', { flags: ITEMS, order }, expect.objectContaining({ signal: expect.any(AbortSignal) }))
	})

	// spec: XMP-008.20
	it('fails a refused keepalive save with its status and sends it once', async () => {
		fetchMock.mockResolvedValue(new Response(null, { status: 429 }))

		await expect(saveFlags(ITEMS, schedule, { keepalive: true })).rejects.toThrow(new ApiStatusError(429, null, null))
		expect(fetchMock).toHaveBeenCalledTimes(1)
	})
})
