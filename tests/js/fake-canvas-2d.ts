// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { vi } from 'vitest'

/** One RGBA pixel. */
export type Pixel = readonly [number, number, number, number]

/** Gives every canvas a 2D context that records: `pixelOf` is the colour a drawn image has everywhere, or what reading it throws. A WebGL2 context a test installed before stays. */
export function useCanvas2d(pixelOf: (image: unknown) => Pixel | Error = () => [0, 0, 0, 255]) {
	const before = vi.isMockFunction(HTMLCanvasElement.prototype.getContext) ? vi.mocked(HTMLCanvasElement.prototype.getContext).getMockImplementation() : undefined
	/** The images copied, with the size they were drawn at. */
	const copies: { image: unknown, width: number, height: number }[] = []
	/** The curves filled, each with its colour, its blending and its points. */
	const fills: { colour: string, blending: string, points: [number, number][] }[] = []
	let cleared = 0
	const contexts = new Map<HTMLCanvasElement, object>()
	const contextOf = () => {
		let drawn: unknown = null
		let points: [number, number][] = []
		const context = {
			globalCompositeOperation: 'source-over',
			fillStyle: '',
			clearRect: () => void (cleared += 1),
			beginPath: () => void (points = []),
			moveTo: (x: number, y: number) => void points.push([x, y]),
			lineTo: (x: number, y: number) => void points.push([x, y]),
			fill: () => void fills.push({ colour: context.fillStyle, blending: context.globalCompositeOperation, points }),
			drawImage: (image: unknown, _x: number, _y: number, width: number, height: number) => {
				drawn = image
				copies.push({ image, width, height })
			},
			getImageData: (_x: number, _y: number, width: number, height: number) => {
				const pixel = pixelOf(drawn)
				if (pixel instanceof Error) {
					throw pixel
				}
				return { data: Uint8ClampedArray.from({ length: width * height * 4 }, (_, at) => pixel[at % 4]!) }
			},
		}
		return context
	}
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function(this: HTMLCanvasElement, kind: string, ...options: unknown[]) {
		if (kind !== '2d') {
			return before?.call(this, kind as '2d', ...options as []) ?? null
		}
		contexts.set(this, contexts.get(this) ?? contextOf())
		return contexts.get(this)
	} as never)
	return { copies, fills, cleared: () => cleared }
}
