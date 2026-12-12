// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Where a server hash run of a folder stands (SERIES-011). */
export type ServerRunStatus = 'pending' | 'running' | 'done' | 'failed'

/** The server hash run of one folder, as `GET /api/v1/visual-hashes/runs` gives it (SERIES-011.10). */
export interface ServerHashRun {
	readonly path: string
	readonly status: ServerRunStatus
	readonly found: number
	readonly hashed: number
	readonly failed: number
	/** Whether the pass listed every page, so `found` is the total. */
	readonly listed: boolean
	readonly reason: string | null
	readonly failedPaths: readonly string[]
	readonly updatedAt: number
}

/** How often the card asks for the runs while one waits or runs (SERIES-011.14). */
export const SERVER_RUNS_POLL_MS = 10_000

const STATUSES: readonly string[] = ['pending', 'running', 'done', 'failed']

/** Whether a value is one run as the server sends it. */
export function isServerHashRun(value: unknown): value is ServerHashRun {
	if (typeof value !== 'object' || value === null) {
		return false
	}
	const run = value as Record<string, unknown> // cast: a non-null object, each field checked below
	return typeof run.path === 'string'
		&& typeof run.status === 'string' && STATUSES.includes(run.status)
		&& ['found', 'hashed', 'failed', 'updatedAt'].every((key) => typeof run[key] === 'number')
		&& typeof run.listed === 'boolean'
		&& (run.reason === null || typeof run.reason === 'string')
		&& Array.isArray(run.failedPaths) && run.failedPaths.every((path) => typeof path === 'string')
}

/** Whether a run still waits or runs, so the card asks again. */
export function runsGoOn(runs: readonly ServerHashRun[]): boolean {
	return runs.some((run) => run.status === 'pending' || run.status === 'running')
}
