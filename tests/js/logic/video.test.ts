// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { davFilePath, formatDuration, isVideoEntry } from '../../../src/logic/video.ts'

describe('isVideoEntry', () => {
	// spec: GRID-001.41
	it.each([['video/mp4', true], ['video/quicktime', true], ['image/jpeg', false], ['application/octet-stream', false]])('%s is %s', (mime, expected) => {
		expect(isVideoEntry({ mime })).toBe(expected)
	})
})

describe('formatDuration', () => {
	// spec: GRID-001.41
	it.each([
		[7, '0:07'],
		[7.4, '0:07'],
		[59.6, '1:00'],
		[62, '1:02'],
		[600, '10:00'],
		[3723, '1:02:03'],
		[3600, '1:00:00'],
	])('%s s reads %s', (seconds, expected) => {
		expect(formatDuration(seconds)).toBe(expected)
	})

	// spec: GRID-001.41
	it.each([0, -3, Number.NaN, Number.POSITIVE_INFINITY])('%s s has no badge', (seconds) => {
		expect(formatDuration(seconds)).toBeNull()
	})
})

describe('davFilePath', () => {
	// spec: LOUPE-001.45
	it('encodes each segment and keeps the slashes', () => {
		expect(davFilePath('/Family Trips/2026 #1/clip é.mp4')).toBe('/Family%20Trips/2026%20%231/clip%20%C3%A9.mp4')
	})
})
