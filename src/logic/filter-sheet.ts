// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { BAR_TRAVEL_PX } from './bar-visibility.ts'

/** How far the handle is dragged down before the sheet closes, in CSS pixels. */
export const SWIPE_CLOSE_PX = 40

/** Whether the grid scrolled far enough from where the sheet opened to close it (IMMICH-007.5). */
export function closesOnScroll(openedAt: number, top: number): boolean {
	return Math.abs(top - openedAt) >= BAR_TRAVEL_PX
}

/** Whether a drag of the handle from `startY` to `endY` is a swipe down that closes the sheet. */
export function closesOnSwipe(startY: number, endY: number): boolean {
	return endY - startY >= SWIPE_CLOSE_PX
}
