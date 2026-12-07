// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiStatusError, reportClientError } from '../../src/api/index.ts'

vi.mock('@nextcloud/axios', () => ({ default: {} }))
vi.mock('@nextcloud/router', () => ({ generateUrl: (url: string) => `/index.php${url}` }))

const fetchMock = vi.fn()
const REPORT = { name: 'TypeError', message: 'boom', stack: 'TypeError: boom', version: '0.6.0', count: 2 }

beforeEach(() => {
	document.head.dataset.requesttoken = 'token-1'
	vi.stubGlobal('fetch', fetchMock)
	fetchMock.mockReset()
})

afterEach(() => {
	vi.unstubAllGlobals()
})

describe('reportClientError', () => {
	// spec: APP-001.35
	it('posts the report as JSON with the request token and the keepalive asked for', async () => {
		fetchMock.mockResolvedValue(new Response(null, { status: 204 }))

		await reportClientError(REPORT, { keepalive: true })

		const [url, init] = fetchMock.mock.calls[0]!
		expect(url).toBe('/index.php/apps/honeycomb/api/v1/client-errors')
		expect(init).toMatchObject({ method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', requesttoken: 'token-1' } })
		expect(JSON.parse((init as RequestInit).body as string)).toEqual(REPORT)
	})

	// spec: APP-001.36
	it.each([[400], [429]])('rejects a %i answer with its status', async (status) => {
		fetchMock.mockResolvedValue(new Response(null, { status }))

		await expect(reportClientError(REPORT, { keepalive: false })).rejects.toEqual(new ApiStatusError(status, null, null))
	})
})
