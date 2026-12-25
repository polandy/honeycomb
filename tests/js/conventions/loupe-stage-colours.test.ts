// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const source = (path: string) => readFileSync(new URL(`../../../src/${path}`, import.meta.url), 'utf8')
const CSS = source('app/stage-tokens.css')
/** The loupe's own rule and Edit's, which paint the colours. */
const LOUPE = source('components/photo-loupe.css').match(/\n\.photo-loupe \{([^}]*)\}/)?.[1] ?? ''
const EDIT = source('edit/edit-screen.css').match(/\n\.edit-screen \{([^}]*)\}/)?.[1] ?? ''
const MIN_CONTRAST = 4.5
/** The declarations of the rule the loupe and Edit share. */
const RULE = CSS.match(/\n\.photo-loupe,\n\.edit-screen \{([^}]*)\}/)?.[1] ?? ''
const tokenOf = (name: string) => RULE.match(new RegExp(`${name}:\\s*var\\((--[a-z-]+)\\)`))?.[1] ?? 'none'
const colour = (name: string) => CSS.match(new RegExp(`\\t${tokenOf(name)}:\\s*(#[0-9a-f]{6})`, 'i'))?.[1] ?? ''

/** The WCAG relative luminance of a #rrggbb colour. */
function luminance(hex: string) {
	const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
		const channel = Number.parseInt(hex.slice(i, i + 2), 16) / 255
		return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
	})
	return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

const contrast = (a: string, b: string) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05)

describe('the colours of the loupe and Edit', () => {
	// spec: LOUPE-001.34
	it('are a dark neutral grey with light text, whatever the Nextcloud theme', () => {
		const background = colour('--color-main-background')
		const text = colour('--color-main-text')

		expect(luminance(background)).toBeLessThan(0.02)
		expect(Number.parseInt(background.slice(1, 3), 16)).toBe(Number.parseInt(background.slice(3, 5), 16))
		expect(Number.parseInt(background.slice(3, 5), 16)).toBe(Number.parseInt(background.slice(5, 7), 16))
		expect(contrast(background, text)).toBeGreaterThanOrEqual(MIN_CONTRAST)
		expect(contrast(background, colour('--color-text-maxcontrast'))).toBeGreaterThanOrEqual(MIN_CONTRAST)
		expect(contrast(background, colour('--color-success-text'))).toBeGreaterThanOrEqual(MIN_CONTRAST)
		expect(contrast(background, colour('--color-error-text'))).toBeGreaterThanOrEqual(MIN_CONTRAST)
		expect(LOUPE).toMatch(/\tbackground-color:\s*var\(--color-main-background\)/)
		expect(EDIT).toMatch(/\tbackground:\s*var\(--color-main-background\)/)
	})
})
