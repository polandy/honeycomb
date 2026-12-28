// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { imageHistogram } from '../../../src/edit/image-histogram.ts'
import { useCanvas2d } from '../fake-canvas-2d.ts'

afterEach(() => {
	vi.restoreAllMocks()
})

/** A loaded picture of the size. */
function canvasOf(width: number, height: number): HTMLCanvasElement {
	return Object.assign(document.createElement('canvas'), { width, height })
}

describe('imageHistogram', () => {
	// spec: EDIT-009.4
	it.each([[4096, 2048, 256, 128], [100, 3000, 9, 256], [120, 80, 120, 80], [5000, 1, 256, 1]])('counts a picture of %i × %i on %i × %i', (width, height, small, low) => {
		const picture = canvasOf(width, height)
		const { copies } = useCanvas2d(() => [255, 0, 128, 255])
		const counted = imageHistogram(picture)

		expect(copies).toEqual([{ image: picture, width: small, height: low }])
		expect([counted?.r[63], counted?.g[0], counted?.b[32]]).toEqual([small * low, small * low, small * low])
	})

	it('is null for a picture the browser lets nobody read', () => {
		useCanvas2d(() => new DOMException('tainted', 'SecurityError'))

		expect(imageHistogram(canvasOf(10, 10))).toBeNull()
	})

	it('fails loud on anything else', () => {
		useCanvas2d(() => new RangeError('out of memory'))

		expect(() => imageHistogram(canvasOf(10, 10))).toThrow('out of memory')
	})
})
