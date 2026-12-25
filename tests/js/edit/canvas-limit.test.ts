// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { canvasLimit } from '../../../src/edit/canvas-limit.ts'
import { EditingUnavailableError } from '../../../src/edit/webgl-support.ts'

/** A device whose canvases keep a pixel up to `canvas` px and whose WebGL draws up to `texture` px and `viewport`. */
function deviceOf({ canvas, texture = 16384, viewport = [32768, 32768], hasWebGl = true }: { canvas: number, texture?: number, viewport?: [number, number], hasWebGl?: boolean }) {
	const probed: number[] = []
	const left: number[] = []
	const asked: unknown[] = []
	const gl = { MAX_TEXTURE_SIZE: 1, MAX_VIEWPORT_DIMS: 2, getParameter: (name: number) => (name === 1 ? texture : Int32Array.from(viewport)), getExtension: () => null, isContextLost: () => false }
	const newCanvas = () => {
		const made = document.createElement('canvas')
		let painted: number[] = []
		left.push(0)
		const at = left.length - 1
		const context = {
			fillStyle: '',
			fillRect: (...area: number[]) => (painted = area),
			getImageData: (x: number, y: number) => {
				probed.push(made.width)
				left[at] = made.width
				return { data: Uint8ClampedArray.from(made.width <= canvas && painted[0] === x && painted[1] === y && x === made.width - 1 && y === made.height - 1 ? [255, 255, 255, 255] : [0, 0, 0, 0]) }
			},
		}
		// A canvas keeps the kind of its first context and gives no other.
		let first: string | null = null
		return Object.assign(made, { getContext: (kind: string, options?: unknown) => {
			if (kind === '2d') {
				asked.push(options)
			}
			first ??= kind
			return first !== kind ? null : kind === '2d' ? context : hasWebGl ? gl : null
		} })
	}
	const made: HTMLCanvasElement[] = []
	const tracked = () => {
		const canvas = newCanvas()
		made.push(canvas)
		return canvas
	}
	/** As the app's own, whose context is asked for when it is made. */
	const newRenderCanvas = () => {
		const canvas = tracked()
		canvas.getContext('webgl2')
		return canvas
	}
	return { probed, made, asked, limit: canvasLimit(newRenderCanvas, tracked) }
}

describe('the longest edge this device renders', () => {
	// spec: EDIT-008.4
	it.each([
		['the largest probe that keeps its pixel', { canvas: 16384 }, 16384, [16384]],
		['the next half of one that loses it', { canvas: 8192 }, 8192, [16384, 8192]],
		['4096 px after two', { canvas: 4096 }, 4096, [16384, 8192, 4096]],
		['4096 px where no probe keeps it', { canvas: 100 }, 4096, [16384, 8192, 4096]],
		['no more than a texture', { canvas: 16384, texture: 10000 }, 10000, [10000]],
		['no more than the smaller side of the viewport', { canvas: 16384, viewport: [16384, 6000] as [number, number] }, 6000, [6000]],
		['less than 4096 px on a device with smaller textures', { canvas: 100, texture: 2048 }, 2048, [2048]],
	])('is %s', (_what, device, expected, probes) => {
		const { limit, probed } = deviceOf(device)

		expect(limit()).toBe(expected)
		expect(probed).toEqual(probes)
	})

	it('is measured once and frees every canvas it drew on', () => {
		const { limit, probed, made } = deviceOf({ canvas: 8192 })
		limit()
		limit()

		expect(probed).toEqual([16384, 8192])
		expect(made.filter(({ width }) => width > 300)).toEqual([])
	})

	// spec: EDIT-008.4
	it('is read from canvases in memory, as a read from the GPU copies the whole canvas and stops the page', () => {
		const { limit, asked } = deviceOf({ canvas: 8192 })
		limit()

		expect(asked).toEqual([{ willReadFrequently: true }, { willReadFrequently: true }])
	})

	it('is no answer without WebGL2', () => {
		expect(() => deviceOf({ canvas: 8192, hasWebGl: false }).limit()).toThrow(EditingUnavailableError)
	})
})
