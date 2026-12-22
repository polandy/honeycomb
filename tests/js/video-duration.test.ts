// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { MetadataVideo } from '../../src/shared/video-duration.ts'

import { describe, expect, it } from 'vitest'
import { readVideoDuration } from '../../src/shared/video-duration.ts'

class FakeVideo extends EventTarget implements MetadataVideo {
	preload = ''
	src = ''
	duration = Number.NaN
}

describe('readVideoDuration', () => {
	// spec: GRID-001.41
	it('resolves the duration once the metadata has loaded, asking for metadata only', async () => {
		const video = new FakeVideo()
		const read = readVideoDuration('/clip.mp4', () => video)
		video.duration = 7.2
		video.dispatchEvent(new Event('loadedmetadata'))

		expect(await read).toBe(7.2)
		expect(video.preload).toBe('metadata')
		expect(video.src).toBe('')
	})

	// spec: GRID-001.41
	it('resolves null for a duration that is not finite', async () => {
		const video = new FakeVideo()
		const read = readVideoDuration('/stream.mp4', () => video)
		video.duration = Number.POSITIVE_INFINITY
		video.dispatchEvent(new Event('loadedmetadata'))

		expect(await read).toBeNull()
	})

	// spec: GRID-001.41
	it('resolves null when the browser cannot read the file', async () => {
		const video = new FakeVideo()
		const read = readVideoDuration('/broken.mp4', () => video)
		video.dispatchEvent(new Event('error'))

		expect(await read).toBeNull()
	})
})
