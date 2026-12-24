// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { createTileRenderer } from '../../../src/edit/tile-renderer.ts'
import { exposed, sourceNamed } from './edit-fakes.ts'

/** A renderer over a painter that draws at the given size, its canvases recording what is drawn and encoded. */
function rendererOf(painted: { width: number, height: number }, blob: Blob | null = new Blob(['jpeg'])) {
	const sizes: string[] = []
	const encoded: unknown[][] = []
	const renderThumb = createTileRenderer({ paint: (target) => void Object.assign(target, painted) }, () => {
		const canvas = document.createElement('canvas')
		return Object.assign(canvas, {
			getContext: () => ({ drawImage: (_image: unknown, _x: number, _y: number, width: number, height: number) => sizes.push(`${width}x${height}`) }),
			toBlob: (done: (made: Blob | null) => void, ...as: unknown[]) => {
				encoded.push([canvas.width, canvas.height, ...as])
				done(blob)
			},
		})
	})
	return { renderThumb, sizes, encoded }
}

describe('the render of an edited thumbnail', () => {
	// spec: EDIT-007.1
	it('is a JPEG of quality 0.85 at the pixels the painter drew', async () => {
		const { renderThumb, sizes, encoded } = rendererOf({ width: 171, height: 171 })

		expect(await (await renderThumb(sourceNamed('a'), exposed(1), { width: 171, height: 171 })).text()).toBe('jpeg')

		expect(sizes).toEqual([])
		expect(encoded).toEqual([[171, 171, 'image/jpeg', 0.85]])
	})

	it('is made smaller by halves, the last step to the size asked for', async () => {
		const { renderThumb, sizes, encoded } = rendererOf({ width: 1024, height: 683 })

		await renderThumb(sourceNamed('a'), exposed(1), { width: 256, height: 171 })
		await renderThumb(sourceNamed('a'), exposed(1), { width: 200, height: 133 })

		expect(sizes).toEqual(['512x342', '256x171', '512x342', '256x171', '200x133'])
		expect(encoded.map(([width, height]) => [width, height])).toEqual([[256, 171], [200, 133]])
	})

	it('fails when the browser cannot encode it', async () => {
		const { renderThumb } = rendererOf({ width: 6, height: 4 }, null)

		await expect(renderThumb(sourceNamed('a'), exposed(1), { width: 6, height: 4 })).rejects.toThrow('The browser could not encode the thumbnail.')
	})
})
