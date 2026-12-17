// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { E2E_SETTINGS, putSettings } from './cull.ts'

const ROOT = '/Photos'
const LONG_LIST = 40
const SHORT_LIST = 1
// Sub-pixel rounding between boxes.
const TOLERANCE_PX = 1
const SCROLL_DOWN_PX = 600

let nextId = 9700

/** A rateable row below the root. */
function folder(name: string) {
	return { fileId: ++nextId, root: ROOT, path: `${ROOT}/${name}`, photos: 12, bytes: 3_000_000_000, rawBytes: 0, picked: 4, rejected: 2, undecided: 6, unflagged: 6, bursts: 0, oldest: 1_600_000_000, newest: 1_600_000_100, lastActivity: null, previews: [], shotDays: [], permissions: 31, done: null }
}

/** Opens *Folders* with `count` folders under one root. */
async function openList(page: Page, count: number): Promise<Locator> {
	const folders = Array.from({ length: count }, (_, index) => folder(`Trip ${String(index).padStart(2, '0')}`))
	await page.route('**/apps/honeycomb/api/v1/library/folders?**', (route) => route.fulfill({ json: { folders, nextCursor: null, withoutPhotos: 0, scanning: null } }))
	await page.goto('/index.php/apps/honeycomb/')
	await putSettings(page, { libraryRoots: [ROOT] })
	await page.reload()
	const screen = page.locator('.folders-screen')
	await expect(screen.locator('.page-title-row__title')).toBeVisible()
	// The list is settled once its last row shows; before that the placeholders have another height.
	await expect(screen.getByText(`Trip ${String(count - 1).padStart(2, '0')}`).first()).toBeVisible()
	return screen
}

/** Scrolls the list to `top` the way a drag or a wheel does, as one scroll event. */
async function scrollTo(screen: Locator, top: number) {
	await screen.evaluate((element, value) => {
		element.scrollTop = value
	}, top)
}

/** Waits for the class the scroll sets, then for the slide to end, so the box is where it stays. */
async function settle(screen: Locator, hidden: boolean) {
	const header = screen.locator('.folder-level-header')
	if (hidden) {
		await expect(header).toHaveClass(/folder-level-header--hidden/)
	} else {
		await expect(header).not.toHaveClass(/folder-level-header--hidden/)
	}
	await header.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)))
}

/** Whether the header lies wholly above the top of the list's box. */
async function headerOut(screen: Locator): Promise<boolean> {
	const header = (await screen.locator('.folder-level-header').boundingBox())!
	const list = (await screen.boundingBox())!
	return header.y + header.height <= list.y + TOLERANCE_PX
}

/** Whether the header's top edge is at the top of the list's box. */
async function headerIn(screen: Locator): Promise<boolean> {
	const header = (await screen.locator('.folder-level-header').boundingBox())!
	const list = (await screen.boundingBox())!
	return Math.abs(header.y - list.y) <= TOLERANCE_PX
}

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

const VIEWPORTS = [
	{ name: 'a phone', width: 412, height: 915, touch: true, hides: true },
	{ name: 'a desktop', width: 1280, height: 800, touch: false, hides: false },
]

for (const viewport of VIEWPORTS) {
	test.describe(`on ${viewport.name}`, () => {
		test.use({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: viewport.touch, isMobile: viewport.touch })

		// spec: FOLDERS-009.31
		test('follows the scroll of a long list', async ({ page }, testInfo) => {
			const screen = await openList(page, LONG_LIST)
			const before = (await screen.locator('.folders-screen__body').boundingBox())!.y
			await settle(screen, false)
			expect(await headerIn(screen)).toBe(true)

			await scrollTo(screen, SCROLL_DOWN_PX)
			if (viewport.hides) {
				await settle(screen, true)
				expect(await headerOut(screen)).toBe(true)
				await expect(screen.locator('.folder-level-header')).toHaveAttribute('inert', '')
			} else {
				await settle(screen, false)
				expect(await headerIn(screen)).toBe(true)
			}
			await page.screenshot({ path: testInfo.outputPath(`header-after-scroll-down-${viewport.width}.png`) })

			await scrollTo(screen, SCROLL_DOWN_PX - 5)
			await settle(screen, false)
			expect(await headerIn(screen)).toBe(true)
			await expect(screen.locator('.folder-level-header')).not.toHaveAttribute('inert')
			await page.screenshot({ path: testInfo.outputPath(`header-after-scroll-up-${viewport.width}.png`) })

			await scrollTo(screen, SCROLL_DOWN_PX)
			await scrollTo(screen, 0)
			await settle(screen, false)
			expect(await headerIn(screen)).toBe(true)
			// The list under the header did not move by the header's height.
			expect((await screen.locator('.folders-screen__body').boundingBox())!.y).toBeCloseTo(before, 0)
		})

		// spec: FOLDERS-009.31
		test('stays when the list is short', async ({ page }) => {
			const screen = await openList(page, SHORT_LIST)
			await scrollTo(screen, SCROLL_DOWN_PX)
			await settle(screen, false)
			// The list is not longer than the screen plus the header (FOLDERS-009.31), whatever chrome the host adds around it.
			const overflow = await screen.evaluate((element) => element.scrollHeight - element.clientHeight)
			const headerHeight = (await screen.locator('.folder-level-header').boundingBox())!.height
			expect(overflow).toBeLessThanOrEqual(headerHeight)
			expect(await headerIn(screen)).toBe(true)
		})
	})
}

test.describe('with reduced motion', () => {
	test.use({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' })

	// spec: FOLDERS-009.31
	test('hides without a slide', async ({ page }) => {
		const screen = await openList(page, LONG_LIST)
		await scrollTo(screen, SCROLL_DOWN_PX)
		await settle(screen, true)
		expect(await headerOut(screen)).toBe(true)
		const duration = await screen.locator('.folder-level-header').evaluate((element) => getComputedStyle(element).transitionDuration)
		expect(duration).toBe('0s')
	})
})
