// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiStatusError, errorCodeOf, errorReasonOf, inPacks, inParallel, isOriginalsProtected, requestJson } from '../../src/api/core.ts'

function answer(status: number, body: () => Promise<unknown>, retryAfter: string | null = null) {
	return {
		ok: status >= 200 && status < 300,
		status,
		json: body,
		headers: { get: (name: string) => (name === 'Retry-After' ? retryAfter : null) },
	}
}

async function unparsable(message: string): Promise<never> {
	throw new SyntaxError(message)
}

function stubFetch(response: unknown) {
	const fetchMock = vi.fn().mockResolvedValue(response)
	vi.stubGlobal('fetch', fetchMock)
	return fetchMock
}

afterEach(() => {
	delete document.head.dataset.requesttoken
})

describe('requestJson', () => {
	it('sends the body as JSON with the request token and answers the parsed body', async () => {
		document.head.dataset.requesttoken = 'token-1'
		const fetchMock = stubFetch(answer(200, async () => ({ ok: true })))

		await expect(requestJson('POST', '/x', { a: 1 }, { keepalive: true })).resolves.toEqual({ ok: true })

		expect(fetchMock).toHaveBeenCalledWith('/x', {
			method: 'POST',
			keepalive: true,
			signal: null,
			headers: { 'Content-Type': 'application/json', requesttoken: 'token-1' },
			body: '{"a":1}',
		})
	})

	it('sends an empty token when the page names none and passes the signal on', async () => {
		const fetchMock = stubFetch(answer(200, async () => ({})))
		const { signal } = new AbortController()

		await requestJson('PUT', '/x', null, { signal })

		expect(fetchMock.mock.calls[0]![1]).toMatchObject({ keepalive: false, signal, headers: { requesttoken: '' } })
	})

	it.each([401, 403, 413, 500])('throws the status %i with the JSON error body', async (status) => {
		stubFetch(answer(status, async () => ({ error: 'some-code' })))

		const error = await requestJson('POST', '/x', {}).catch((caught: unknown) => caught)

		expect(error).toBeInstanceOf(ApiStatusError)
		expect(error).toMatchObject({ status, body: { error: 'some-code' }, retryAfter: null })
	})

	it('throws a 500 without a code with a null body when the answer is not JSON', async () => {
		stubFetch(answer(500, async () => unparsable('Unexpected token <')))

		await expect(requestJson('POST', '/x', {})).rejects.toMatchObject({ status: 500, body: null })
	})

	it('carries the Retry-After header of a 429', async () => {
		stubFetch(answer(429, async () => ({ error: 'rate' }), '12'))

		await expect(requestJson('POST', '/x', {})).rejects.toMatchObject({ status: 429, retryAfter: '12' })
	})

	it('lets the abort of the request through unchanged', async () => {
		const aborted = new DOMException('The operation was aborted.', 'AbortError')
		vi.stubGlobal('fetch', vi.fn().mockRejectedValue(aborted))

		await expect(requestJson('POST', '/x', {})).rejects.toBe(aborted)
	})

	it('lets a malformed success body through as the parse error', async () => {
		stubFetch(answer(200, async () => unparsable('Unexpected end of JSON input')))

		await expect(requestJson('POST', '/x', {})).rejects.toThrow('Unexpected end of JSON input')
	})
})

describe('error readers', () => {
	it('read the code and the reason of an error answer', () => {
		const error = { response: { data: { error: 'request', reason: 'too-long' } } }

		expect(errorCodeOf(error)).toBe('request')
		expect(errorReasonOf(error)).toBe('too-long')
	})

	it.each([null, 'text', {}, { response: null }, { response: { data: null } }, { response: { data: { error: 5, reason: 5 } } }])('answer null for %j', (error) => {
		expect(errorCodeOf(error)).toBeNull()
		expect(errorReasonOf(error)).toBeNull()
		expect(isOriginalsProtected(error)).toBe(false)
	})

	it('knows the protected refusal', () => {
		expect(isOriginalsProtected({ response: { data: { error: 'protected' } } })).toBe(true)
	})
})

describe('packs', () => {
	it('inParallel joins the answers in the packs order', async () => {
		await expect(inParallel([[1], [2], [3]], 2, async (batch) => batch.map((n) => n * 2))).resolves.toEqual([2, 4, 6])
	})

	it('inParallel starts no further pack after a failure and throws it', async () => {
		const send = vi.fn(async (batch: readonly number[]) => {
			if (batch[0] === 1) {
				throw new Error('boom')
			}
			return [...batch]
		})

		await expect(inParallel([[1], [2], [3]], 1, send)).rejects.toThrow('boom')
		expect(send).toHaveBeenCalledTimes(1)
	})

	it('inParallel and inPacks answer nothing for no packs', async () => {
		await expect(inParallel<number, number>([], 3, async (batch) => [...batch])).resolves.toEqual([])
		await expect(inPacks<number, number>([], async (batch) => [...batch])).resolves.toEqual([])
	})

	it('inPacks sends one pack after another', async () => {
		await expect(inPacks([[1, 2], [3]], async (batch) => batch.map((n) => n + 1))).resolves.toEqual([2, 3, 4])
	})
})
