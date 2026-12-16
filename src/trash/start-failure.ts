// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { TrashFailure } from '../logic/trash-report.ts'

import { ApiResponseError } from '../api/core.ts'
import { isUnanswered } from '../logic/flag-settle.ts'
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

/** Why a start failed: no answer, an answer the server gave, or an error of the app before it was sent (DELETE-005.50, .52). */
export function startFailure(error: unknown): TrashFailure {
	if (isUnanswered(error)) {
		return TRASH_STOPS.unreachable
	}
	return error instanceof ApiResponseError || isAnswered(error) ? TRASH_STOPS.notAccepted : TRASH_STOPS.notStarted
}

/** Whether an error is an axios error the server answered. */
function isAnswered(error: unknown): boolean {
	return typeof error === 'object' && error !== null && 'isAxiosError' in error && error.isAxiosError === true && 'response' in error && error.response !== undefined
}
