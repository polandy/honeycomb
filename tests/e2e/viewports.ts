// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { settled } from './a11y.ts'

const SIZES = [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 1194, height: 834 }] as const
/** Rounding of a fractional box, in pixels. */
const ROUNDING = 0.5

/** Asserts on two phones and a tablet that the page does not scroll sideways and nothing of the dialog lies past the viewport, and keeps a picture of each as `<name>-<width>.png`; the viewport is back at the end. */
export async function expectDialogFits(page: Page, dialog: Locator, name: string): Promise<void> {
	const before = page.viewportSize()!
	for (const size of SIZES) {
		await test.step(`${size.width} x ${size.height}`, async () => {
			await page.setViewportSize(size)
			await settled(page)
			await expect(dialog).toBeVisible()
			expect(await page.evaluate(() => document.scrollingElement!.scrollWidth - document.scrollingElement!.clientWidth)).toBeLessThanOrEqual(0)
			expect(await dialog.evaluate((root, rounding) => [...root.querySelectorAll('*')]
				.filter((element) => element.closest('.hidden-visually') === null)
				.filter((element) => {
					const { width, left, right } = element.getBoundingClientRect()
					return width > 0 && (left < -rounding || right > window.innerWidth + rounding)
				}).map((element) => element.className.toString()), ROUNDING)).toEqual([])
			await page.screenshot({ path: test.info().outputPath(`${name}-${size.width}.png`), animations: 'disabled' })
		})
	}
	await page.setViewportSize(before)
}
