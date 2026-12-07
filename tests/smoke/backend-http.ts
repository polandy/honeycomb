// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { IncomingHttpHeaders } from 'node:http'

import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'

/** A request as the suite sends it to the backend. */
export interface BackendRequest { method: string, url: string, headers: Record<string, string>, body?: Buffer }

/** The backend's answer, in the shape Playwright's `route.fulfill` takes. */
export interface BackendResponse { status: number, headers: Record<string, string>, body: Buffer }

/** Sends one request and resolves with the whole answer, or rejects after `timeoutMs` without one. */
export type SendRequest = (request: BackendRequest, timeoutMs: number) => Promise<BackendResponse>

/** Node's HTTP client: unlike `fetch` it keeps the Host header, and unlike Playwright it logs no header. */
export const sendOverHttp: SendRequest = (request, timeoutMs) => new Promise((resolve, reject) => {
	const send = new URL(request.url).protocol === 'https:' ? httpsRequest : httpRequest
	const outgoing = send(request.url, { method: request.method, headers: request.headers, timeout: timeoutMs }, (incoming) => {
		const chunks: Buffer[] = []
		incoming.on('data', (chunk: Buffer) => chunks.push(chunk))
		incoming.on('end', () => resolve({ status: incoming.statusCode ?? 0, headers: flatHeaders(incoming.headers), body: Buffer.concat(chunks) }))
		incoming.on('error', reject)
	})
	outgoing.on('timeout', () => outgoing.destroy(new Error(`no answer within ${timeoutMs} ms`)))
	outgoing.on('error', reject)
	outgoing.end(request.body)
})

/** One string per header, as `route.fulfill` takes them; Playwright splits Set-Cookie lines at the newline. */
function flatHeaders(headers: IncomingHttpHeaders): Record<string, string> {
	return Object.fromEntries(Object.entries(headers)
		.filter((entry): entry is [string, string | string[]] => entry[1] !== undefined)
		.map(([name, value]) => [name, Array.isArray(value) ? value.join('\n') : value]))
}
