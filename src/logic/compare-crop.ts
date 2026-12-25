// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ShareRect } from './compare-view.ts'
import type { Point, Size } from './loupe-zoom.ts'
import type { EditWrite } from './xmp/edit-merge.ts'

import { orientedSize, toScreen } from './edit/geometry.ts'
import { frameOf } from './edit/reference.ts'
import { displayTurn } from './orientation.ts'

/** Where the whole preview lies over the drawn picture: `box` in shares of it, `turned` in shares of the box before `turnCss`. */
interface OverlayPlace {
	readonly box: ShareRect
	/** The box's point the crop's angle turns about, as shares of it. */
	readonly origin: Point
	readonly angle: number
	readonly turned: ShareRect
	readonly turnCss: string
}

/** How an edited picture, turned and cropped, lies on its preview. */
export interface CropMap {
	/** The preview's size in photo pixels. */
	readonly preview: Size
	/** A part of the preview as shares of the drawn picture. */
	toFrame(rect: ShareRect): ShareRect
	/** A part of the drawn picture as the preview's smallest rectangle that covers it. */
	toPreview(rect: ShareRect): ShareRect
	readonly overlay: OverlayPlace
}

/** A matrix as CSS writes it: x' = a x + c y, y' = b x + d y. */
type CssMatrix = readonly [number, number, number, number]

const IDENTITY: CssMatrix = [1, 0, 0, 1]

/** The numbers of a turn's CSS matrix. */
function matrixOf(css: string): CssMatrix {
	const [a = 1, b = 0, c = 0, d = 1] = (css.match(/-?\d+/g) ?? []).map(Number)
	return [a, b, c, d]
}

/** The smallest rectangle around the mapped corners of one. */
function around(rect: ShareRect, map: (point: Point) => Point): ShareRect {
	const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => map({ x: rect.x + rect.width * x!, y: rect.y + rect.height * y! }))
	const xs = corners.map(({ x }) => x)
	const ys = corners.map(({ y }) => y)
	return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }
}

/** The part of the rectangle on the photo. */
function onPhoto({ x, y, width, height }: ShareRect): ShareRect {
	const left = Math.max(0, x)
	const top = Math.max(0, y)
	return { x: left, y: top, width: Math.min(1, x + width) - left, height: Math.min(1, y + height) - top }
}

/** The map of an edit on a preview upright by the file's own orientation; null where the drawn picture is the preview. */
export function cropMap(edit: EditWrite, own: number | null): CropMap | null {
	const crop = edit.settings?.crop ?? null
	const turn = displayTurn(edit.orientation, own)
	if (crop === null && turn.css === '') {
		return null
	}
	const [a, b, c, d] = turn.css === '' ? IDENTITY : matrixOf(turn.css)
	const oriented = orientedSize(edit.size, edit.orientation)
	const preview = turn.swapsAxes ? { width: oriented.height, height: oriented.width } : oriented
	const frame = frameOf(crop, oriented)
	const centre = toScreen({ x: frame.cx, y: frame.cy }, frame.angle)

	/** A preview share in the drawn picture's shares. */
	function framed({ x, y }: Point): Point {
		const px = (x - 0.5) * preview.width
		const py = (y - 0.5) * preview.height
		const shown = toScreen({ x: a * px + c * py, y: b * px + d * py }, frame.angle)
		return { x: (shown.x - centre.x) / frame.w + 0.5, y: (shown.y - centre.y) / frame.h + 0.5 }
	}

	/** A drawn share in the preview's shares; the turn's inverse is its transpose. */
	function previewed({ x, y }: Point): Point {
		const turned = toScreen({ x: (x - 0.5) * frame.w + centre.x, y: (y - 0.5) * frame.h + centre.y }, -frame.angle)
		return { x: (a * turned.x + b * turned.y) / preview.width + 0.5, y: (c * turned.x + d * turned.y) / preview.height + 0.5 }
	}

	const across = oriented.width / 2 + frame.cx
	const down = oriented.height / 2 + frame.cy
	const width = preview.width / oriented.width
	const height = preview.height / oriented.height
	return {
		preview,
		toFrame: (rect) => around(rect, framed),
		toPreview: (rect) => onPhoto(around(rect, previewed)),
		overlay: {
			box: { x: 0.5 - across / frame.w, y: 0.5 - down / frame.h, width: oriented.width / frame.w, height: oriented.height / frame.h },
			origin: { x: across / oriented.width, y: down / oriented.height },
			angle: frame.angle,
			turned: { x: (1 - width) / 2, y: (1 - height) / 2, width, height },
			turnCss: turn.css,
		},
	}
}
