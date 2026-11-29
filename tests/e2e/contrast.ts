// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator } from '@playwright/test'

/** The WCAG contrast ratio of two computed `rgb()` colours. */
export function contrast(a: string, b: string): number {
	const luminance = (color: string) => {
		const [red = 0, green = 0, blue = 0] = color.match(/\d+(\.\d+)?/g)!.slice(0, 3).map((part) => Number(part) / 255)
			.map((part) => (part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4))
		return 0.2126 * red + 0.7152 * green + 0.0722 * blue
	}
	const [first, second] = [luminance(a), luminance(b)]
	return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

/** The element's computed style property. */
export function style(element: Locator, property: 'backgroundColor' | 'borderTopColor' | 'color'): Promise<string> {
	return element.evaluate((each, name) => getComputedStyle(each)[name], property)
}

/** The first opaque background behind the element, as the pixels it stands on. */
export function surface(element: Locator): Promise<string> {
	return element.evaluate((each) => {
		for (let node: Element | null = each; node !== null; node = node.parentElement) {
			const color = getComputedStyle(node).backgroundColor
			if (color !== 'rgba(0, 0, 0, 0)' && color !== 'transparent') {
				return color
			}
		}
		return 'rgb(255, 255, 255)'
	})
}
