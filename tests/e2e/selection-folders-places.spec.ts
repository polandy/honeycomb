// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page, TestInfo } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resetViewState } from './cull.ts'
import { createFolder, upload } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'

const FIXTURES = 'tests/fixtures/selection-folders'
const fixture = (name: string) => readFileSync(`${FIXTURES}/${name}`)
const SARDINIA = 'Library/2019/2019-07 Sardinien'
const ROME = 'Library/2019/2019-10 Rom'
const HIGHLANDS = 'Library/2018/2018-09 Through the Scottish Highlands and the Western Isles by train'
const WIDTHS = [{ name: 'phone', width: 390, height: 844 }, { name: 'tablet', width: 820, height: 1180 }, { name: 'desktop', width: 1440, height: 900 }] as const

/** Three trips, each with its originals beside a folder named Selektion. */
const FILES: readonly (readonly [string, Buffer])[] = [
	[`${SARDINIA}/Day 1/IMG_3107.jpg`, fixture('lightroom-original.jpg')],
	[`${SARDINIA}/Selektion/016-IMG_3107.jpg`, fixture('resaved.jpg')],
	[`${ROME}/Originals/IMG_3200.jpg`, fixture('digikam.jpg')],
	[`${ROME}/Selektion/IMG_3200.jpg`, fixture('digikam.jpg')],
	[`${HIGHLANDS}/Selektion/IMG_9.jpg`, fixture('camera.jpg')],
]

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `selplaces-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folders = new Set<string>()
	for (const [path] of FILES) {
		const names = path.split('/').slice(0, -1)
		names.forEach((_, index) => folders.add(names.slice(0, index + 1).join('/')))
	}
	for (const folder of folders) {
		await createFolder(page, folder, user.username)
	}
	for (const [path, content] of FILES) {
		await upload(page, path, content, user.username)
	}
})

test.afterEach(async () => {
	await drainRequests()
	occ(['user:delete', user.username])
})

/** A light and a dark screenshot of the page for the pull request. */
async function screenshots(page: Page, testInfo: TestInfo, name: string): Promise<void> {
	for (const scheme of ['light', 'dark'] as const) {
		await page.emulateMedia({ colorScheme: scheme })
		await page.screenshot({ path: testInfo.outputPath(`selection-folders-${name}-${scheme}.png`), fullPage: true, animations: 'disabled' })
	}
	await page.emulateMedia({ colorScheme: 'light' })
}

/** Each place's parent and name as the row shows them, and its tooltip. */
async function places(page: Page, rows: string) {
	return page.locator(`${rows} .folder-place`).evaluateAll((found) => found.map((place) => [place.querySelector('.folder-place__parent')?.textContent ?? '', place.querySelector('.folder-place__name')?.textContent ?? '', place.getAttribute('data-tip')]))
}

/** Whether every row ends inside the window: nothing scrolls or is clipped sideways. */
async function rowsFit(page: Page, rows: string): Promise<boolean> {
	return page.locator(rows).evaluateAll((found) => found.every((row) => row.getBoundingClientRect().right <= window.innerWidth) && document.scrollingElement!.scrollWidth <= window.innerWidth)
}

/** Whether the long parent path is cut by an ellipsis while the name shows whole. */
async function longParentCut(page: Page, rows: string): Promise<boolean> {
	return page.locator(`${rows} .folder-place`).filter({ hasText: 'Western Isles' }).evaluate((place) => {
		const parts = ['.folder-place__head', '.folder-place__tail'].map((selector) => place.querySelector<HTMLElement>(selector)!)
		const name = place.querySelector<HTMLElement>('.folder-place__name')!
		return parts.some((part) => part.scrollWidth > part.clientWidth) && name.scrollWidth <= name.clientWidth
	})
}

/** Whether no part of any place is clipped without an ellipsis, and every name ends inside its row. */
async function cutsShowEllipsis(page: Page, rows: string): Promise<boolean> {
	return page.locator(rows).evaluateAll((found) => found.every((row) => {
		const place = row.querySelector<HTMLElement>('.folder-place')!
		const parent = place.querySelector<HTMLElement>('.folder-place__parent')!
		const name = place.querySelector<HTMLElement>('.folder-place__name')!
		const right = row.getBoundingClientRect().right
		const clippedUnmarked = [...parent.children].some((part) => part.getBoundingClientRect().right > parent.getBoundingClientRect().right + 0.5)
		return !clippedUnmarked && name.getBoundingClientRect().right <= right && place.getBoundingClientRect().right <= right
	}))
}

// spec: SELFOLDERS-001.10, SELFOLDERS-001.11, SELFOLDERS-002.21
test('tells same-named selection folders apart by their parent in the scope screen and the folder list', async ({ page }, testInfo) => {
	await page.goto('/index.php/apps/honeycomb/selection-folders')
	await page.locator('.selection-folders-page[data-settled]').waitFor()
	const rows = page.locator('.scope-screen__row')
	await expect(rows).toHaveCount(3)

	expect(await places(page, '.scope-screen__row')).toEqual([
		[`${HIGHLANDS}`, 'Selektion', `${HIGHLANDS}/Selektion`],
		[`${SARDINIA}`, 'Selektion', `${SARDINIA}/Selektion`],
		[`${ROME}`, 'Selektion', `${ROME}/Selektion`],
	])
	await rows.nth(1).locator('.folder-place').hover()
	await expect(page.getByRole('tooltip')).toHaveText(`${SARDINIA}/Selektion`)

	for (const { name, width, height } of WIDTHS) {
		await page.setViewportSize({ width, height })
		expect(await rowsFit(page, '.scope-screen__row')).toBe(true)
		expect(await cutsShowEllipsis(page, '.scope-screen__row')).toBe(true)
		if (width === 390) {
			expect(await longParentCut(page, '.scope-screen__row')).toBe(true)
		}
		await screenshots(page, testInfo, `places-scope-${name}`)
	}

	await page.getByRole('textbox', { name: 'Filter by path' }).fill('rom')
	await expect(rows).toHaveCount(1)
	await expect(rows).toContainText('2019-10 Rom')
	await page.getByRole('textbox', { name: 'Filter by path' }).fill('')
	await expect(rows).toHaveCount(3)

	await page.getByRole('button', { name: 'Select all' }).click()
	await page.getByRole('button', { name: 'Scan 3 folders' }).click()
	await expect(page.getByRole('button', { name: 'Scan again' })).toBeVisible()
	expect(await places(page, '.folder-list__row')).toEqual([
		[`${HIGHLANDS}`, 'Selektion', `${HIGHLANDS}/Selektion`],
		[`${SARDINIA}`, 'Selektion', `${SARDINIA}/Selektion`],
		[`${ROME}`, 'Selektion', `${ROME}/Selektion`],
	])
	for (const { name, width, height } of WIDTHS) {
		await page.setViewportSize({ width, height })
		expect(await rowsFit(page, '.folder-list__row')).toBe(true)
		expect(await cutsShowEllipsis(page, '.folder-list__row')).toBe(true)
		await screenshots(page, testInfo, `places-list-${name}`)
	}
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.locator('.folder-list__open').filter({ hasText: '2019-10 Rom' }).click()
	await expect(page.locator('.folder-detail .folder-place')).toHaveAttribute('data-tip', `${ROME}/Selektion`)
})
