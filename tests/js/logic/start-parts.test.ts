// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { START_PART_BYTES, startParts } from '../../../src/logic/start-parts.ts'

/** A picture as a start carries it, with a long folder so a part fills early. */
function picture(id: number) {
	return { id, folder: `/Photos/2025/Summer trip to the coast/Day ${id % 7}`, bytes: 123_456_789, files: [{ fileId: id, etag: `etag-${id}-0123456789abcdef` }, { fileId: id + 100_000, etag: `etag-${id}-fedcba9876543210` }] }
}

/** The UTF-8 bytes of a value as JSON. */
const bytesOf = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length

describe('startParts', () => {
	// spec: DELETE-005.53
	it('cuts a large start into parts of at most 16 KiB of JSON, in order', () => {
		const pictures = Array.from({ length: 640 }, (_, index) => picture(index + 1))

		const parts = startParts(pictures)

		expect(START_PART_BYTES).toBe(16 * 1024)
		expect(bytesOf({ pictures })).toBeGreaterThan(100_000)
		expect(parts.length).toBeGreaterThan(5)
		expect(parts.flat()).toEqual(pictures)
		parts.forEach((part) => expect(bytesOf({ pictures: part, runId: 'run-0123456789ab' })).toBeLessThanOrEqual(START_PART_BYTES))
		expect(bytesOf({ pictures: [...parts[0]!, parts[1]![0]] })).toBeGreaterThan(START_PART_BYTES - 512)
	})

	// spec: DELETE-005.53
	it('keeps a small start in one part, sends nothing for none, and an item over the limit alone', () => {
		const huge = { ...picture(1), folder: 'x'.repeat(START_PART_BYTES) }

		expect(startParts([picture(1), picture(2)])).toEqual([[picture(1), picture(2)]])
		expect(startParts([])).toEqual([])
		expect(startParts([picture(2), huge, picture(3)])).toEqual([[picture(2)], [huge], [picture(3)]])
	})

	// spec: DELETE-005.53
	it('counts a character beyond ASCII by its UTF-8 bytes', () => {
		const umlauts = Array.from({ length: 400 }, (_, index) => ({ ...picture(index), folder: `/Fotos/${'ü'.repeat(40)}` }))

		startParts(umlauts).forEach((part) => expect(bytesOf({ pictures: part, runId: 'run-0123456789ab' })).toBeLessThanOrEqual(START_PART_BYTES))
	})
})
