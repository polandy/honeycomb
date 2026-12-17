// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserContext, Route } from '@playwright/test'
import type { BackendRequest, BackendResponse, SendRequest } from './backend-http.ts'

import { sendOverHttp } from './backend-http.ts'

export type { BackendRequest, BackendResponse, SendRequest } from './backend-http.ts'

/** The variable that names the upstream behind an SSO proxy (docs/user/admin/smoke-test.md). */
export const BACKEND_VARIABLE = 'HONEYCOMB_SMOKE_BACKEND'

/** The setting that sends the suite past an SSO proxy: the upstream and the account's Basic credentials. */
export interface BackendTarget { backend: string, user: string, password: string }

/** How long a request to the backend may take: as long as the longest listing the suite waits for. */
const REQUEST_TIMEOUT_MS = 120_000

/** The CSRF header Nextcloud needs on an API call that carries no request token of the page. */
export const API_HEADERS = { 'OCS-APIRequest': 'true' } as const

/** Stands in for the credential in an error text. */
const REDACTED = '***'

/** A backend request that failed; its message names method and URL and never the credential. */
export class BackendRequestError extends Error {}

/** What a request does in the suite: refused by the write guard, sent to the backend, or sent as it is. */
export type RouteDecision = 'abort' | 'forward' | 'continue'

/** The backend address from the environment without a trailing slash, or `null` when the suite logs in through the form. */
export function smokeBackend(env: NodeJS.ProcessEnv = process.env): string | null {
	const value = (env[BACKEND_VARIABLE] ?? '').trim()
	if (value === '') {
		return null
	}
	if (!/^https?:\/\/[^/]/.test(value)) {
		throw new Error(`${BACKEND_VARIABLE} must be an http(s) address such as http://192.0.2.10:8080`)
	}
	return value.replace(/\/+$/, '')
}

/** Whether `url` points at the host of `baseUrl`, the one the suite sends to the backend. */
export function matchesHost(url: string, baseUrl: string): boolean {
	try {
		return new URL(url).host === new URL(baseUrl).host
	} catch {
		return false
	}
}

/** The backend URL and headers for a request to the original host: same path, original Host, https, Basic auth. */
export function toBackend(url: string, headers: Record<string, string>, target: BackendTarget): { url: string, headers: Record<string, string> } {
	const original = new URL(url)
	const kept = Object.fromEntries(Object.entries(headers).filter(([name]) => !name.startsWith(':') && !['host', 'authorization', 'x-forwarded-proto'].includes(name.toLowerCase())))
	return {
		url: `${target.backend}${original.pathname}${original.search}`,
		headers: { ...kept, host: original.host, 'x-forwarded-proto': 'https', authorization: `Basic ${basicValue(target)}` },
	}
}

function basicValue(target: BackendTarget): string {
	return Buffer.from(`${target.user}:${target.password}`).toString('base64')
}

/** `text` with the Basic value and the password of `target` blanked out. */
function redacted(text: string, target: BackendTarget): string {
	return [basicValue(target), target.password].filter((secret) => secret !== '').reduce((out, secret) => out.split(secret).join(REDACTED), text)
}

/** Sends a request of the base host to the backend outside Playwright, so neither a call log nor a trace holds the credential. */
export async function sendToBackend(request: BackendRequest, target: BackendTarget, send: SendRequest = sendOverHttp, timeoutMs = REQUEST_TIMEOUT_MS): Promise<BackendResponse> {
	const routed = toBackend(request.url, request.headers, target)
	try {
		return await send({ ...request, ...routed }, timeoutMs)
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error)
		throw new BackendRequestError(`${request.method} ${routed.url} failed: ${redacted(reason, target)}`)
	}
}

/** Decides a request: the write guard comes first and holds in both modes, then the host match picks the backend. */
export function routeDecision(
	request: { method: string, url: string },
	baseUrl: string,
	backend: string | null,
	isWrite: (method: string, url: string, baseUrl: string) => boolean,
): RouteDecision {
	if (isWrite(request.method, request.url, baseUrl)) {
		return 'abort'
	}
	return backend !== null && matchesHost(request.url, baseUrl) ? 'forward' : 'continue'
}

/** Matches every http(s) request; a glob pattern stops at a slash in the query, so a path parameter slipped past it. */
export const EVERY_REQUEST = /^https?:\/\//

/** Applies the write guard to every request of the context and, in backend mode, sends the base host's requests to the backend; resolves with the call that removes it and lists the requests no route handled in `escaped`. */
export async function routeContext(
	context: BrowserContext,
	options: { baseUrl: string, target: BackendTarget | null, isWrite: (method: string, url: string, baseUrl: string) => boolean, attempted: string[], escaped?: string[] },
): Promise<() => Promise<void>> {
	const { baseUrl, target, isWrite, attempted, escaped } = options
	const seen = new Set<unknown>()
	const handled = new Set<unknown>()
	const inFlight = new Set<unknown>()
	const running = new Set<Promise<unknown>>()
	const cancelled = new Set<unknown>()
	let closing = false
	let settled: (() => void) | null = null
	const settle = (request: unknown): void => {
		inFlight.delete(request)
		if (closing && !handled.has(request)) {
			cancelled.add(request)
		}
		if (inFlight.size === 0) {
			settled?.()
		}
	}
	context.on('request', (request) => {
		if (EVERY_REQUEST.test(request.url())) {
			seen.add(request)
			inFlight.add(request)
		}
	})
	context.on('requestfinished', settle)
	context.on('requestfailed', settle)
	await context.route(EVERY_REQUEST, (route) => {
		const handler = handle(route)
		running.add(handler)
		return handler.finally(() => running.delete(handler))
	})
	async function handle(route: Route): Promise<void> {
		const request = route.request()
		handled.add(request)
		const decision = routeDecision({ method: request.method(), url: request.url() }, baseUrl, target?.backend ?? null, isWrite)
		if (decision === 'abort') {
			attempted.push(`${request.method()} ${request.url()}`)
			return route.abort('blockedbyclient')
		}
		if (decision === 'forward') {
			const body = request.postDataBuffer()
			return route.fulfill(await sendToBackend({ method: request.method(), url: request.url(), headers: await request.allHeaders(), ...(body === null ? {} : { body }) }, target!))
		}
		return route.continue()
	}
	// Closing the pages ends every open request; waiting for those and for the running handlers leaves nothing for the teardown to fail on.
	return async () => {
		closing = true
		await Promise.all(context.pages().map((page) => page.close()))
		await Promise.allSettled([...running])
		if (inFlight.size > 0) {
			await new Promise<void>((resolve) => {
				settled = resolve
			})
		}
		await context.unrouteAll({ behavior: 'ignoreErrors' })
		for (const request of seen as Set<{ method: () => string, url: () => string }>) {
			if (!handled.has(request) && !cancelled.has(request)) {
				escaped?.push(`${request.method()} ${request.url()}`)
			}
		}
	}
}

/** The backend target of the run, or `null` without `HONEYCOMB_SMOKE_BACKEND`. */
export function backendTarget(account: { user: string, password: string }, env: NodeJS.ProcessEnv = process.env): BackendTarget | null {
	const backend = smokeBackend(env)
	return backend === null ? null : { backend, ...account }
}

/** What the suites pass with an API call. */
export interface ApiOptions { params?: Record<string, string | number | boolean>, data?: unknown, headers?: Record<string, string>, timeout?: number }

/** What the suites read of an API answer, in both modes. */
export interface ApiResponse { status(): number, text(): Promise<string>, json(): Promise<unknown> }

/** The calls the suites make to the app API. */
export interface ApiClient {
	get(path: string, options?: ApiOptions): Promise<ApiResponse>
	put(path: string, options?: ApiOptions): Promise<ApiResponse>
}

/** The API client of the page's `direct` requests with the CSRF header; in backend mode every call goes to the backend with the Host header and Basic auth (it bypasses `route`). */
export function apiClient(direct: ApiClient, baseUrl: string, target: BackendTarget | null, send: SendRequest = sendOverHttp): ApiClient {
	if (target === null) {
		const withCsrf = (options: ApiOptions = {}): ApiOptions => ({ ...options, headers: { ...options.headers, ...API_HEADERS } })
		return { get: (path, options) => direct.get(path, withCsrf(options)), put: (path, options) => direct.put(path, withCsrf(options)) }
	}
	const call = (method: 'GET' | 'PUT') => async (path: string, options: ApiOptions = {}): Promise<ApiResponse> => {
		const query = options.params === undefined ? '' : `?${new URLSearchParams(Object.entries(options.params).map(([name, value]) => [name, String(value)]))}`
		const body = options.data === undefined ? null : Buffer.from(JSON.stringify(options.data))
		const headers = { ...options.headers, ...API_HEADERS, ...(body === null ? {} : { 'content-type': 'application/json' }) }
		const response = await sendToBackend({ method, url: `${baseUrl}${path}${query}`, headers, ...(body === null ? {} : { body }) }, target, send, options.timeout)
		const text = response.body.toString('utf8')
		return { status: () => response.status, text: async () => text, json: async () => JSON.parse(text) as unknown }
	}
	return { get: call('GET'), put: call('PUT') }
}
