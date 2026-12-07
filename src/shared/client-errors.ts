// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { OnPageHide } from './page-hide.ts'

/** One unexpected error as the route `POST /api/v1/client-errors` takes it (APP-004.13). */
export interface ClientErrorReport {
	readonly name: string
	readonly message: string
	readonly stack: string
	readonly version: string
	readonly count: number
}

/** Sends one report; `keepalive` lets it outlive a hiding page. */
export type SendClientError = (report: ClientErrorReport, options: { keepalive: boolean }) => Promise<void>

/** What `createClientErrorReporter` needs from its caller. */
export interface ClientErrorReporterSeams {
	readonly enabled: boolean
	readonly version: string
	readonly send: SendClientError
	readonly onPageHide: OnPageHide
	readonly log: (message: string, context: { error: unknown }) => void
}

/** The route's limits in characters (APP-004.16). */
const LIMITS = { name: 100, message: 500, stack: 4000 } as const

/** The name a report of a thrown value that is no `Error` carries. */
const NON_ERROR = 'non-error'

/** `text` cut to `max` code points, so no character is split. */
function cut(text: string, max: number): string {
	const chars = [...text]
	return chars.length > max ? chars.slice(0, max).join('') : text
}

/** The report fields of a thrown value. */
function fieldsOf(error: unknown): Pick<ClientErrorReport, 'name' | 'message' | 'stack'> {
	if (error instanceof Error) {
		return { name: cut(error.name, LIMITS.name), message: cut(error.message, LIMITS.message), stack: cut(error.stack ?? '', LIMITS.stack) }
	}
	return { name: NON_ERROR, message: cut(String(error), LIMITS.message), stack: '' }
}

/** Reports each distinct error to the server once and its repeats at page hide; the first failed send stops reporting for the page load (ADR 0087, APP-001.35–.37). */
export function createClientErrorReporter({ enabled, version, send, onPageHide, log }: ClientErrorReporterSeams): (error: unknown, key: string) => void {
	if (!enabled) {
		return () => {}
	}
	const repeats = new Map<string, { error: unknown, count: number }>()
	const seen = new Set<string>()
	let stopped = false

	/** Sends one report; a failure is logged once and ends reporting, never reaching the error handler. */
	function sendOnce(error: unknown, count: number, keepalive: boolean) {
		const fail = (failure: unknown) => {
			if (!stopped) {
				stopped = true
				log('Could not report an error to the server, so no more are reported', { error: failure })
			}
		}
		try {
			send({ ...fieldsOf(error), version, count }, { keepalive }).catch(fail)
		} catch (failure) {
			fail(failure)
		}
	}

	onPageHide(() => {
		for (const [key, { error, count }] of repeats) {
			repeats.delete(key)
			if (!stopped) {
				sendOnce(error, count, true)
			}
		}
	})

	return (error, key) => {
		if (stopped) {
			return
		}
		if (!seen.has(key)) {
			seen.add(key)
			sendOnce(error, 1, false)
			return
		}
		const repeat = repeats.get(key)
		repeats.set(key, { error, count: (repeat?.count ?? 0) + 1 })
	}
}
