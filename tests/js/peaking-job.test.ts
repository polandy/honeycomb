// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PeakingRequest } from '../../src/series/peaking-job.ts'

import { describe, expect, it, vi } from 'vitest'
import { edgeMask } from '../../src/logic/focus-peaking.ts'
import { measureSharpness } from '../../src/logic/sharpness.ts'
import { peakingJob } from '../../src/series/peaking-job.ts'

/** A drawn part: noise from a fixed seed. */
const noise = (width: number, height: number) => Uint8ClampedArray.from({ length: width * height * 4 }, (_, index) => (index * 37 + (index >> 3) * 11) % 256)

/** A decoded bitmap of a size that records whether it was closed. */
const bitmap = (width: number, height: number) => ({ width, height, close: vi.fn() })

/** A 2D context that reads back noise of the drawn size. */
function context() {
	let size = { width: 0, height: 0 }
	return {
		drawImage: vi.fn((_image: unknown, _sx: number, _sy: number, _sw: number, _sh: number, _dx: number, _dy: number, width: number, height: number) => {
			size = { width, height }
		}),
		getImageData: vi.fn(() => ({ data: noise(size.width, size.height) })),
	}
}

/** Worker seams that decode each URL to its bitmap and draw in `drawn`. */
function seams(bitmaps: Record<string, ReturnType<typeof bitmap>>, drawn: ReturnType<typeof context> | null = context()) {
	return {
		fetch: vi.fn(async (url: string) => (url in bitmaps ? new Response(new Blob([url])) : new Response(null, { status: 404 }))),
		decode: vi.fn(async (blob: Blob) => bitmaps[await blob.text()] as unknown as ImageBitmap),
		canvas: vi.fn(() => ({ getContext: () => drawn }) as unknown as OffscreenCanvas),
	}
}

/** A request for the visible part of a URL. */
const request = (id: number, url: string, embeddedPreview = false): PeakingRequest => ({ id, url, embeddedPreview, part: { x: 0.5, y: 0.5, width: 0.1, height: 0.1 }, display: { width: 40, height: 40 } })

describe('peakingJob', () => {
	// spec: SERIES-010.17
	it('draws only the visible part, at most at its displayed size, and answers its mask and sharpness', async () => {
		const drawn = context()
		const decoded = bitmap(600, 400)
		const job = peakingJob(seams({ '/full/1': decoded }, drawn))

		const answer = await job(request(7, '/full/1'))

		expect(drawn.drawImage).toHaveBeenCalledWith(decoded, 300, 200, 60, 40, 0, 0, 40, 27)
		expect(answer).toEqual({ id: 7, result: 'measured', mask: edgeMask(noise(40, 27), 40, 27), sharpness: measureSharpness(noise(40, 27), 40, 27).sharpness })
	})

	// spec: SERIES-010.17
	it('decodes a photo once and keeps the last two', async () => {
		const bitmaps = { '/a': bitmap(600, 400), '/b': bitmap(600, 400), '/c': bitmap(600, 400) }
		const fake = seams(bitmaps)
		const job = peakingJob(fake)

		await job(request(1, '/a'))
		await job(request(2, '/a'))
		await job(request(3, '/b'))
		await job(request(4, '/c'))

		expect(fake.fetch.mock.calls.map(([url]) => url)).toEqual(['/a', '/b', '/c'])
		expect(bitmaps['/a'].close).toHaveBeenCalledOnce()
		expect(bitmaps['/b'].close).not.toHaveBeenCalled()
	})

	// spec: SERIES-010.19
	it('skips a RAW-only preview under 2 MP and measures a JPEG of the same size', async () => {
		const drawn = context()
		const job = peakingJob(seams({ '/raw': bitmap(600, 400), '/jpeg': bitmap(600, 400) }, drawn))

		await expect(job(request(1, '/raw', true))).resolves.toEqual({ id: 1, result: 'skipped', pixels: 240_000 })
		expect(drawn.drawImage).not.toHaveBeenCalled()
		await expect(job(request(2, '/jpeg'))).resolves.toMatchObject({ id: 2, result: 'measured' })
	})

	// spec: SERIES-010.17
	it('answers failed with the reason for a missing photo and tries it again later', async () => {
		const fake = seams({})
		const job = peakingJob(fake)

		await expect(job(request(1, '/gone'))).resolves.toEqual({ id: 1, result: 'failed', reason: 'Full image answered 404' })
		await job(request(2, '/gone'))
		expect(fake.fetch).toHaveBeenCalledTimes(2)
	})

	// spec: SERIES-010.17
	it('answers failed without a 2D canvas', async () => {
		const job = peakingJob(seams({ '/a': bitmap(600, 400) }, null))

		await expect(job(request(1, '/a'))).resolves.toEqual({ id: 1, result: 'failed', reason: 'No 2D canvas for focus peaking' })
	})
})
