// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ServerHashRun } from '../logic/server-hash-runs.ts'

import { formatNumber, n, t } from '../shared/l10n.ts'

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
	const failed = t('honeycomb', '{count} cannot be compared', { count: formatNumber(run.failed) })
	if (run.failed >= run.found) {
		return n('honeycomb', 'None of the {count} photo can be compared', 'None of the {count} photos can be compared', run.found, { count: formatNumber(run.found) })
	}
	if (run.hashed === 0 && run.failed > 0) {
		return `${t('honeycomb', 'Nothing new since the last run')} · ${failed}`
	}
	const hashed = n('honeycomb', 'Hashed {count} photo', 'Hashed {count} photos', run.hashed, { count: formatNumber(run.hashed) })
	return run.failed === 0 ? hashed : `${hashed} · ${failed}`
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

/** How many photos of a finished pass are compared, only where some but not all failed (SERIES-011.19). */
export function serverRunCoverage(run: ServerHashRun): string | null {
	if (run.status !== RUN_DONE || run.failed === 0 || run.failed >= run.found) {
		return null
	}
	return n('honeycomb', '{done} of {total} photo compared', '{done} of {total} photos compared', run.found, { done: formatNumber(run.found - run.failed), total: formatNumber(run.found) })
}

/** The headline over the failed photos of a run. */
export function serverRunFailedTitle(count: number): string {
	return n('honeycomb', '{count} photo could not be compared', '{count} photos could not be compared', count, { count: formatNumber(count) })
}
