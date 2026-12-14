// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

/** A finger down on the middle of the element for `ms` of the page's clock, then lifted: one press; `down` runs while the finger is down. */
export async function press(page: Page, element: Locator, ms: number, down: () => Promise<void> = async () => undefined) {
	const box = (await element.boundingBox())!
	const cdp = await page.context().newCDPSession(page)
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] })
	await down()
	await page.clock.runFor(ms)
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}
