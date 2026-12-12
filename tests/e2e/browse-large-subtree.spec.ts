// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { appSettled, E2E_SETTINGS, putSettings, resetViewState } from './cull.ts'
import { apiHeaders, createFolder, exists, JPEG, upload } from './files.ts'
import { longestTask, watchLongTasks } from './long-tasks.ts'

const ROOT = '/Library'
const TRIP = `${ROOT}/Trip`
/** 60 folders of 800 photos: 48,000, over the 20,000 picture limit, so the subtree lists by section. */
const FOLDERS = 60
const PHOTOS_PER_FOLDER = 800
const FAILING = `${TRIP}/Day 03`
/** The longest main-thread block the open of the subtree may cause. */
const MAX_LONG_TASK_MS = 500
const DEVICES = [{ name: 'desktop', width: 1280, height: 800 }, { name: 'phone', width: 393, height: 700 }]

const dayPath = (index: number) => `${TRIP}/Day ${String(index + 1).padStart(2, '0')}`

/** A folder summary of the stubbed subtree, every photo undecided as the stubbed listings answer them. */
function folder(index: number) {
	return { fileId: 200_000 + index, root: ROOT, path: dayPath(index), photos: PHOTOS_PER_FOLDER, bytes: 8_000_000_000, rawBytes: 0, picked: 0, rejected: 0, undecided: PHOTOS_PER_FOLDER, unflagged: PHOTOS_PER_FOLDER, bursts: 0, oldest: 1_700_000_000, newest: 1_700_003_600, lastActivity: null, previews: [], shotDays: [], permissions: 31, done: null }
}

/**
 * Stubs the summaries of `/Library/Trip` and each folder's listing: the real folder's one photo repeated as 800 distinct ones.
 * Answers the listings it was asked for in `listed`; `FAILING` answers 500 while `failing.on`.
 */
async function stubSubtree(page: Page) {
	// The real folder lies inside the library root, where the listing allows it.
	if (!await exists(page, ROOT.slice(1))) {
		await createFolder(page, ROOT.slice(1))
	}
	const real = `${ROOT.slice(1)}/Subtree ${randomUUID().slice(0, 8)}`
	await createFolder(page, real)
	await upload(page, `${real}/IMG_0001.jpg`, JPEG)
	const listed: string[] = []
	const failing = { on: true }
	const summaries = JSON.stringify({ folders: Array.from({ length: FOLDERS }, (_, index) => folder(index)), nextCursor: null, withoutPhotos: 0, scanning: null })
	await page.route('**/apps/honeycomb/api/v1/library/folders?**', (route) => route.fulfill({ body: summaries, contentType: 'application/json' }))
	await page.route('**/apps/honeycomb/api/v1/entries?**', async (route) => {
		const url = new URL(route.request().url())
		const path = url.searchParams.get('path')!
		listed.push(path)
		if (path === FAILING && failing.on) {
			await route.fulfill({ status: 500, json: { message: 'stubbed failure' } })
			return
		}
		url.searchParams.set('path', `/${real}`)
		const body = await (await route.fetch({ url: url.toString() })).json() as { entries: { fileId: number, path: string }[] }
		const [first] = body.entries
		const base = 10_000_000 + Number(path.slice(-2)) * 1_000
		const entries = Array.from({ length: PHOTOS_PER_FOLDER }, (_, index) => ({ ...first!, fileId: base + index, path: `${path}/IMG_${String(index).padStart(4, '0')}.jpg` }))
		await route.fulfill({ json: { ...body, entries, truncated: false, total: PHOTOS_PER_FOLDER } })
	})
	await putSettings(page, { libraryRoots: [ROOT] })
	return { listed, failing }
}

/** Stores `Day 01` as the Browse position, so *Browse* opens it whatever an earlier test left (BROWSE-004). */
async function storeDayOne(page: Page) {
	const stored = await page.request.put('/index.php/apps/honeycomb/api/v1/view-state', {
		data: { viewState: { browse_position: { path: dayPath(0), subfolders: false, fileId: null } } },
		headers: await apiHeaders(page),
	})
	expect(stored.status(), await stored.text()).toBe(200)
}

/** Scrolls the grid to the top of the `index`th section, every section being as high as the others. */
async function scrollToSection(grid: Locator, index: number) {
	await grid.evaluate((element, [at, count]) => {
		element.scrollTop = Math.round(element.scrollHeight / count * at)
	}, [index, FOLDERS] as const)
}

/** The header of the section `name`. */
const header = (page: Page, name: string) => page.locator('.photo-grid__header').filter({ hasText: new RegExp(`^\\s*${name}\\b`) })

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

for (const device of DEVICES) {
	test.describe(device.name, () => {
		test.use({ viewport: { width: device.width, height: device.height } })

		// spec: BROWSE-005.1, BROWSE-005.2, BROWSE-005.4, BROWSE-005.5, BROWSE-005.8, BROWSE-005.9, BROWSE-005.10, GRID-001.35
		test('opens a subtree of 48,000 photos at once and lists each folder as the grid comes near it', async ({ page }, testInfo) => {
			await page.goto('/index.php/apps/honeycomb/')
			await resetViewState(page)
			const { listed, failing } = await stubSubtree(page)
			await storeDayOne(page)
			await page.reload()
			await appSettled(page)
			const toggle = page.locator('.app-navigation-toggle')
			if (await toggle.getAttribute('aria-expanded') !== 'true') {
				await toggle.click()
			}
			await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Browse', exact: true }).click()
			const grid = page.getByRole('grid', { name: 'Photos' })
			await expect(grid.getByRole('gridcell').first()).toBeVisible()

			// The tree stands beside the grid on a desktop and opens as a drawer on a phone.
			const drawerButton = page.getByRole('button', { name: 'Folders, current: Day 01' })
			const tree = device.width < 1000 ? page.getByRole('dialog', { name: 'Folders' }) : page.getByRole('complementary', { name: 'Folder tree' })
			if (device.width < 1000) {
				await drawerButton.click()
			}
			const subfolders = tree.getByRole('switch', { name: 'Include subfolders' })
			if (!await subfolders.isChecked()) {
				await tree.getByText('Include subfolders', { exact: true }).click()
			}
			await expect(subfolders).toBeChecked()
			listed.length = 0
			await watchLongTasks(page)
			await tree.getByRole('treeitem', { name: /^Trip/ }).click()

			await expect(page.getByText('48,000 photos in this subtree: each folder lists when you scroll to it.')).toBeVisible()
			await expect(page.locator('[aria-label="Unflagged 48,000"]')).toHaveCount(1)
			await expect(header(page, 'Day 01')).not.toContainText('listing this folder…')
			const longest = await longestTask(page)
			testInfo.annotations.push({ type: 'longest task (ms)', description: String(Math.round(longest)) })
			expect(longest).toBeLessThan(MAX_LONG_TASK_MS)
			// Every section has its height before it lists: one tile row of 800 photos is at least 50 px.
			expect(await grid.evaluate((element) => element.scrollHeight)).toBeGreaterThan(FOLDERS * 50 * PHOTOS_PER_FOLDER / 16)
			expect(listed.every((path) => path === dayPath(0) || path === dayPath(1))).toBe(true)
			await page.screenshot({ path: testInfo.outputPath(`large-subtree-top-${device.name}.png`) })

			await scrollToSection(grid, 29)
			await expect(header(page, 'Day 30')).toBeVisible()
			await expect(header(page, 'Day 30')).not.toContainText('listing this folder…')
			expect(listed).toContain(dayPath(29))
			expect(listed).not.toContain(dayPath(15))
			await expect(page.locator('[aria-label="Unflagged 48,000"]')).toHaveCount(1)
			await page.screenshot({ path: testInfo.outputPath(`large-subtree-section-${device.name}.png`) })

			await scrollToSection(grid, 2)
			const failed = page.locator('.photo-grid__failed')
			await expect(failed).toContainText('Could not list this folder. Its photos are not shown.')
			await page.screenshot({ path: testInfo.outputPath(`large-subtree-failed-${device.name}.png`) })
			failing.on = false
			await failed.getByRole('button', { name: 'Try again' }).click()
			await expect(failed).toHaveCount(0)
			await expect(header(page, 'Day 03')).not.toContainText('listing this folder…')

			await grid.getByRole('gridcell').first().focus()
			await page.keyboard.press('End')
			// The last photo of the last section takes the focus once its folder is listed.
			await expect(page.locator('.photo-grid__sticky')).toHaveText(/Day 60/)
			await expect(grid.getByRole('gridcell', { name: /^IMG_0799,/ })).toBeFocused()
			await expect(grid.getByRole('gridcell').last()).toBeInViewport()
			expect(listed).toContain(dayPath(59))
		})
	})
}
