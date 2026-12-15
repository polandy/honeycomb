// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { E2E_SETTINGS, putSettings } from './cull.ts'

const ROOT = '/Photos'
const LONG_UPPER = 'Summer holiday in Brittany with the whole family 2025'
const LONG_LEVEL = 'Day 3 – coastal hike between Carnac and Quiberon'
const VIEWPORTS = [
	{ width: 320, height: 640, phone: true },
	{ width: 390, height: 844, phone: true },
	{ width: 1280, height: 800, phone: false },
]
// The smallest tap target (WCAG 2.5.8 enhanced, the design concept).
const MIN_TAP_PX = 44
// Sub-pixel rounding between boxes.
const TOLERANCE_PX = 1

type Box = { x: number, y: number, width: number, height: number }

let nextId = 9300

/** A rateable row at `name` below the root; siblings keep each level from collapsing into a chain. */
function folder(name: string) {
	return { fileId: ++nextId, root: ROOT, path: `${ROOT}/${name}`, photos: 12, bytes: 3_000_000_000, rawBytes: 0, picked: 4, rejected: 2, undecided: 6, unflagged: 6, bursts: 0, oldest: 1_600_000_000, newest: 1_600_000_100, lastActivity: null, previews: [], shotDays: [], permissions: 31, done: null }
}

/** Opens the long nested level the way a user does: the root, then each level's row. */
async function openLongLevel(page: Page): Promise<Locator> {
	await page.route('**/apps/honeycomb/api/v1/library/folders?**', (route) => route.fulfill({ json: { folders: [folder(`2025/${LONG_UPPER}/${LONG_LEVEL}/Morning`), folder(`2025/${LONG_UPPER}/${LONG_LEVEL}/Evening`), folder(`2025/${LONG_UPPER}/Other`), folder('2025/Elsewhere')], nextCursor: null, withoutPhotos: 0, scanning: null } }))
	await page.goto('/index.php/apps/honeycomb/')
	await putSettings(page, { libraryRoots: [ROOT] })
	await page.reload()
	const screen = page.locator('.folders-screen')
	for (const name of ['2025', LONG_UPPER, LONG_LEVEL]) {
		await screen.getByRole('button', { name: `Open ${name}` }).click()
	}
	await expect(screen.locator('.page-title-row__title')).toHaveText(LONG_LEVEL)
	return screen
}

/** The area two boxes share, null when none. */
function intersection(a: Box, b: Box): Box | null {
	const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
	const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
	return width > TOLERANCE_PX && height > TOLERANCE_PX ? a : null
}

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

for (const viewport of VIEWPORTS) {
	test.describe(`at ${viewport.width} px`, () => {
		test.use({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: viewport.phone })

		// spec: FOLDERS-009.30
		test('keeps breadcrumb, title, meta and Cull apart and unclipped', async ({ page }, testInfo) => {
			const screen = await openLongLevel(page)
			const header = screen.locator('.folder-level-header')
			await header.screenshot({ path: testInfo.outputPath(`folder-header-${viewport.width}.png`) })
			await testInfo.attach(`folder-header-${viewport.width}`, { path: testInfo.outputPath(`folder-header-${viewport.width}.png`), contentType: 'image/png' })

			const parts = {
				up: header.getByRole('button', { name: 'Up' }),
				crumbs: header.locator('.folder-breadcrumb'),
				title: header.locator('.page-title-row__title'),
				meta: header.locator('.page-title-row__meta'),
				cull: header.getByRole('button', { name: 'Cull this folder' }),
			}
			const boxes = new Map<string, Box>()
			for (const [name, part] of Object.entries(parts)) {
				boxes.set(name, (await part.boundingBox())!)
			}
			const names = [...boxes.keys()]
			for (const [index, first] of names.entries()) {
				for (const second of names.slice(index + 1)) {
					expect(intersection(boxes.get(first)!, boxes.get(second)!), `${first} overlaps ${second}`).toBeNull()
				}
			}

			// Nothing is cut off: the header and the page fit their width, the meta shows whole.
			for (const clipped of [header, parts.title, parts.meta, header.locator('.folder-level-header__nav')]) {
				const { scroll, client } = await clipped.evaluate((element) => ({ scroll: element.scrollWidth, client: element.clientWidth }))
				expect(scroll).toBeLessThanOrEqual(client)
			}
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
			expect((await parts.meta.boundingBox())!.x + (await parts.meta.boundingBox())!.width).toBeLessThanOrEqual(viewport.width)

			// The breadcrumb stays on one line, Up and the crumbs share a middle line.
			const middles = await parts.crumbs.locator('li').evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().top + item.getBoundingClientRect().height / 2)))
			expect(Math.max(...middles) - Math.min(...middles)).toBeLessThanOrEqual(TOLERANCE_PX)
			const up = boxes.get('up')!
			const crumbs = boxes.get('crumbs')!
			expect(Math.abs(up.y + up.height / 2 - (crumbs.y + crumbs.height / 2))).toBeLessThanOrEqual(TOLERANCE_PX * 2)

			if (viewport.phone) {
				const cull = boxes.get('cull')!
				expect(cull.height).toBeGreaterThanOrEqual(MIN_TAP_PX)
				expect(cull.y).toBeGreaterThanOrEqual(boxes.get('meta')!.y + boxes.get('meta')!.height - TOLERANCE_PX)
				expect(up.width).toBeGreaterThanOrEqual(MIN_TAP_PX)
			}
		})
	})
}
