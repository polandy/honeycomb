// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Answer } from './move-fixtures.ts'

import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RequestTimeoutError } from '../../src/logic/timed-request.ts'
import { logger } from '../../src/shared/logger.ts'
import { allMoved, moveFlow } from './move-fixtures.ts'

const ONE_PICTURE = { pictures: 1, files: 500 }
const timeout: Answer = () => Promise.reject(new Error('Gateway Timeout'))

/** A flow whose move endpoint answers each request with the next of `answers`. */
function chunkedFlow(...answers: Answer[]) {
	return moveFlow((request) => answers.shift()!(request), { chunks: ONE_PICTURE })
}

afterEach(() => vi.restoreAllMocks())

describe('useMoveFlow: requests in chunks', () => {
	// spec: MOVE-004.17
	it('sends whole pictures a chunk per request and shows how many photos were sent', async () => {
		let release = () => {}
		const { moving, pair, single, sunset, sent, pictures } = chunkedFlow(allMoved(), (request) => new Promise((resolve) => {
			release = () => void allMoved()(request).then(resolve)
		}))
		moving.open([pair, single])
		moving.choose('/Out')
		await flushPromises()

		const done = moving.confirm()
		await flushPromises()
		expect(moving.progress.value).toEqual({ done: 1, total: 2 })
		release()
		await done

		expect(sent.map((request) => request.map((files) => files.map(({ fileId }) => fileId)))).toEqual([[[2, 1]], [[4]]])
		expect(pictures.value).toEqual([sunset])
		expect(moving.progress.value).toBeNull()
	})

	// spec: MOVE-004.18
	it('keeps what the first chunk moved, leaves the rest whole, reports it and offers Undo when a later request fails', async () => {
		const error = vi.spyOn(logger, 'error').mockImplementation(() => {})
		const { moving, pair, single, sunset, pictures, errors, errorActions } = chunkedFlow(allMoved(), timeout)
		moving.open([pair, single, sunset])
		moving.choose('/Out')
		await flushPromises()

		await moving.confirm()

		expect(pictures.value.map((picture) => picture.baseName)).toEqual(['IMG_2', 'sunset'])
		expect(pictures.value.every((picture) => picture.rendered !== null)).toBe(true)
		expect(moving.report.value!.failed.map(({ file, result }) => [file.entry.fileId, result])).toEqual([[4, 'failed'], [5, 'notSent']])
		expect(errors).toEqual(['Moved 2 files to Out · 1 failed · 1 not sent'])
		expect(errorActions.at(-1)).toMatchObject({ label: 'Undo' })
		expect(error).toHaveBeenCalledWith('Stopped the move after a failed request', expect.objectContaining({ error: expect.any(Error) }))
	})

	// spec: MOVE-004.29
	it('reports the files of a request that timed out as no answer, since the server may have moved them', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => {})
		const { moving, pair, single, sunset } = chunkedFlow(allMoved(), () => Promise.reject(new RequestTimeoutError(90_000)))
		moving.open([pair, single, sunset])
		moving.choose('/Out')
		await flushPromises()

		await moving.confirm()

		expect(moving.report.value!.failed.map(({ file, result }) => [file.entry.fileId, result])).toEqual([[4, 'noAnswer'], [5, 'notSent']])
	})

	// spec: MOVE-004.18
	it('counts the files an undo could not send as failed', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => {})
		const { moving, pair, single, toasts } = chunkedFlow(allMoved(), allMoved(), allMoved(), timeout)
		moving.open([pair, single])
		moving.choose('/Out')
		await flushPromises()
		await moving.confirm()

		toasts.at(-1)!.action!.run()
		await flushPromises()

		expect(toasts.at(-1)!.message).toBe('Moved 2 files back · 1 failed')
	})

	// spec: MOVE-005.11
	it('moves every file of every request back by the one Undo, in requests of its own', async () => {
		const moved = allMoved((fileId) => fileId + 100)
		const { moving, pair, single, sunset, sent, pictures, toasts } = chunkedFlow(moved, moved, moved, moved, moved, moved)
		moving.open([pair, single, sunset])
		moving.choose('/Out')
		await flushPromises()
		await moving.confirm()
		expect(sent).toHaveLength(3)
		expect(pictures.value).toEqual([])

		toasts.at(-1)!.action!.run()
		await flushPromises()

		expect(sent.slice(3).map((request) => request.map((files) => files.map(({ fileId, path }) => [fileId, path])))).toEqual([
			[[[102, '/Trip/IMG_1.JPG'], [101, '/Trip/IMG_1.CR3']]],
			[[[104, '/Trip/IMG_2.JPG']]],
			[[[105, '/Trip/sunset.JPG']]],
		])
		expect(pictures.value.map((picture) => picture.baseName)).toEqual(['IMG_1', 'IMG_2', 'sunset'])
		expect(toasts.at(-1)!.message).toBe('Moved 4 files back')
	})

	// spec: XMP-003.30
	it('writes the waiting sidecars and waits for every write before it moves anything, an undo too', async () => {
		const flushes: (() => void)[] = []
		const { moving, pair, sent, toasts } = moveFlow(allMoved(), { flush: () => new Promise<void>((resolve) => flushes.push(resolve)) })
		moving.open([pair])
		moving.choose('/Out')
		await flushPromises()

		const confirmed = moving.confirm()
		await flushPromises()
		expect(sent).toHaveLength(0)
		flushes[0]!()
		await confirmed
		expect(sent).toHaveLength(1)

		toasts.at(-1)!.action!.run()
		await flushPromises()
		expect(sent).toHaveLength(1)
		flushes[1]!()
		await flushPromises()
		expect(sent).toHaveLength(2)
	})
})
