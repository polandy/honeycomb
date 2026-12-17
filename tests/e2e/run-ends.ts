// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page, Response } from '@playwright/test'

/** The states a server run ends in (`SERVER_ENDS` of the delete job). */
const RUN_ENDS: ReadonlySet<string> = new Set(['done', 'stopped', 'failed'])

/** The step answer that reports the user's delete-rejected run ended; the case's own budget bounds the wait. */
export function rejectsRunEnded(page: Page): Promise<Response> {
	return page.waitForResponse(async (response) => {
		if (!response.url().endsWith('/api/v1/library/rejects/run/step') || response.request().method() !== 'POST' || !response.ok()) {
			return false
		}
		const body = await response.json() as { run?: { state?: unknown } | null }
		return typeof body.run?.state === 'string' && RUN_ENDS.has(body.run.state)
	})
}

/** The `count`-th answer to a POST on `path`, counted from the call; the case's own budget bounds the wait. */
export function nthPostAnswer(page: Page, path: string, count: number): Promise<Response> {
	let seen = 0
	return page.waitForResponse((response) => response.url().endsWith(path) && response.request().method() === 'POST' && ++seen === count)
}

/** The run answer that reports the user's orphaned-sidecar trash job ended; the case's own budget bounds the wait. */
export function orphanedJobEnded(page: Page): Promise<Response> {
	return page.waitForResponse(async (response) => {
		if (!response.url().endsWith('/api/v1/sidecars/orphaned/job/run') || response.request().method() !== 'POST' || !response.ok()) {
			return false
		}
		const body = await response.json() as { job?: { state?: unknown } | null }
		return typeof body.job?.state === 'string' && RUN_ENDS.has(body.job.state)
	})
}
