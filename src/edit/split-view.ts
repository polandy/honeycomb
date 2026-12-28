// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Size, Zoom } from '../logic/loupe-zoom.ts'
import type { CanvasArea } from './renderer.ts'

import { splitAt } from '../logic/edit/compare.ts'
import { reorientedCrop } from '../logic/xmp/edit-merge.ts'

/** Where the divider stands on the stage, which stays with the screen while the photo zooms and pans, and the share of the shown photo left of it. */
export function dividerOf(position: number, fitted: Size, stage: Size, zoom: Zoom) {
	const width = fitted.width * zoom.scale
	const height = fitted.height * zoom.scale
	const left = (stage.width - width) / 2 + zoom.x
	const top = (stage.height - height) / 2 + zoom.y
	const x = (stage.width - fitted.width) / 2 + position * fitted.width
	const box = { left: Math.max(0, left), right: Math.min(stage.width, left + width), top: Math.max(0, top), bottom: Math.min(stage.height, top + height) }
	return { x, box, position, share: splitAt((x - left) / width, 1) }
}

/** The canvas pixels left of the share of the photo as shown; the canvas lies in the loaded orientation. Null for none. */
export function uneditedArea(share: number, shown: Size, canvas: Size, orientation: number, loadedOrientation: number): CanvasArea | null {
	const width = Math.round(splitAt(share, shown.width))
	if (width === 0) {
		return null
	}
	// A crop is measured from the photo's middle, so it turns with the photo.
	const { cx, cy, w, h } = reorientedCrop({ cx: (width - shown.width) / 2, cy: 0, w: width, h: shown.height, angle: 0 }, orientation, loadedOrientation)!
	return { left: canvas.width / 2 + cx - w / 2, top: canvas.height / 2 + cy - h / 2, width: w, height: h }
}
