// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { TrashFailure } from '../logic/trash-report.ts'

import { ApiResponseError, errorCodeOf, isOriginalsProtected, TRASH_BIN_DISABLED } from '../api/core.ts'
import { isUnanswered } from '../logic/flag-settle.ts'
import { FlagsStillSavingError } from '../logic/timed-request.ts'
import { TRASH_STOPS } from '../logic/trash-report.ts'

/** Sends `send` once more when it got no answer, as a POST the browser lost on a closed connection (DELETE-005.52). */
export async function sendAgainIfUnanswered<T>(send: () => Promise<T>, lost: (error: unknown) => void): Promise<T> {
	try {
		return await send()
	} catch (error) {
		if (!isUnanswered(error)) {
			throw error
		}
		lost(error)
		return send()
	}
}

/** Thrown when a start got no answer and the server could not be asked about it, so the run may be on. */
export class StartUnknownError extends Error {
	/** Names the state for the log. */
	constructor() {
		super('The start of the delete run got no answer and could not be looked up.')
		this.name = 'StartUnknownError'
	}
}

/** Why a start failed: flags still on their way, the trash bin off, protected originals, no answer, another answer the server gave, or an error of the app before it was sent (DELETE-005.50, .52). */
export function startFailure(error: unknown): TrashFailure {
	if (error instanceof FlagsStillSavingError) {
		return TRASH_STOPS.flagsSaving
	}
	if (error instanceof StartUnknownError) {
		return TRASH_STOPS.noAnswer
	}
	if (isOriginalsProtected(error)) {
		return TRASH_STOPS.protected
	}
	if (errorCodeOf(error) === TRASH_BIN_DISABLED) {
		return TRASH_STOPS.trashBinOff
	}
	if (isUnanswered(error)) {
		return TRASH_STOPS.unreachable
	}
	return error instanceof ApiResponseError || isAnswered(error) ? TRASH_STOPS.notAccepted : TRASH_STOPS.notStarted
}

/** Whether an error is an axios error the server answered. */
function isAnswered(error: unknown): boolean {
	return typeof error === 'object' && error !== null && 'isAxiosError' in error && error.isAxiosError === true && 'response' in error && error.response !== undefined
}
