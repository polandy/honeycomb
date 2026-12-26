// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { createTileRenderer } from '../../../src/edit/tile-renderer.ts'
import { deferred, exposed, sourceNamed } from './edit-fakes.ts'

/** A renderer over a painter that gives white pixels of the given size, its canvases recording what is drawn and encoded. */
function rendererOf({ width, height }: { width: number, height: number }, blob: Blob | null = new Blob(['jpeg']), prepare = async () => undefined as void) {
	const sizes: string[] = []
	const encoded: unknown[][] = []
	const contexts: unknown[] = []
	const put: number[][] = []
	const pixels = vi.fn(() => ({ width, height, data: new Uint8ClampedArray(width * height * 4).fill(255) }))
	const renderThumb = createTileRenderer({ prepare, pixels }, () => {
		const canvas = document.createElement('canvas')
		return Object.assign(canvas, {
			getContext: (_kind: string, options: unknown) => {
				contexts.push(options)
				return {
					createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
					putImageData: ({ data }: ImageData) => put.push([canvas.width, canvas.height, data.length, Math.min(...data.slice(0, 4))]),
					drawImage: (_image: unknown, _x: number, _y: number, w: number, h: number) => sizes.push(`${w}x${h}`),
				}
			},
			toBlob: (done: (made: Blob | null) => void, ...as: unknown[]) => {
				encoded.push([canvas.width, canvas.height, ...as])
				done(blob)
			},
		})
	})
	return { renderThumb, sizes, encoded, contexts, put, pixels }
}

describe('the render of an edited thumbnail', () => {
	// spec: EDIT-007.1
	it('is a JPEG of quality 0.85 at the pixels the painter drew', async () => {
		const { renderThumb, sizes, encoded, put } = rendererOf({ width: 171, height: 171 })

		expect(await (await renderThumb(sourceNamed('a'), exposed(1), { width: 171, height: 171 })).text()).toBe('jpeg')

		expect(sizes).toEqual([])
		expect(put).toEqual([[171, 171, 171 * 171 * 4, 255]])
		expect(encoded).toEqual([[171, 171, 'image/jpeg', 0.85]])
	})

	it('is made smaller by halves, the last step to the size asked for', async () => {
		const { renderThumb, sizes, encoded } = rendererOf({ width: 1024, height: 683 })

		await renderThumb(sourceNamed('a'), exposed(1), { width: 256, height: 171 })
		await renderThumb(sourceNamed('a'), exposed(1), { width: 200, height: 133 })

		expect(sizes).toEqual(['512x342', '256x171', '512x342', '256x171', '200x133'])
		expect(encoded.map(([width, height]) => [width, height])).toEqual([[256, 171], [200, 133]])
	})

	// spec: EDIT-007.16
	it('waits for the device before it reads the picture, and keeps every canvas in memory', async () => {
		const ready = deferred<void>()
		const { renderThumb, contexts, pixels } = rendererOf({ width: 512, height: 342 }, undefined, () => ready.promise)
		const thumb = renderThumb(sourceNamed('a'), exposed(1), { width: 100, height: 67 })
		await Promise.resolve()
		expect(pixels).not.toHaveBeenCalled()

		ready.resolve()
		await thumb
		expect(contexts.length).toBeGreaterThan(1)
		contexts.forEach((options) => expect(options).toEqual({ willReadFrequently: true }))
	})

	it('fails when the browser cannot encode it', async () => {
		const { renderThumb } = rendererOf({ width: 6, height: 4 }, null)

		await expect(renderThumb(sourceNamed('a'), exposed(1), { width: 6, height: 4 })).rejects.toThrow('The browser could not encode the thumbnail.')
	})
})
