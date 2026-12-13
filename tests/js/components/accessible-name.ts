// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** An element's accessible name as a screen reader gets it: its label, else its text outside `aria-hidden`, word by word. */
export function nameOf(element: Element): string {
	const label = element.getAttribute('aria-label')
	if (label !== null) {
		return label
	}
	const words: string[] = []
	const walk = (node: Node) => {
		if (node instanceof Element && node.getAttribute('aria-hidden') === 'true') {
			return
		}
		if (node.nodeType === Node.TEXT_NODE) {
			words.push(node.textContent ?? '')
		}
		node.childNodes.forEach(walk)
	}
	walk(element)
	return words.join(' ').replace(/\s+/g, ' ').trim()
}
