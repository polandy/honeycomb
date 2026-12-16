// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** The custom property holding the height of what stands at the foot of the page, which floating strips stay above. */
export const BOTTOM_INSET_PROPERTY = '--honeycomb-bottom-inset'

/** Tells floating strips how tall the bar at the foot of the page is. */
export function setBottomInset(height: number): void {
	document.documentElement.style.setProperty(BOTTOM_INSET_PROPERTY, `${height}px`)
}

/** Tells floating strips that nothing stands at the foot of the page any more. */
export function clearBottomInset(): void {
	document.documentElement.style.removeProperty(BOTTOM_INSET_PROPERTY)
}
