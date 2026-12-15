// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { JobStatus } from './feedback.ts'

import { formatNumber, n, t } from './l10n.ts'

/** What a run counts. */
export type RunUnit = 'photos' | 'sidecars' | 'files' | 'folders' | 'groups'

/** Joins the facts of one line. */
const FACT_SEPARATOR = ' · '

/** "12 of 340 photos": done of total in the run's unit, plural by the total (APP-005.7). */
export function countOfText(done: number, total: number, unit: RunUnit): string {
	const counts = { done: formatNumber(done), total: formatNumber(total) }
	switch (unit) {
		case 'photos':
			return n('honeycomb', '{done} of {total} photo', '{done} of {total} photos', total, counts)
		case 'sidecars':
			return n('honeycomb', '{done} of {total} sidecar', '{done} of {total} sidecars', total, counts)
		case 'files':
			return n('honeycomb', '{done} of {total} file', '{done} of {total} files', total, counts)
		case 'folders':
			return n('honeycomb', '{done} of {total} folder', '{done} of {total} folders', total, counts)
		case 'groups':
			return n('honeycomb', '{done} of {total} group', '{done} of {total} groups', total, counts)
	}
}

/** "Scanning… 120 found so far": a run whose total is not known yet. */
export function foundSoFarText(gerund: string, found: number): string {
	return t('honeycomb', '{gerund}… {count} found so far', { gerund, count: formatNumber(found) })
}

/** "Stopping…": the Stop button and line once Stop was pressed. */
export function stoppingText(): string {
	return t('honeycomb', 'Stopping…')
}

/** "Stopping… finishing the current batch": a run that ends its current request first. */
export function stoppingBatchText(): string {
	return t('honeycomb', 'Stopping… finishing the current batch')
}

/** "Stopped: moved 120 of 340 photos to trash": the stopped end with what was done. */
export function stoppedText(what: string): string {
	return t('honeycomb', 'Stopped: {what}', { what })
}

/** "Moved 340 photos to trash · 2.1 GB freed": the facts of one line. */
export function factsText(...facts: readonly string[]): string {
	return facts.join(FACT_SEPARATOR)
}

/** "Moved 300 photos to trash · 12 failed · 28 not sent": the partial end, a zero part left out. */
export function partialText(done: string, failed: number, notSent: number): string {
	const parts = [done]
	if (failed > 0) {
		parts.push(n('honeycomb', '{count} failed', '{count} failed', failed, { count: formatNumber(failed) }))
	}
	if (notSent > 0) {
		parts.push(n('honeycomb', '{count} not sent', '{count} not sent', notSent, { count: formatNumber(notSent) }))
	}
	return factsText(...parts)
}

/** "Could not move the photos to trash. Nothing was moved. Try again.": the failed end. */
export function failedText(what: string, effect: string): string {
	return `${what} ${effect} ${t('honeycomb', 'Try again.')}`
}

/** The reason of an item whose request got no answer in time. */
export function noAnswerText(): string {
	return t('honeycomb', 'No answer in time: it may have run on the server')
}

/** The word of a job's status in its row. */
export function jobStatusText(status: JobStatus): string {
	switch (status) {
		case 'running':
			return t('honeycomb', 'Running')
		case 'pausing':
			return t('honeycomb', 'Pausing…')
		case 'paused':
			return t('honeycomb', 'Paused')
		case 'stopping':
			return stoppingText()
		case 'done':
			return t('honeycomb', 'Done')
		case 'partial':
			return t('honeycomb', 'Partly done')
		case 'stopped':
			return t('honeycomb', 'Stopped')
		case 'failed':
			return t('honeycomb', 'Failed')
	}
}

/** "Sidecar scan · 4,200 of 9,800 · Running": a job row; without a total the count alone. */
export function jobRowText(name: string, done: number, total: number | null, status: JobStatus): string {
	const count = total === null
		? formatNumber(done)
		: t('honeycomb', '{done} of {total}', { done: formatNumber(done), total: formatNumber(total) })
	return factsText(name, count, jobStatusText(status))
}

/** The button that leaves a mode, such as selection mode. */
export function leaveModeText(): string {
	return t('honeycomb', 'Done')
}
