// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { startParts } from '../logic/start-parts.ts'
import { logger } from '../shared/logger.ts'
import { sendAgainIfUnanswered } from './start-failure.ts'

/** What a start in parts did: the job as the server holds it, the items of the part that failed and those after it, and why. */
export interface PartedStart<J, T> {
	readonly job: J | null
	readonly unsent: readonly T[]
	readonly error: unknown
}

/** How the parts go out: the first part starts the job, each later one joins it, each sent once more without an answer; after several the job is read again. */
export interface StartSends<J, T> {
	readonly first: (items: readonly T[]) => Promise<J | null>
	readonly later: (items: readonly T[], job: J) => Promise<unknown>
	readonly reread: (job: J) => Promise<J | null>
	readonly lost: (error: unknown) => void
	/** Whether no further part may go; the rest then comes back as unsent without an error. */
	readonly stopped?: () => boolean
}

/** Starts a server job of `items` in parts of at most 16 KiB; throws when the first part fails, and stops at a later part that fails (DELETE-005.53, XMP-009.25). */
export async function startInParts<J, T>(items: readonly T[], sends: StartSends<J, T>): Promise<PartedStart<J, T>> {
	const [first = [], ...rest] = startParts(items)
	const job = await sendAgainIfUnanswered(() => sends.first(first), sends.lost)
	if (job === null || rest.length === 0) {
		return { job, unsent: [], error: null }
	}
	for (const [index, part] of rest.entries()) {
		if (sends.stopped?.() === true) {
			return { job: await reread(job, sends), unsent: rest.slice(index).flat(), error: null }
		}
		try {
			await sendAgainIfUnanswered(() => sends.later(part, job), sends.lost)
		} catch (error) {
			logger.error('A later part of the start did not reach the server', { error })
			return { job: await reread(job, sends), unsent: rest.slice(index).flat(), error }
		}
	}
	return { job: await reread(job, sends), unsent: [], error: null }
}

/** The job read again after its parts; the first part's answer when it cannot be read. */
async function reread<J, T>(job: J, sends: StartSends<J, T>): Promise<J | null> {
	try {
		return await sends.reread(job)
	} catch (error) {
		logger.warn('Could not read the job again after the parts of its start', { error })
		return job
	}
}
