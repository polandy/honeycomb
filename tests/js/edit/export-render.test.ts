// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { EditSource } from '../../../src/edit/edit-source.ts'
import type { Faults } from './fake-webgl.ts'

import { afterEach, describe, expect, it, vi } from 'vitest'
import { ExportRenderError, renderExport } from '../../../src/edit/export-render.ts'
import { EditingUnavailableError } from '../../../src/edit/webgl-support.ts'
import { exposed, NO_CHANGE } from './edit-fakes.ts'
import { fakeWebGl } from './fake-webgl.ts'
import { greySource } from './mount-edit.ts'

afterEach(() => vi.unstubAllGlobals())

type Encode = (type: string, quality: number) => Promise<Blob>
const jpeg: Encode = async (type) => new Blob([Uint8Array.of(1, 2, 3)], { type })

/** A render over fake canvases: the first is the WebGL2 one, the rest reduce the source. */
function renderWith(faults: Faults | null = {}, encode: Encode = jpeg) {
	const fake = fakeWebGl(faults ?? {})
	const encoded: unknown[][] = []
	const reduced: HTMLCanvasElement[] = []
	const sizes: string[] = []
	const { canvas } = fake
	Object.assign(canvas, {
		...(faults === null ? { getContext: () => null } : {}),
		toBlob: (done: (blob: Blob | null) => void, type: string, quality: number) => {
			encoded.push([canvas.width, canvas.height, type, quality])
			void encode(type, quality).then(done)
		},
	})
	const newCanvas = () => {
		const made = Object.assign(document.createElement('canvas'), { getContext: () => ({ drawImage: (_image: unknown, _x: number, _y: number, width: number, height: number) => sizes.push(`${width}x${height}`) }) })
		reduced.push(made as unknown as HTMLCanvasElement) // cast: only drawImage is used
		return reduced.at(-1)!
	}
	const render = (source: EditSource, settings = NO_CHANGE, size = { width: source.width, height: source.height }, quality = 90) => renderExport(source, settings, size, quality, { newRenderCanvas: () => canvas, newCanvas })
	return { fake, canvas, render, encoded, reduced, sizes }
}

describe('the render of the exported copy', () => {
	// spec: EDIT-008.10
	it.each([[95, 0.95], [90, 0.9], [80, 0.8]])('draws the edit once at the size and encodes a JPEG of quality %i', async (percent, quality) => {
		const { fake, render, encoded } = renderWith()

		expect(await render(greySource({ width: 600, height: 400 }), exposed(1), { width: 600, height: 400 }, percent)).toEqual(Uint8Array.of(1, 2, 3))

		expect(fake.draws).toHaveLength(1)
		expect(fake.draws[0]!.get('u_exposure')).toEqual([1])
		expect(encoded).toEqual([[600, 400, 'image/jpeg', quality]])
	})

	it('halves a much larger source first, so no pixel is skipped, and never below the copy', async () => {
		const { fake, render, sizes, reduced } = renderWith()
		await render(greySource({ width: 6000, height: 4000 }), NO_CHANGE, { width: 1200, height: 800 })

		expect(sizes).toEqual(['3000x2000', '1500x1000'])
		expect(fake.uploads[0]!.pixels).toBe(reduced.at(-1))
	})

	it('reduces by what the crop keeps, not by the whole photo', async () => {
		const { render, sizes } = renderWith()
		await render(greySource({ width: 6000, height: 4000 }), { ...NO_CHANGE, crop: { cx: 750, cy: 500, w: 1500, h: 1000, angle: 0 } }, { width: 1200, height: 800 })

		expect(sizes).toEqual([])
	})

	it('gives the context back and frees its canvases, also after a failure', async () => {
		for (const encode of [jpeg, async () => null as never]) {
			const { canvas, render, reduced, fake } = renderWith({}, encode)
			await render(greySource({ width: 6000, height: 4000 }), NO_CHANGE, { width: 1200, height: 800 }).catch(() => undefined)

			expect(fake.textures.size).toBe(0)
			expect([canvas, ...reduced].map(({ width, height }) => width * height)).toEqual([0, 0, 0])
		}
	})

	it.each([
		['gives no file', {}, async () => null as never],
		['gives a file of another kind', {}, async () => new Blob([], { type: 'image/png' })],
		['draws smaller than it was asked to', { maxDrawing: 300 }, jpeg],
		['loses its context while it draws', { lossesInCompile: 1 }, jpeg],
	])('fails by its typed error when the browser %s', async (_what, faults: Faults, encode: Encode) => {
		const { render } = renderWith(faults, encode)

		await expect(render(greySource({ width: 600, height: 400 }))).rejects.toThrow(ExportRenderError)
	})

	it('says that editing is not available without WebGL2', async () => {
		const { render } = renderWith(null)

		await expect(render(greySource({ width: 600, height: 400 }))).rejects.toThrow(EditingUnavailableError)
	})

	it('draws on an OffscreenCanvas where there is one with WebGL2, else on a canvas off the page', async () => {
		const asked: string[] = []
		const offscreen = (hasWebGl: boolean) => class {
			width = 1
			height = 1
			addEventListener = () => undefined
			getContext = (kind: string) => {
				asked.push(kind)
				return hasWebGl ? fakeWebGl().canvas.getContext('webgl2') : null
			}

			convertToBlob = async ({ type, quality }: { type: string, quality: number }) => {
				asked.push(`${type} ${quality}`)
				return new Blob([Uint8Array.of(7)], { type })
			}
		}
		vi.stubGlobal('OffscreenCanvas', offscreen(true))
		expect(await renderExport(greySource({ width: 6, height: 4 }), NO_CHANGE, { width: 6, height: 4 }, 80)).toEqual(Uint8Array.of(7))
		expect(asked.at(-1)).toBe('image/jpeg 0.8')

		vi.stubGlobal('OffscreenCanvas', offscreen(false))
		const { canvas } = renderWith()
		const create = vi.spyOn(document, 'createElement').mockReturnValue(canvas)
		expect(await renderExport(greySource({ width: 6, height: 4 }), NO_CHANGE, { width: 6, height: 4 }, 80)).toEqual(Uint8Array.of(1, 2, 3))
		create.mockRestore()
	})
})
