// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest'
import { ApiResponseError } from '../../../src/api/core.ts'
import { FlagsStillSavingError, RequestTimeoutError } from '../../../src/logic/timed-request.ts'
import { sendAgainIfUnanswered, startFailure } from '../../../src/trash/start-failure.ts'

const unanswered = () => Object.assign(new Error('Network Error'), { isAxiosError: true, response: undefined })
const answered = (status: number) => Object.assign(new Error(`Request failed with status code ${status}`), { isAxiosError: true, response: { status } })
const refused = (status: number, error: string) => Object.assign(new Error(error), { isAxiosError: true, response: { status, data: { error } } })

describe('startFailure', () => {
	// spec: DELETE-005.50, DELETE-005.52, DELETE-002.11
	it.each([
		['an axios error without an answer', unanswered(), 'unreachable'],
		['flags still on their way', new FlagsStillSavingError(), 'flagsSaving'],
		['the trash bin turned off', refused(409, 'trash-bin-disabled'), 'trashBinOff'],
		['protected originals', refused(403, 'protected'), 'protected'],
		['a request that ran out of time', new RequestTimeoutError(1000), 'unreachable'],
		['an axios error the server answered', answered(500), 'notAccepted'],
		['an answer of a shape the app does not know', new ApiResponseError('no run'), 'notAccepted'],
		['an error of the app before sending', new TypeError('files is undefined'), 'notStarted'],
		['a thrown value that is no error', 'boom', 'notStarted'],
	])('names %s', (_, error, reason) => {
		expect(startFailure(error)).toBe(reason)
	})
})

describe('sendAgainIfUnanswered', () => {
	// spec: DELETE-005.52
	it('sends once more after no answer and gives the second answer', async () => {
		const send = vi.fn().mockRejectedValueOnce(unanswered()).mockResolvedValueOnce('run')
		const lost = vi.fn()

		await expect(sendAgainIfUnanswered(send, lost)).resolves.toBe('run')
		expect([send.mock.calls.length, lost.mock.calls.length]).toEqual([2, 1])
	})

	// spec: DELETE-005.52
	it('gives up after the second send without an answer', async () => {
		const second = unanswered()
		const send = vi.fn().mockRejectedValueOnce(unanswered()).mockRejectedValueOnce(second)

		await expect(sendAgainIfUnanswered(send, vi.fn())).rejects.toBe(second)
		expect(send).toHaveBeenCalledTimes(2)
	})

	// spec: DELETE-005.52
	it('never sends again what the server answered or the app failed to send', async () => {
		for (const error of [answered(409), new TypeError('files is undefined')]) {
			const send = vi.fn().mockRejectedValueOnce(error)
			const lost = vi.fn()

			await expect(sendAgainIfUnanswered(send, lost)).rejects.toBe(error)
			expect([send.mock.calls.length, lost.mock.calls.length]).toEqual([1, 0])
		}
	})
})
