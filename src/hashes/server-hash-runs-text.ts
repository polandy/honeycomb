// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ServerHashRun } from '../logic/server-hash-runs.ts'

import { formatNumber, n, t } from '../shared/l10n.ts'

/** Where the cull and its series are. */
export const CULL_PATH = '/apps/honeycomb/'

/** The status of a finished pass. */
export const RUN_DONE = 'done'

/** The state of a server hash run in words, as the feedback concept's patterns say (SERIES-011.13). */
export function serverRunText(run: ServerHashRun): string {
	switch (run.status) {
		case 'pending':
			return t('honeycomb', 'Waiting')
		case 'running':
			return run.listed
				? n('honeycomb', 'Hashing {done} of {total} photo…', 'Hashing {done} of {total} photos…', run.found, { done: formatNumber(run.hashed + run.failed), total: formatNumber(run.found) })
				: t('honeycomb', 'Hashing… {done} done, {found} found so far', { done: formatNumber(run.hashed), found: formatNumber(run.found) })
		case 'done':
			return doneText(run)
		case 'failed':
			return failedText(run.reason)
	}
}

/** A finished pass: the photos hashed and failed, or up to date. */
function doneText(run: ServerHashRun): string {
	if (run.found === 0) {
		return t('honeycomb', 'Up to date')
	}
	if (run.hashed === 0 && run.failed > 0) {
		return `${t('honeycomb', 'Nothing new since the last run')} · ${t('honeycomb', '{count} failed', { count: formatNumber(run.failed) })}`
	}
	const hashed = n('honeycomb', 'Hashed {count} photo', 'Hashed {count} photos', run.hashed, { count: formatNumber(run.hashed) })
	return run.failed === 0 ? hashed : `${hashed} · ${t('honeycomb', '{count} failed', { count: formatNumber(run.failed) })}`
}

/** A failed run with its reason in words. */
function failedText(reason: string | null): string {
	switch (reason) {
		case 'folder-not-found':
			return t('honeycomb', 'Failed: the folder no longer exists.')
		case 'folder-not-readable':
			return t('honeycomb', 'Failed: the folder cannot be read.')
		default:
			return t('honeycomb', 'Failed: the run broke off. The next run goes on from there.')
	}
}

/** How many photos of a finished pass are compared, only where some failed (SERIES-011.19). */
export function serverRunCoverage(run: ServerHashRun): string | null {
	if (run.status !== RUN_DONE || run.failed === 0) {
		return null
	}
	return n('honeycomb', '{done} of {total} photo compared', '{done} of {total} photos compared', run.found, { done: formatNumber(run.hashed), total: formatNumber(run.found) })
}

/** The headline over the failed photos of a run. */
export function serverRunFailedTitle(count: number): string {
	return n('honeycomb', '{count} photo could not be compared', '{count} photos could not be compared', count, { count: formatNumber(count) })
}

/** One failed photo with its reason: the server fails a photo only for want of a preview (SERIES-011.4). */
export function serverRunFailedPath(path: string): string {
	return `${path} · ${t('honeycomb', 'no preview')}`
}
