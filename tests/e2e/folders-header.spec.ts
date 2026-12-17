// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { E2E_SETTINGS, putSettings } from './cull.ts'

const ROOT = '/Library'
const DONE = { by: 'e2e', at: 1_800_000_000, photos: 3 }
// The list's top padding at most, in pixels.
const STUCK_SLACK = 24
const VIEWPORTS = [{ name: 'a desktop', width: 1440, height: 600, phone: false }, { name: 'a phone', width: 390, height: 700, phone: true }]

/** A rateable row of the stubbed list. */
function folder(fileId: number, name: string, fields: object = {}) {
	return { fileId, root: ROOT, path: `${ROOT}/${name}`, photos: 3, bytes: 3_000_000, rawBytes: 0, picked: 1, rejected: 0, undecided: 2, unflagged: 2, bursts: 0, oldest: 1_600_000_000, newest: 1_600_000_100, lastActivity: null, previews: [], shotDays: [], permissions: 31, done: null, ...fields }
}

const OPEN = Array.from({ length: 8 }, (_, index) => folder(9100 + index, `Open ${index + 1}`))
const FOLDERS = [
	...OPEN,
	folder(9001, 'Done 1', { undecided: 0, unflagged: 0, picked: 3, done: DONE }),
	folder(9002, 'Done 2', { undecided: 0, unflagged: 0, picked: 3, done: DONE }),
	folder(9003, 'Year'),
	folder(9004, 'Year/Summer'),
	folder(9005, 'Year/Summer/Brittany/Coast'),
	folder(9006, 'Year/Summer/Brittany/Town'),
]

/** Opens the app on the stubbed list below `ROOT`, on *All*. */
async function openList(page: Page): Promise<Locator> {
	await page.route('**/apps/honeycomb/api/v1/library/folders?**', (route) => route.fulfill({ json: { folders: FOLDERS, nextCursor: null, withoutPhotos: 0, scanning: null } }))
	await page.goto('/index.php/apps/honeycomb/')
	// The settings write needs the page's request token; the reload reads the roots.
	await putSettings(page, { libraryRoots: [ROOT] })
	await page.reload()
	const list = page.locator('.folders-screen')
	await expect(list.getByRole('article', { name: 'Open 1' })).toBeVisible()
	return list
}

/** Waits for the saved *Hide done*. */
function hideDoneSaved(page: Page, on: boolean) {
	return page.waitForResponse((response) => response.url().endsWith('/api/v1/settings') && response.request().method() === 'PUT' && response.request().postDataJSON().settings.foldersHideDone === on && response.ok())
}

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

for (const viewport of VIEWPORTS) {
	test.describe(viewport.name, () => {
		test.use({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: viewport.phone })

		// spec: FOLDERS-002.14, FOLDERS-002.16, FOLDERS-002.17, FOLDERS-009.25, FOLDERS-009.26
		test(`hides the done folders, keeps the header in view and goes up on ${viewport.name}`, async ({ page }, testInfo) => {
			const list = await openList(page)
			const header = list.locator('.folder-level-header')
			const hideDone = list.getByRole('button', { name: 'Hide done' })
			const line = list.locator('.folders-screen__hidden')
			await expect(hideDone).toHaveAttribute('aria-pressed', 'false')
			await expect(list.getByRole('article', { name: 'Done 1' })).toBeVisible()

			const saved = hideDoneSaved(page, true)
			await hideDone.click()
			await saved
			await expect(list.getByRole('article', { name: 'Done 1' })).toHaveCount(0)
			await expect(line).toContainText('2 done folders hidden')

			await page.reload()
			await expect(list.getByRole('article', { name: 'Open 1' })).toBeVisible()
			await expect(hideDone).toHaveAttribute('aria-pressed', 'true')
			await expect(list.getByRole('article', { name: 'Done 2' })).toHaveCount(0)

			await list.evaluate((element) => element.scrollTo(0, element.scrollHeight))
			expect(await list.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
			const level = header.locator('.folder-breadcrumb')
			if (viewport.phone) {
				await expect(header).toHaveClass(/folder-level-header--hidden/)
				await expect(level).not.toBeInViewport()
				await list.evaluate((element) => element.scrollTo(0, element.scrollTop - 1))
				await expect(header).not.toHaveClass(/folder-level-header--hidden/)
			}
			await expect(level).toBeInViewport()
			expect((await header.boundingBox())!.y - (await list.boundingBox())!.y).toBeLessThan(STUCK_SLACK)
			await page.screenshot({ path: testInfo.outputPath(`folders-header-scrolled-${viewport.phone ? 'phone' : 'desktop'}.png`) })

			const shown = hideDoneSaved(page, false)
			await line.getByRole('button', { name: 'Show' }).click()
			await shown
			await expect(list.getByRole('article', { name: 'Done 1' })).toBeVisible()
			await expect(hideDone).toHaveAttribute('aria-pressed', 'false')

			await list.evaluate((element) => element.scrollTo(0, 0))
			const up = header.getByRole('button', { name: 'Up' })
			await expect(up).toBeDisabled()
			await list.getByRole('button', { name: 'Open Year' }).click()
			await list.getByRole('button', { name: 'Open Summer' }).click()
			await list.getByRole('button', { name: 'Open Brittany' }).click()
			const crumbs = header.getByRole('navigation', { name: 'Level' }).locator('.folder-breadcrumb__crumb')
			const expected = viewport.phone ? ['Library', '', 'Summer', 'Brittany'] : ['Library', 'Year', 'Summer', 'Brittany']
			await expect(crumbs).toHaveText(expected)
			await expect(header.locator('.page-title-row__title')).toHaveText('Brittany')
			const upBox = (await up.boundingBox())!
			const crumbsBox = (await header.getByRole('navigation', { name: 'Level' }).boundingBox())!
			expect(crumbsBox.y).toBeLessThan(upBox.y + upBox.height)
			const lines = await header.locator('.page-title-row__title').evaluate((heading) => {
				const range = document.createRange()
				range.selectNodeContents(heading)
				return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size
			})
			expect(lines).toBe(1)
			await page.screenshot({ path: testInfo.outputPath(`folders-header-deep-${viewport.phone ? 'phone' : 'desktop'}.png`) })

			// A header slid out of view is inert, so the user scrolls up before every tap on Up.
			const tapUp = async () => {
				await list.evaluate((element) => element.scrollTo(0, 0))
				await up.click()
			}
			await tapUp()
			await expect(header.locator('.page-title-row__title')).toHaveText('Summer')
			await tapUp()
			await tapUp()
			await expect(crumbs).toHaveText(['Library'])
			await expect(up).toBeDisabled()
		})
	})
}
