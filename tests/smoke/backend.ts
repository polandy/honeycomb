// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { APIRequestContext, BrowserContext, Page } from '@playwright/test'

/** The variable that names the upstream behind an SSO proxy (docs/user/admin/smoke-test.md). */
export const BACKEND_VARIABLE = 'HONEYCOMB_SMOKE_BACKEND'

/** The setting that sends the suite past an SSO proxy: the upstream and the account's Basic credentials. */
export interface BackendTarget { backend: string, user: string, password: string }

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
	const kept = Object.fromEntries(Object.entries(headers).filter(([name]) => !['host', 'authorization', 'x-forwarded-proto'].includes(name.toLowerCase())))
	const basic = Buffer.from(`${target.user}:${target.password}`).toString('base64')
	return {
		url: `${target.backend}${original.pathname}${original.search}`,
		headers: { ...kept, host: original.host, 'x-forwarded-proto': 'https', authorization: `Basic ${basic}` },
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

/** Applies the write guard to every request of the context and, in backend mode, sends the base host's requests to the backend. */
export async function routeContext(
	context: BrowserContext,
	options: { baseUrl: string, target: BackendTarget | null, isWrite: (method: string, url: string, baseUrl: string) => boolean, attempted: string[] },
): Promise<void> {
	const { baseUrl, target, isWrite, attempted } = options
	await context.route('**/*', async (route) => {
		const request = route.request()
		const decision = routeDecision({ method: request.method(), url: request.url() }, baseUrl, target?.backend ?? null, isWrite)
		if (decision === 'abort') {
			attempted.push(`${request.method()} ${request.url()}`)
			return route.abort('blockedbyclient')
		}
		if (decision === 'forward') {
			const { url, headers } = toBackend(request.url(), await request.allHeaders(), target!)
			return route.fulfill({ response: await route.fetch({ url, headers, maxRedirects: 0 }) })
		}
		return route.continue()
	})
}

/** The backend target of the run, or `null` without `HONEYCOMB_SMOKE_BACKEND`. */
export function backendTarget(account: { user: string, password: string }, env: NodeJS.ProcessEnv = process.env): BackendTarget | null {
	const backend = smokeBackend(env)
	return backend === null ? null : { backend, ...account }
}

/** The page's API client; in backend mode every call goes to the backend with the Host header and Basic auth (it bypasses `route`). */
export function apiClient(page: Page, baseUrl: string, target: BackendTarget | null): Pick<APIRequestContext, 'get' | 'put'> {
	if (target === null) {
		return { get: (path, options) => page.request.get(path, options), put: (path, options) => page.request.put(path, options) }
	}
	const send = (method: 'get' | 'put') => (path: string, options: Parameters<APIRequestContext['get']>[1] = {}) => {
		const routed = toBackend(`${baseUrl}${path}`, options.headers ?? {}, target)
		return page.request[method](routed.url, { ...options, headers: routed.headers })
	}
	return { get: send('get'), put: send('put') }
}
