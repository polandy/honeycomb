// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Scrolls a one-line row sideways only as far as a cut-off chip needs, never the page around it. */
export function revealChip(row: HTMLElement, chip: Element) {
	const line = row.getBoundingClientRect()
	const box = chip.getBoundingClientRect()
	if (box.left < line.left) {
		row.scrollLeft += box.left - line.left
	} else if (box.right > line.right) {
		row.scrollLeft += box.right - line.right
	}
}

/** Brings the row's first pressed chip into view, if it has one. */
export function revealPressed(row: HTMLElement) {
	const pressed = row.querySelector('[aria-pressed="true"]')
	if (pressed) {
		revealChip(row, pressed)
	}
}
