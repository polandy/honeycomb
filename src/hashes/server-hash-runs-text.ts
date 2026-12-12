// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ServerHashRun } from '../logic/server-hash-runs.ts'

import { formatNumber, n, t } from '../shared/l10n.ts'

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
