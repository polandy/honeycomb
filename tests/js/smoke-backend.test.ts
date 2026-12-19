// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ApiOptions, BackendRequest, BackendResponse } from '../smoke/backend.ts'

import { describe, expect, it } from 'vitest'
import { isUnlistedWrite } from '../acceptance/write-guard.ts'
import { apiClient, BackendRequestError, matchesHost, routeContext, routeDecision, sendToBackend, smokeBackend, toBackend } from '../smoke/backend.ts'
import { isBlockedWrite } from '../smoke/write-guard.ts'

const BASE = 'https://cloud.example.org'
const TARGET = { backend: 'http://192.0.2.10:8080', user: 'andy', password: 'app-pw' }
const BASIC = Buffer.from('andy:app-pw').toString('base64')
const OK: BackendResponse = { status: 200, headers: { 'content-type': 'application/json' }, body: Buffer.from('{"ok":true}') }

/** A sender that records each request and answers `answer`. */
function recorder(answer: BackendResponse = OK): { sent: BackendRequest[], send: (request: BackendRequest) => Promise<BackendResponse> } {
	const sent: BackendRequest[] = []
	const send = async (request: BackendRequest): Promise<BackendResponse> => {
		sent.push(request)
		return answer
	}
	return { sent, send }
}

/** A sender that fails the way an HTTP client does when it prints the request it sent. */
async function failing(request: BackendRequest): Promise<BackendResponse> {
	throw new Error(`connect ECONNREFUSED; ${Object.entries(request.headers).map(([name, value]) => `${name}: ${value}`).join('; ')}`)
}

/** Every text a failing request leaves in a log: message, stack, cause and serialisation. */
function logged(error: unknown): string {
	const { message, stack, cause } = error as Error
	return [message, stack, String(cause), JSON.stringify(error)].join('\n')
}

describe('smokeBackend', () => {
	it('is null when unset or empty', () => {
		expect(smokeBackend({})).toBeNull()
		expect(smokeBackend({ HONEYCOMB_SMOKE_BACKEND: '  ' })).toBeNull()
	})

	it('drops trailing slashes', () => {
		expect(smokeBackend({ HONEYCOMB_SMOKE_BACKEND: 'http://192.0.2.10:8080//' })).toBe('http://192.0.2.10:8080')
	})

	it('rejects a value that is no http(s) address', () => {
		expect(() => smokeBackend({ HONEYCOMB_SMOKE_BACKEND: '192.0.2.10:8080' })).toThrow('HONEYCOMB_SMOKE_BACKEND must be an http(s) address')
	})
})

describe('matchesHost', () => {
	it('matches the host with its port only', () => {
		expect(matchesHost(`${BASE}/index.php/login`, BASE)).toBe(true)
		expect(matchesHost('https://cdn.example.org/a.js', BASE)).toBe(false)
		expect(matchesHost('https://cloud.example.org:8443/a', BASE)).toBe(false)
		expect(matchesHost('not a url', BASE)).toBe(false)
	})
})

describe('toBackend', () => {
	it('drops the HTTP/2 pseudo-headers a browser reports', () => {
		const routed = toBackend(`${BASE}/a`, { ':authority': 'cloud.example.org', ':method': 'GET', accept: '*/*' }, TARGET)
		expect(Object.keys(routed.headers)).toEqual(['accept', 'host', 'x-forwarded-proto', 'authorization'])
	})

	it('keeps path and query, sets Host, https and Basic auth, and replaces a sent Authorization', () => {
		const routed = toBackend(`${BASE}/index.php/apps/honeycomb/?a=1`, { Accept: 'text/html', Authorization: 'Bearer x', Host: 'wrong', 'X-Forwarded-Proto': 'http' }, TARGET)
		expect(routed.url).toBe('http://192.0.2.10:8080/index.php/apps/honeycomb/?a=1')
		expect(routed.headers).toEqual({
			Accept: 'text/html',
			host: 'cloud.example.org',
			'x-forwarded-proto': 'https',
			authorization: `Basic ${Buffer.from('andy:app-pw').toString('base64')}`,
		})
	})
})

describe('sendToBackend', () => {
	it('sends the request to the backend with Host and Basic auth and hands the answer back', async () => {
		const { sent, send } = recorder()
		const response = await sendToBackend({ method: 'POST', url: `${BASE}/index.php/login?a=1`, headers: { accept: 'text/html' }, body: Buffer.from('x') }, TARGET, send)
		expect(response).toBe(OK)
		expect(sent).toEqual([{
			method: 'POST',
			url: 'http://192.0.2.10:8080/index.php/login?a=1',
			headers: { accept: 'text/html', host: 'cloud.example.org', 'x-forwarded-proto': 'https', authorization: `Basic ${BASIC}` },
			body: Buffer.from('x'),
		}])
	})

	it('reports a failing request by method and URL, without the Authorization value or the password', async () => {
		const error: unknown = await sendToBackend({ method: 'GET', url: `${BASE}/index.php/apps/honeycomb/`, headers: {} }, TARGET, failing).catch((caught: unknown) => caught)
		expect(error).toBeInstanceOf(BackendRequestError)
		expect((error as Error).message).toBe('GET http://192.0.2.10:8080/index.php/apps/honeycomb/ failed: connect ECONNREFUSED; host: cloud.example.org; x-forwarded-proto: https; authorization: Basic ***')
		expect(logged(error)).not.toContain(BASIC)
		expect(logged(error)).not.toContain('app-pw')
	})
})

describe('apiClient', () => {
	const API_URL = '/index.php/apps/honeycomb/api/v1/flags'
	const unused = async (): Promise<never> => {
		throw new Error('backend mode must not use the page\'s requests')
	}
	const UNUSED = { get: unused, put: unused }

	it('sends the CSRF header OCS-APIRequest with every call without a backend', async () => {
		const calls: unknown[] = []
		const record = async (path: string, options?: ApiOptions) => {
			calls.push([path, options])
			return { status: () => 200, text: async () => '', json: async () => null }
		}
		const direct = { get: record, put: record }
		await apiClient(direct, BASE, null).put(API_URL, { data: { a: 1 }, headers: { accept: 'application/json' } })
		await apiClient(direct, BASE, null).get(API_URL)
		expect(calls).toEqual([
			[API_URL, { data: { a: 1 }, headers: { accept: 'application/json', 'OCS-APIRequest': 'true' } }],
			[API_URL, { headers: { 'OCS-APIRequest': 'true' } }],
		])
	})

	it('sends a call to the backend with its query, JSON body, CSRF header and Basic auth', async () => {
		const { sent, send } = recorder()
		const response = await apiClient(UNUSED, BASE, TARGET, send).put(API_URL, { params: { path: 'a b', subfolders: true }, data: { flags: [] } })
		expect(response.status()).toBe(200)
		expect(await response.json()).toEqual({ ok: true })
		expect(await response.text()).toBe('{"ok":true}')
		expect(sent).toEqual([{
			method: 'PUT',
			url: 'http://192.0.2.10:8080/index.php/apps/honeycomb/api/v1/flags?path=a+b&subfolders=true',
			headers: { 'OCS-APIRequest': 'true', 'content-type': 'application/json', host: 'cloud.example.org', 'x-forwarded-proto': 'https', authorization: `Basic ${BASIC}` },
			body: Buffer.from('{"flags":[]}'),
		}])
	})

	it('sends a read to the backend without a body', async () => {
		const { sent, send } = recorder()
		await apiClient(UNUSED, BASE, TARGET, send).get('/index.php/apps/honeycomb/api/v1/stats')
		expect(sent.map(({ method, url, body }) => ({ method, url, body }))).toEqual([{ method: 'GET', url: 'http://192.0.2.10:8080/index.php/apps/honeycomb/api/v1/stats', body: undefined }])
	})

	it('reports a failing backend call without the credential', async () => {
		const error: unknown = await apiClient(UNUSED, BASE, TARGET, failing).get('/index.php/apps/honeycomb/api/v1/stats').catch((caught: unknown) => caught)
		expect(error).toBeInstanceOf(BackendRequestError)
		expect(logged(error)).not.toContain(BASIC)
		expect(logged(error)).not.toContain('app-pw')
	})
})

describe('routeDecision', () => {
	const api = `${BASE}/index.php/apps/honeycomb/api/v1`

	it('refuses a blocked write in backend mode, as without it', () => {
		expect(routeDecision({ method: 'PUT', url: `${api}/settings` }, BASE, TARGET.backend, isBlockedWrite)).toBe('abort')
		expect(routeDecision({ method: 'PUT', url: `${api}/settings` }, BASE, null, isBlockedWrite)).toBe('abort')
		expect(routeDecision({ method: 'DELETE', url: `${api}/flags` }, BASE, TARGET.backend, isUnlistedWrite)).toBe('abort')
	})

	it('forwards a read of the base host to the backend and lets other hosts pass', () => {
		expect(routeDecision({ method: 'GET', url: `${api}/stats` }, BASE, TARGET.backend, isBlockedWrite)).toBe('forward')
		expect(routeDecision({ method: 'GET', url: 'https://cdn.example.org/a.js' }, BASE, TARGET.backend, isBlockedWrite)).toBe('continue')
	})

	it('sends everything as it is without a backend', () => {
		expect(routeDecision({ method: 'GET', url: `${api}/stats` }, BASE, null, isBlockedWrite)).toBe('continue')
	})
})

describe('routeContext', () => {
	type Handler = (route: { request: () => unknown, abort: () => Promise<void>, fulfill: () => Promise<void>, continue: () => Promise<void> }) => Promise<void>

	/** A context that keeps the matcher and handler of `route` and the listeners of `on`. */
	function fakeContext() {
		const seen: { matcher?: unknown, handler?: Handler, listeners: Array<(request: unknown) => void>, events: Record<string, Array<(request: unknown) => void>>, pageClosed: Array<() => void>, whileClosing: Array<() => Promise<void>>, log: string[] } = { listeners: [], events: {}, pageClosed: [], whileClosing: [], log: [] }
		// Like Playwright, closing the page emits no requestfinished or requestfailed for its open requests.
		const page = {
			close: async () => {
				// The app keeps running until the browser has closed the page.
				for (const run of seen.whileClosing.splice(0)) {
					await run()
				}
				seen.log.push('close')
				seen.events.close?.forEach((listener) => listener(undefined))
				seen.pageClosed.splice(0).forEach((listener) => listener())
			},
			once: (event: string, listener: () => void) => {
				if (event === 'close') {
					seen.pageClosed.push(listener)
				}
			},
		}
		const context = {
			pages: () => [page],
			route: async (matcher: unknown, handler: Handler) => {
				seen.matcher = matcher
				seen.handler = handler
			},
			on: (event: string, listener: (request: unknown) => void) => {
				if (event === 'request') {
					seen.listeners.push(listener)
				}
				(seen.events[event] ??= []).push(listener)
			},
			unrouteAll: async () => { seen.log.push('unrouteAll') },
		}
		return { context, seen, page }
	}

	const never = () => false

	it('matches every request of the page, also one with slashes in its query (a glob would stop at the first slash)', async () => {
		const { context, seen } = fakeContext()
		await routeContext(context as never, { baseUrl: BASE, target: TARGET, isWrite: never, attempted: [] })
		const matcher = seen.matcher
		expect(matcher).toBeInstanceOf(RegExp)
		for (const url of [
			`${BASE}/index.php/apps/honeycomb/api/v1/entries?path=/Photos/2024&subfolders=true`,
			`${BASE}/index.php/apps/honeycomb/api/v1/entries?path=%2FPhotos%2F2024&subfolders=1`,
			`${BASE}/apps/honeycomb/api/v1/entries?subfolders=true&path=/a/b#x/y`,
			'https://cdn.example.org/a.js',
		]) {
			expect((matcher as RegExp).test(url), url).toBe(true)
		}
	})

	it('reports a request of the page that no route handled, and none that it handled', async () => {
		const { context, seen } = fakeContext()
		const escaped: string[] = []
		const unroute = await routeContext(context as never, { baseUrl: BASE, target: null, isWrite: never, attempted: [], escaped })
		const handled = { url: () => `${BASE}/a`, method: () => 'GET', postDataBuffer: () => null, allHeaders: async () => ({}) }
		const missed = { url: () => `${BASE}/b?path=/x`, method: () => 'GET' }
		for (const request of [handled, missed]) {
			seen.listeners.forEach((listener) => listener(request))
		}
		await seen.handler!({ request: () => handled, abort: async () => undefined, fulfill: async () => undefined, continue: async () => undefined })
		for (const request of [handled, missed]) {
			seen.events.requestfinished?.forEach((listener) => listener(request))
		}
		await unroute()
		expect(escaped).toEqual([`GET ${BASE}/b?path=/x`])
	})

	const answer = { abort: async () => undefined, fulfill: async () => undefined, continue: async () => undefined }
	const plain = (path: string) => ({ url: () => `${BASE}${path}`, method: () => 'GET', postDataBuffer: () => null, allHeaders: async () => ({}) })

	it('closes the pages and waits for a handler still running before it removes the routes', async () => {
		const { context, seen } = fakeContext()
		const unroute = await routeContext(context as never, { baseUrl: BASE, target: null, isWrite: never, attempted: [], escaped: [] })
		const request = plain('/image?size=1024')
		seen.listeners.forEach((listener) => listener(request))
		let release!: () => void
		const gate = new Promise<void>((resolve) => {
			release = resolve
		})
		const hold = async (): Promise<void> => {
			await gate
			seen.log.push('handled')
		}
		const running = seen.handler!({ request: () => request, ...answer, continue: hold })
		const done = unroute()
		await Promise.resolve()
		expect(seen.log).not.toContain('unrouteAll')
		release()
		await running
		seen.events.requestfinished?.forEach((listener) => listener(request))
		await done
		expect(seen.log).toEqual(['close', 'handled', 'unrouteAll'])
	})

	it('does not report a request that the closing page cancelled before any route handled it', async () => {
		const { context, seen } = fakeContext()
		const escaped: string[] = []
		const unroute = await routeContext(context as never, { baseUrl: BASE, target: null, isWrite: never, attempted: [], escaped })
		const cancelled = plain('/image?size=256')
		seen.listeners.forEach((listener) => listener(cancelled))
		seen.events.close = [() => seen.events.requestfailed?.forEach((listener) => listener(cancelled))]
		await unroute()
		expect(escaped).toEqual([])
	})

	it('still reports a request that no route handled when the page was not closing', async () => {
		const { context, seen } = fakeContext()
		const escaped: string[] = []
		const unroute = await routeContext(context as never, { baseUrl: BASE, target: null, isWrite: never, attempted: [], escaped })
		const bypass = plain('/bypass')
		seen.listeners.forEach((listener) => listener(bypass))
		seen.events.requestfinished?.forEach((listener) => listener(bypass))
		await unroute()
		expect(escaped).toEqual([`GET ${BASE}/bypass`])
	})
	const ofPage = (page: unknown, method: string, path: string) => ({ ...plain(path), method: () => method, frame: () => ({ page: () => page }) })

	it('ends when the closed page leaves a handled request open, as Playwright emits no event for it', async () => {
		const { context, seen, page } = fakeContext()
		const escaped: string[] = []
		const unsettled: string[] = []
		const unroute = await routeContext(context as never, { baseUrl: BASE, target: null, isWrite: never, attempted: [], escaped, unsettled })
		const image = ofPage(page, 'GET', '/image?size=1024')
		seen.listeners.forEach((listener) => listener(image))
		await seen.handler!({ request: () => image, ...answer })
		await unroute()
		expect(seen.log).toEqual(['close', 'unrouteAll'])
		expect(escaped).toEqual([])
		expect(unsettled).toEqual([])
	})

	it('reports a write that was still open when the test closed its page', async () => {
		const { context, seen, page } = fakeContext()
		const unsettled: string[] = []
		const unroute = await routeContext(context as never, { baseUrl: BASE, target: null, isWrite: never, attempted: [], escaped: [], unsettled })
		const undo = ofPage(page, 'PUT', '/index.php/apps/honeycomb/api/v1/decisions')
		seen.listeners.forEach((listener) => listener(undo))
		await seen.handler!({ request: () => undo, ...answer })
		await page.close()
		await unroute()
		expect(unsettled).toEqual([`PUT ${BASE}/index.php/apps/honeycomb/api/v1/decisions`])
	})

	it('lets an open write settle before it closes the page, so the teardown never drops it', async () => {
		const { context, seen, page } = fakeContext()
		const unsettled: string[] = []
		const unroute = await routeContext(context as never, { baseUrl: BASE, target: null, isWrite: never, attempted: [], escaped: [], unsettled })
		const undo = ofPage(page, 'PUT', '/index.php/apps/honeycomb/api/v1/decisions')
		seen.listeners.forEach((listener) => listener(undo))
		await seen.handler!({ request: () => undo, ...answer })
		const done = unroute()
		await Promise.resolve()
		expect(seen.log).toEqual([])
		seen.log.push('settled')
		seen.events.requestfinished?.forEach((listener) => listener(undo))
		await done
		expect(seen.log).toEqual(['settled', 'close', 'unrouteAll'])
		expect(unsettled).toEqual([])
	})

	/** Route answers that record which one the handler gave. */
	const answering = (sent: string[]) => ({
		abort: async () => {
			sent.push('abort')
		},
		fulfill: async () => {
			sent.push('fulfill')
		},
		continue: async () => {
			sent.push('continue')
		},
	})

	it('blocks a request the app starts after the writes settled, so the close cannot leave it open (race of #943)', async () => {
		const { context, seen, page } = fakeContext()
		const unsettled: string[] = []
		const escaped: string[] = []
		const unroute = await routeContext(context as never, { baseUrl: BASE, target: null, isWrite: never, attempted: [], escaped, unsettled })
		const lookup = ofPage(page, 'POST', '/index.php/apps/honeycomb/api/v1/xmp-cache/lookup')
		const sent: string[] = []
		seen.whileClosing.push(async () => {
			seen.listeners.forEach((listener) => listener(lookup))
			await seen.handler!({ request: () => lookup, ...answering(sent) })
		})
		await unroute()
		expect(sent).toEqual(['abort'])
		expect(unsettled).toEqual([])
		expect(escaped).toEqual([])
	})

	it('lets a write the page sent before the teardown pass and settle, even when its route runs after the teardown began', async () => {
		const { context, seen, page } = fakeContext()
		const unsettled: string[] = []
		const unroute = await routeContext(context as never, { baseUrl: BASE, target: null, isWrite: never, attempted: [], escaped: [], unsettled })
		const undo = ofPage(page, 'PUT', '/index.php/apps/honeycomb/api/v1/decisions')
		seen.listeners.forEach((listener) => listener(undo))
		const done = unroute()
		const sent: string[] = []
		await seen.handler!({ request: () => undo, ...answering(sent) })
		expect(seen.log).toEqual([])
		seen.events.requestfinished?.forEach((listener) => listener(undo))
		await done
		expect(sent).toEqual(['continue'])
		expect(seen.log).toEqual(['close', 'unrouteAll'])
		expect(unsettled).toEqual([])
	})
})
