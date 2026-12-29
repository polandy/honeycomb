// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { lockPause, writeEdits } from '../../../src/edit/edit-save.ts'
import { logger } from '../../../src/shared/logger.ts'
import { listingEntry, pictureOf } from '../logic/listing-entries.ts'
import { exposed, failureOf, pairOf, SIZE, writeOf } from './edit-fakes.ts'

describe('writeEdits', () => {
	const edit = writeOf(exposed(1))
	const pair = pairOf(1)
	const withoutSidecar = pictureOf(listingEntry(5, '/P/IMG_5.JPG', SIZE))

	beforeEach(() => {
		vi.spyOn(logger, 'error').mockImplementation(() => undefined)
	})

	// spec: EDIT-004.12
	it('answers the failures of the write and what it did', async () => {
		const answer = { failed: [failureOf(pair, 'locked')], traces: new Map([[pair, []]]) }

		expect(await writeEdits(async () => answer, [{ picture: pair, edit }])).toEqual(answer)
	})

	// spec: EDIT-004.12
	it('counts a write that breaks off as failed for every sidecar, and names the photo where there is none yet', async () => {
		const { failed } = await writeEdits(async () => Promise.reject(new Error('ECONNRESET')), [{ picture: pair, edit }, { picture: withoutSidecar, edit }])

		expect(failed.map(({ path, reason }) => [path, reason])).toEqual([['/P/IMG_1.JPG.xmp', 'failed'], ['/P/IMG_1.CR3.xmp', 'failed'], ['/P/IMG_5.JPG', 'failed']])
	})
})

describe('lockPause', () => {
	// spec: EDIT-004.22
	it('ends after half a second', async () => {
		vi.useFakeTimers()
		try {
			let isOver = false
			const pause = lockPause().then(() => (isOver = true))
			await vi.advanceTimersByTimeAsync(499)
			expect(isOver).toBe(false)
			await vi.advanceTimersByTimeAsync(1)
			await pause
			expect(isOver).toBe(true)
		} finally {
			vi.useRealTimers()
		}
	})
})
