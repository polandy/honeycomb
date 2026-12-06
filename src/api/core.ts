// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

export { RequestTimeoutError } from '../logic/timed-request.ts'

/** The base path of honeycomb's endpoints. */
export const API = '/apps/honeycomb/api/v1'

/** Thrown when an endpoint answers with a body of the wrong shape. */
export class ApiResponseError extends Error {}

/** The code of an error answer's `{error}` body, `null` for anything else (APP-004). */
export function errorCodeOf(error: unknown): string | null {
	const code = isRecord(error) && isRecord(error.response) && isRecord(error.response.data) ? error.response.data.error : null
	return typeof code === 'string' ? code : null
}

/** The error code of a trash or move the server refused while `protect_originals` is on (ADR 0079). */
const PROTECTED_CODE = 'protected'

/** Whether the server refused the request because the originals are protected. */
export function isOriginalsProtected(error: unknown): boolean {
	return errorCodeOf(error) === PROTECTED_CODE
}

/** The reason of a `400` answer's `{error: 'request', reason}` body, `null` for anything else (APP-004). */
export function errorReasonOf(error: unknown): string | null {
	const reason = isRecord(error) && isRecord(error.response) && isRecord(error.response.data) ? error.response.data.reason : null
	return typeof reason === 'string' ? reason : null
}

/** Whether a response body is a JSON object. */
export function isRecord(data: unknown): data is Record<string, unknown> {
	return typeof data === 'object' && data !== null
}

/** The packs sent one after another, their answers joined. */
export async function inPacks<T, A>(packs: readonly (readonly T[])[], send: (batch: readonly T[]) => Promise<A[]>): Promise<A[]> {
	const answers: A[] = []
	for (const pack of packs) {
		answers.push(...await send(pack))
	}
	return answers
}
