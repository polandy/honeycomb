// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** The custom property holding the room scrolled content leaves at its end for the floating strips. */
export const STRIP_ROOM_PROPERTY = '--honeycomb-strip-room'

/** The space a phone strip keeps below itself, as `job-strip.css` places it. */
const PHONE_STRIP_GAP = 8

const heights = new Map<symbol, number>()

/** Strips share one place, so the tallest decides the room. */
function publish(): void {
	const tallest = Math.max(0, ...heights.values())
	const style = document.documentElement.style
	if (tallest === 0) {
		style.removeProperty(STRIP_ROOM_PROPERTY)
		return
	}
	style.setProperty(STRIP_ROOM_PROPERTY, `${tallest + PHONE_STRIP_GAP}px`)
}

/** Records how tall the strip of `owner` is. */
export function setStripRoom(owner: symbol, height: number): void {
	heights.set(owner, height)
	publish()
}

/** Forgets the strip of `owner`. */
export function clearStripRoom(owner: symbol): void {
	heights.delete(owner)
	publish()
}
