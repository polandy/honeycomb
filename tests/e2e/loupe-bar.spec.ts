// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { BAR_SETTINGS, cullFolder, E2E_SETTINGS, putSettings, resetViewState, viewStateSaved, writesSettled } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'
import { NAMES, openFive, shows } from './loupe-open.ts'

const PHONE = { width: 412, height: 915 }
const DESKTOP = { width: 1440, height: 900 }
const TABLET_LANDSCAPE = { width: 1024, height: 768 }
const PHONE_LANDSCAPE = { width: 915, height: 412 }

test.beforeEach(async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	await putSettings(page, BAR_SETTINGS)
})

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

/** The boxes of Undo, Reject, Next and Pick, which no action may move or resize. */
async function boxes(loupe: Locator) {
	const bar = loupe.locator('.loupe-bar')
	return Promise.all([
		bar.getByRole('button', { name: 'Undo' }).boundingBox(),
		bar.getByRole('button', { name: 'Reject' }).boundingBox(),
		bar.getByRole('button', { name: 'Next' }).boundingBox(),
		loupe.locator('button.pick-toggle').boundingBox(),
	])
}

for (const [size, viewport, touch] of [['phone', PHONE, true], ['desktop', DESKTOP, false]] as const) {
	test.describe(`the loupe bar on a ${size}`, () => {
		test.use({ viewport, hasTouch: touch })

		// spec: LOUPE-002.21, LOUPE-002.24, LOUPE-002.25, LOUPE-002.26, LOUPE-002.27
		test(`keeps Undo, Reject, Next and Pick in place through a reject-heavy run by ${touch ? 'tap' : 'mouse'}`, async ({ page }) => {
			const loupe = await openFive(page)
			const press = (locator: Locator) => (touch ? locator.tap() : locator.click())
			const bar = loupe.locator('.loupe-bar')
			const status = loupe.locator('.loupe-status-line')
			const before = await boxes(loupe)
			for (const box of before) {
				expect(box!.height).toBeGreaterThanOrEqual(44)
			}
			expect(before[1]!.width).toBe(before[2]!.width)
			await expect(bar.getByRole('button', { name: 'Undo' })).toBeDisabled()
			await expect(loupe.locator('.toast, .undo-toast')).toHaveCount(0)

			await press(bar.getByRole('button', { name: 'Reject' }))
			await shows(loupe, 'IMG_0002')
			await expect(status).toHaveText('Rejected IMG_0001')
			expect(await boxes(loupe)).toEqual(before)

			await press(bar.getByRole('button', { name: 'Next' }))
			await shows(loupe, 'IMG_0003')
			expect(await boxes(loupe)).toEqual(before)

			await press(bar.getByRole('button', { name: 'Reject' }))
			await shows(loupe, 'IMG_0004')
			expect(await boxes(loupe)).toEqual(before)

			await press(bar.getByRole('button', { name: 'Undo' }))
			await shows(loupe, 'IMG_0003')
			await expect(status).toHaveText('Undid: Rejected IMG_0003')
			expect(await boxes(loupe)).toEqual(before)

			await press(loupe.locator('button.pick-toggle'))
			await shows(loupe, 'IMG_0004')
			await expect(status).toHaveText('Picked IMG_0003')
			expect(await boxes(loupe)).toEqual(before)
			await writesSettled(page)
		})
	})
}

test.describe('the loupe bar by keyboard', () => {
	test.use({ viewport: DESKTOP })

	// spec: LOUPE-002.21, LOUPE-002.27, LOUPE-002.28
	test('keeps the controls in place through X, Right Arrow and P, and shows the keys X and Space', async ({ page }) => {
		const loupe = await openFive(page)
		const bar = loupe.locator('.loupe-bar')
		// The key caps are drawn by CSS, outside the buttons' text and names.
		for (const [name, key] of [['Reject', 'X'], ['Next', 'Space']] as const) {
			const cap = bar.getByRole('button', { name }).locator('kbd')
			await expect(cap).toBeVisible()
			await expect(cap).toHaveAttribute('data-key', key)
		}
		const before = await boxes(loupe)

		for (const [key, next] of [['x', 'IMG_0002'], ['x', 'IMG_0003'], ['ArrowRight', 'IMG_0004'], ['x', 'IMG_0005']] as const) {
			await page.keyboard.press(key)
			await shows(loupe, next)
			expect(await boxes(loupe)).toEqual(before)
		}
		await page.keyboard.press('p')
		await expect(loupe.locator('button.pick-toggle')).toHaveAttribute('aria-pressed', 'true')
		await expect(loupe.locator('.loupe-status-line')).toHaveText('Picked IMG_0005')
		expect(await boxes(loupe)).toEqual(before)
		await writesSettled(page)
	})
})

test.describe('Ctrl+Z in the loupe', () => {
	test.use({ viewport: DESKTOP })

	// spec: LOUPE-002.25
	test('undoes a reject and shows its photo again, as the Undo button does', async ({ page }) => {
		const loupe = await openFive(page)
		await page.keyboard.press('x')
		await shows(loupe, 'IMG_0002')
		await page.keyboard.press('Control+z')
		await shows(loupe, 'IMG_0001')
		await expect(loupe.locator('.loupe-status-line')).toHaveText('Undid: Rejected IMG_0001')
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
		await writesSettled(page)
	})
})

test.describe('the loupe bar by mouse right after the loupe opens', () => {
	test.use({ viewport: DESKTOP })

	// spec: LOUPE-002.35
	test('counts the first click on Reject before the photo painted and rejects it once it paints', async ({ page }) => {
		await resetViewState(page)
		const folder = `Bar ${randomUUID().slice(0, 8)}`
		await createFolder(page, folder)
		for (const name of NAMES) {
			await upload(page, `${folder}/${name}.jpg`, JPEG)
		}
		await cullFolder(page, folder)
		let release = () => undefined as void
		const held = new Promise<void>((resolve) => {
			release = resolve
		})
		await page.route('**/api/v1/image?*', async (route) => {
			await held
			await route.continue()
		})
		await page.getByRole('gridcell', { name: 'IMG_0001, JPG only' }).click()
		const loupe = page.getByRole('dialog', { name: 'Loupe' })
		const saved = viewStateSaved(page)
		await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
		await saved
		await expect(loupe.locator('[data-painted]')).toHaveCount(0)

		const flagged = page.waitForRequest((request) => request.method() === 'PUT' && request.url().endsWith('/api/v1/flags'))
		await loupe.locator('.loupe-bar').getByRole('button', { name: 'Reject' }).click()
		release()

		expect((await flagged).postDataJSON()).toMatchObject({ flags: [{ flag: 'rejected' }] })
		await expect(loupe.locator('.loupe-status-line')).toHaveText('Rejected IMG_0001')
		await writesSettled(page)
	})
})

for (const [size, viewport] of [['tablet', TABLET_LANDSCAPE], ['phone', PHONE_LANDSCAPE]] as const) {
	test.describe(`the loupe controls at the edges on a ${size} in landscape`, () => {
		test.use({ viewport, hasTouch: true })

		/** The boxes of the four edge controls, which no action may move or resize. */
		const edgeBoxes = (loupe: Locator) => Promise.all(['Undo', 'Reject', 'Next', 'Pick'].map((name) => loupe.locator('.loupe-edges').getByRole('button', { name, exact: true }).boundingBox()))

		// spec: LOUPE-002.22, LOUPE-002.27
		test('keeps Undo, Reject, Next and Pick in place and clear of the title row and the filmstrip, across a series', async ({ page }) => {
			const loupe = await openFive(page, ['10:00:00', '10:05:00', '10:05:01', '10:10:00', '10:15:00'])
			await expect(loupe.locator('.loupe-bar')).toHaveCount(0)
			const edges = loupe.locator('.loupe-edges')
			const before = await edgeBoxes(loupe)
			const title = await loupe.locator('.photo-loupe__top').boundingBox()
			const strip = await loupe.locator('.photo-loupe__filmstrip').boundingBox()
			const half = viewport.height / 2
			for (const box of before) {
				expect(box!.height).toBeGreaterThanOrEqual(44)
				expect(box!.y).toBeGreaterThanOrEqual(title!.y + title!.height)
				if (strip !== null) {
					expect(box!.y + box!.height).toBeLessThanOrEqual(strip.y)
				}
			}
			expect(before[0]!.x).toBeLessThan(before[1]!.x)
			expect(before[1]!.y).toBeLessThan(before[2]!.y)
			expect(before[3]!.y).toBeLessThan(before[0]!.y)
			expect(before[1]!.y + before[1]!.height).toBeGreaterThan(half)

			await edges.getByRole('button', { name: 'Reject', exact: true }).tap()
			await shows(loupe, 'IMG_0002')
			await expect(loupe.locator('.loupe-status-line')).toHaveText('Rejected IMG_0001')
			expect(await edgeBoxes(loupe)).toEqual(before)

			await edges.getByRole('button', { name: 'Next', exact: true }).tap()
			await shows(loupe, 'IMG_0003')
			expect(await edgeBoxes(loupe)).toEqual(before)

			await edges.getByRole('button', { name: 'Undo', exact: true }).tap()
			await shows(loupe, 'IMG_0001')
			await expect(loupe.locator('.loupe-status-line')).toHaveText('Undid: Rejected IMG_0001')
			expect(await edgeBoxes(loupe)).toEqual(before)
			await writesSettled(page)
		})

		// spec: LOUPE-002.32, SETTINGS-001.41
		test('mirrors the edges with Mirror the loupe controls', async ({ page }) => {
			await putSettings(page, { ...BAR_SETTINGS, mirrorControls: true })
			const loupe = await openFive(page)
			const [undo, reject] = await edgeBoxes(loupe)
			expect(reject!.x).toBeLessThan(undo!.x)
			await writesSettled(page)
		})
	})
}

test.describe('the loupe turned on a tablet', () => {
	test.use({ viewport: TABLET_LANDSCAPE, hasTouch: true })

	// spec: LOUPE-002.22
	test('switches between the edges and the bar, on the same photo', async ({ page }) => {
		const loupe = await openFive(page)
		await expect(loupe.locator('.loupe-edges')).toBeVisible()
		await page.setViewportSize({ width: TABLET_LANDSCAPE.height, height: TABLET_LANDSCAPE.width })
		await expect(loupe.locator('.loupe-bar')).toBeVisible()
		await expect(loupe.locator('.loupe-edges')).toHaveCount(0)
		await expect(loupe.getByRole('heading', { name: 'IMG_0001' })).toBeAttached()
		await page.setViewportSize(TABLET_LANDSCAPE)
		await expect(loupe.locator('.loupe-edges')).toBeVisible()
	})
})

/** Each entry's row height and the left edges of its icon and label, from the open menu. */
function menuEntries(page: Page) {
	return page.locator('[role=menu] [role^=menuitem]').evaluateAll((items) => items.map((item) => {
		const row = item.closest('li') ?? item
		const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT, (node) => (node.textContent!.trim() === '' ? NodeFilter.FILTER_SKIP : NodeFilter.FILTER_ACCEPT))
		const range = document.createRange()
		range.selectNodeContents(walker.nextNode()!)
		const icon = row.querySelector('.action-button > :first-child, .action-checkbox__icon')
		return { name: row.textContent!.trim(), height: row.getBoundingClientRect().height, icon: icon?.getBoundingClientRect().left, iconWidth: icon?.getBoundingClientRect().width, label: range.getBoundingClientRect().left }
	}))
}

test.describe('the loupe’s More menu on a phone', () => {
	test.use({ viewport: PHONE, hasTouch: true })

	test('lines up icon and label of every entry, in both views', async ({ page }, testInfo) => {
		// Two photos a second apart are a series, which adds *Compare with* to the menu.
		const loupe = await openFive(page, ['10:00:00', '10:00:01'])
		for (const [view, other] of [['cull', 'Browse'], ['browse', 'Cull']] as const) {
			await loupe.getByRole('button', { name: 'More', exact: true }).tap()
			await expect(page.getByRole('menuitem', { name: `Switch to ${other} view` })).toBeVisible()
			for (const scheme of ['light', 'dark'] as const) {
				await page.emulateMedia({ colorScheme: scheme })
				await page.screenshot({ path: testInfo.outputPath(`menu-${view}-${scheme}.png`) })
			}
			const entries = await menuEntries(page)
			const viewSwitch = entries.find(({ name }) => name === `Switch to ${other} view`)!
			for (const entry of entries) {
				expect(entry, entry.name).toMatchObject({ icon: viewSwitch.icon, label: viewSwitch.label })
			}
			expect(new Set(entries.map(({ height }) => height)).size, JSON.stringify(entries)).toBe(1)
			await page.keyboard.press('Escape')
			await expect(page.getByRole('menu')).toHaveCount(0)
			if (view === 'cull') {
				await page.keyboard.press('v')
				await expect(loupe.locator('.mode-label')).toHaveText('Browse')
			}
		}
		await writesSettled(page)
	})
})
