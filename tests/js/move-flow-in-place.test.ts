// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Answer } from './move-fixtures.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { moveFlow } from './move-fixtures.ts'

/** The first file was already at its path and answers so; the other fails. */
const inPlaceAndFailed: Answer = async (request) => request.map((files) => files.map(({ fileId }, index) => (index === 0
	? { fileId, result: 'moved', replaced: false, path: '/Trip/IMG_1.JPG', newFileId: fileId, etag: 'etag' }
	: { fileId, result: 'notPermitted', replaced: false })))

describe('useMoveFlow: a file already in place', () => {
	// spec: MOVE-004.11
	it('offers no Undo when no file left its path', async () => {
		const { moving, pair, errors, errorActions } = moveFlow(inPlaceAndFailed)
		moving.open([pair])
		moving.choose('/Out')
		await flushPromises()

		await moving.confirm()

		expect(errors).toEqual(['Moved 1 file to Out · 1 failed'])
		expect(errorActions).toEqual([null])
	})
})
