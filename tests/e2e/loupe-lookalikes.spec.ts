// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { expectAccessible, SCHEMES } from './a11y.ts'
import { BAR_SETTINGS, E2E_SETTINGS, openLoupe, putSettings } from './cull.ts'
import { openFive } from './loupe-open.ts'

const LOOKUP = '**/apps/honeycomb/api/v1/photos/*/lookalikes*'
const FOUND = { lead: 1, copies: { copies: [{}, {}, {}, {}] }, similar: Array.from({ length: 6 }, (_, at) => ({ fileId: at + 10 })) }
/** Where a run keeps screenshots for the PR, when asked. */
const SHOTS_DIR = process.env.HONEYCOMB_LOOKALIKE_SHOTS
const DEVICES = [
	{ name: 'desktop', width: 1440, height: 900 },
	{ name: 'ipad', width: 1194, height: 834 },
	{ name: 'ipad-portrait', width: 834, height: 1194 },
	{ name: 'icon-limit', width: 900, height: 900 },
	{ name: 'slot-limit', width: 901, height: 900 },
	{ name: 'phone-390', width: 390, height: 844 },
	{ name: 'phone-360', width: 360, height: 800 },
]
/** Up to this width the chip is an icon; above it the words show (LOUPE-001.44). */
const ICON_MAX = 900
/** The phone header's breakpoint: the chip then sits in line 2, 28 px high. */
const PHONE_MAX = 520
/** The chip's reserved width above the icon breakpoint, in CSS pixels. */
const SLOT_PX = 148
/** The chip's height in the phone's status line. */
const LINE_CHIP_PX = 28

/** The chip's box and its neighbours' left edges, which a shifted layout would move. */
async function layoutOf(loupe: Locator) {
	const boxes = await loupe.locator('.loupe-title-row').evaluate((row) => {
		const rect = (element: Element) => {
			const { x, y, width, height } = element.getBoundingClientRect()
			return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) }
		}
		return {
			row: rect(row),
			chip: rect(row.querySelector('.loupe-title-row__lookalikes')!),
			after: [...row.children].filter((child) => child.compareDocumentPosition(row.querySelector('.loupe-title-row__lookalikes')!) & Node.DOCUMENT_POSITION_PRECEDING).map(rect),
			overflow: row.scrollWidth - row.clientWidth,
		}
	})
	return boxes
}

/** Neither the page nor the title row scrolls sideways. */
async function expectNoSidewaysScroll(page: Page, loupe: Locator, width: number) {
	expect(await page.evaluate(() => document.documentElement.scrollWidth), 'page').toBeLessThanOrEqual(width)
	expect(await loupe.locator('.loupe-title-row').evaluate((row) => row.scrollWidth - row.clientWidth), 'title row').toBeLessThanOrEqual(0)
}

test.beforeEach(async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	await putSettings(page, BAR_SETTINGS)
})

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

for (const device of DEVICES) {
	test.describe(device.name, () => {
		test.use({ viewport: { width: device.width, height: device.height } })

		// spec: LOUPE-001.44
		test('keeps the room of the chip from Checking… to the result, in one row, with no sideways scroll', async ({ page }) => {
			let release = () => {}
			const held = new Promise<void>((resolve) => {
				release = resolve
			})
			await page.route(LOOKUP, async (route) => {
				await held
				await route.fulfill({ json: FOUND })
			})
			const loupe = await openFive(page)
			const chip = loupe.locator('.loupe-title-row__lookalikes')

			await expect(chip).toHaveAccessibleName('Copies and similar: checking')
			await expect(chip).toHaveAttribute('aria-busy', 'true')
			const checking = await layoutOf(loupe)
			release()
			await expect(chip).not.toHaveAttribute('aria-busy', 'true')
			await expect(chip).toHaveAccessibleName('Copies and similar: 3 copies, 6 similar photos')
			const found = await layoutOf(loupe)

			expect(found.chip).toEqual(checking.chip)
			expect(found.row).toEqual(checking.row)
			expect(found.after).toEqual(checking.after)
			if (device.width > ICON_MAX) {
				expect(found.chip.width).toBe(SLOT_PX)
				await expect(chip).toHaveText('3 copies · 6 similar')
			} else {
				expect(found.chip.width).toBeLessThan(SLOT_PX)
				expect(found.chip.width).toBe(found.chip.height)
				await expect(chip.locator('.loupe-title-row__lookalikes-word')).toBeHidden()
			}
			if (device.width <= PHONE_MAX) {
				expect(found.chip.height).toBe(LINE_CHIP_PX)
				await expect(loupe.locator('.loupe-title-row__status .loupe-title-row__lookalikes')).toHaveCount(1)
			}
			expect(found.row.height, 'one row, or the phone\'s two lines').toBeLessThanOrEqual(device.width <= PHONE_MAX ? 72 : 48)
			await expectNoSidewaysScroll(page, loupe, device.width)
			if (SHOTS_DIR !== undefined) {
				await loupe.screenshot({ path: `${SHOTS_DIR}/loupe-lookalikes-${device.name}.png` })
			}
		})

		// spec: LOUPE-001.44
		test('says Check failed and a tap tries again', async ({ page }) => {
			let calls = 0
			await page.route(LOOKUP, async (route) => {
				calls += 1
				await (calls === 1 ? route.fulfill({ status: 500, json: { message: 'down' } }) : route.fulfill({ json: FOUND }))
			})
			const loupe = await openFive(page)
			const chip = loupe.locator('.loupe-title-row__lookalikes')

			await expect(chip).toHaveAccessibleName('Copies and similar: check failed, try again')
			if (device.width > ICON_MAX) {
				await expect(chip).toHaveText('Check failed')
			}
			await chip.click()

			await expect(chip).toHaveAccessibleName('Copies and similar: 3 copies, 6 similar photos')
			expect(calls).toBe(2)
			await expectNoSidewaysScroll(page, loupe, device.width)
		})
	})
}

test.describe('on the desktop', () => {
	test.use({ viewport: { width: 1440, height: 900 } })

	// spec: LOUPE-001.44
	test('shows the quiet none-found icon for a photo that has no copy or similar photo', async ({ page }) => {
		await page.route(LOOKUP, (route) => route.fulfill({ json: { lead: 1, copies: null, similar: [] } }))
		const loupe = await openFive(page)

		await expect(loupe.getByRole('button', { name: 'No copies or similar photos' })).toBeVisible()
	})

	// spec: LOUPE-005.29
	test('keeps Checking… while the server turns the look-up away, then shows the result', async ({ page }) => {
		let calls = 0
		let release = () => {}
		const held = new Promise<void>((resolve) => {
			release = resolve
		})
		let askAgain = () => {}
		const askedAgain = new Promise<void>((resolve) => {
			askAgain = resolve
		})
		await page.route(LOOKUP, async (route) => {
			calls += 1
			if (calls === 1) {
				await route.fulfill({ status: 409, json: { error: 'busy' } })
				return
			}
			askAgain()
			await held
			await route.fulfill({ json: FOUND })
		})
		const loupe = await openFive(page)
		const chip = loupe.locator('.loupe-title-row__lookalikes')
		await askedAgain

		await expect(chip).toHaveAccessibleName('Copies and similar: checking')
		release()

		await expect(chip).toHaveAccessibleName('Copies and similar: 3 copies, 6 similar photos')
		expect(calls).toBe(2)
	})

	for (const scheme of SCHEMES) {
		// spec: LOUPE-001.44
		test(`finds no accessibility fault on the chip with a result, in the ${scheme} theme`, async ({ page }) => {
			await page.emulateMedia({ colorScheme: scheme })
			await page.route(LOOKUP, (route) => route.fulfill({ json: FOUND }))
			await putSettings(page, E2E_SETTINGS)
			const loupe = await openLoupe(page)
			await expect(loupe.locator('.loupe-title-row__lookalikes')).toHaveText('3 copies · 6 similar')

			await expectAccessible(page, `loupe with the copies and similar chip, ${scheme}`)
		})
	}
})
