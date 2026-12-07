// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { E2E_SETTINGS, putSettings, resetViewState } from './cull.ts'

const ROOT = '/Library'
/** 500,000 photos at 50 a folder: a library well past the 50,000 photos the fix is measured on. */
const LARGE_LIBRARY = 10_000
const PHOTOS_PER_FOLDER = 50
const ROW_WINDOW = 40
/** Before the fix one filter switch on this library blocked the main thread for 5.8 s (#220). */
const MAX_LONG_TASK_MS = 500

/** A rateable folder of the stubbed library; every third one complete, every seventh one done with new photos. */
function folder(index: number) {
	const undecided = index % 3 === 0 ? 0 : 20
	return { fileId: 100_000 + index, root: ROOT, path: `${ROOT}/Day ${String(index).padStart(5, '0')}`, photos: PHOTOS_PER_FOLDER, bytes: 50_000_000, rawBytes: 0, picked: PHOTOS_PER_FOLDER - undecided, rejected: 0, undecided, bursts: index % 4, oldest: 1_600_000_000 + index * 86_400, newest: 1_600_000_000 + index * 86_400 + 3600, lastActivity: null, previews: [], shotDays: [], permissions: 31, done: index % 7 === 0 ? { by: 'e2e', at: 1_700_000_000, photos: PHOTOS_PER_FOLDER - 5 } : null }
}

/** Opens *Folders* on a stubbed library of `count` folders in one root. */
async function openLibrary(page: Page, count: number) {
	const body = JSON.stringify({ folders: Array.from({ length: count }, (_, index) => folder(index)), nextCursor: null, withoutPhotos: 0, scanning: null })
	await page.route('**/apps/honeycomb/api/v1/library/folders?**', (route) => route.fulfill({ body, contentType: 'application/json' }))
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	// The settings write needs the page's request token; the reload reads the roots.
	await putSettings(page, { libraryRoots: [ROOT] })
	await page.reload()
	const list = page.locator('.folders-screen')
	await expect(list.getByRole('article', { name: 'Day 00000' })).toBeVisible()
	return list
}

/** Records the duration of every long task from now on in `window.longTasks`. */
async function watchLongTasks(page: Page) {
	await page.evaluate(() => {
		const durations: number[] = []
		const observer = new PerformanceObserver((list) => durations.push(...list.getEntries().map((entry) => entry.duration)))
		observer.observe({ type: 'longtask' })
		Object.assign(window, { longTasks: { durations, observer } })
	})
}

/** The longest task since `watchLongTasks`, read after the next two frames, undelivered entries taken too. */
async function longestTask(page: Page): Promise<number> {
	return page.evaluate(() => new Promise<number>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => {
		const { durations, observer } = (window as unknown as { longTasks: { durations: number[], observer: PerformanceObserver } }).longTasks
		resolve(Math.max(0, ...durations, ...observer.takeRecords().map((entry) => entry.duration)))
	}))))
}

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

// spec: FOLDERS-007.30
test('switches a library of 10,000 folders to Suggested and back to All without a long block, 40 rows at a time', async ({ page }) => {
	const list = await openLibrary(page, LARGE_LIBRARY)
	const filters = page.getByRole('group', { name: 'Filter' })
	await expect(list.locator('.folder-row')).toHaveCount(ROW_WINDOW)
	await watchLongTasks(page)

	await filters.getByRole('button', { name: /^Suggested/ }).click()
	// Day 00000 is done, so Suggested leaves it out.
	await expect(list.getByRole('article', { name: 'Day 00000' })).toHaveCount(0)
	await expect(list.locator('.folder-row').first()).toBeVisible()
	// A second click right after the first is handled: the list is All again.
	await filters.getByRole('button', { name: /^All/ }).click()
	await expect(filters.getByRole('button', { name: /^All/ })).toHaveAttribute('aria-pressed', 'true')
	await expect(list.getByRole('article', { name: 'Day 00001' })).toBeVisible()

	expect(await longestTask(page)).toBeLessThan(MAX_LONG_TASK_MS)
	await expect(list.locator('.folder-row')).toHaveCount(ROW_WINDOW)
	await expect(filters.getByRole('button', { name: /^All/ })).toContainText('10,000')
})

// spec: FOLDERS-007.30
test('reaches the last folder of All by scrolling', async ({ page }) => {
	const count = 3 * ROW_WINDOW
	const list = await openLibrary(page, count)
	const rows = list.locator('.folder-row')
	await expect(rows).toHaveCount(ROW_WINDOW)

	await rows.last().scrollIntoViewIfNeeded()
	await expect(rows).toHaveCount(2 * ROW_WINDOW)
	await rows.last().scrollIntoViewIfNeeded()
	await expect(rows).toHaveCount(count)
	await rows.last().scrollIntoViewIfNeeded()
	await expect(list.getByRole('article', { name: `Day ${String(count - 1).padStart(5, '0')}` })).toBeInViewport()
})
