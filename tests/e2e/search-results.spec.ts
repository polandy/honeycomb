// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { openBrowse, PHONES, ROOT, SEARCH_ENDPOINT, TABLETS, useSearchLibrary, WIDE } from './search.ts'

/** The DOM may hold this many elements below the results for 1,100 photo results (SEARCH-003.4). */
const RESULT_ELEMENTS_MAX = 600
const MANY_RESULTS = 1100

useSearchLibrary()

/** Opens the search field, behind the magnifier on a phone, and searches `query`. */
async function search(page: Page, phone: boolean, query: string): Promise<Locator> {
	if (phone) {
		await page.locator('.grid-toolbar').getByRole('button', { name: 'Search', exact: true }).click()
	}
	const field = page.getByRole('searchbox', { name: 'Search folders and photos' })
	await field.fill(query)
	await field.press('Enter')
	return field
}

/** A found JPEG, as the search endpoint answers it. */
const found = (fileId: number, name: string) => ({ fileId, name, kind: 'rendered', mime: 'image/jpeg', size: 1, mtime: 1000, etag: `etag-${fileId}`, flag: null, keepRaw: null, flagUpdated: null, sidecarEtag: null })

/** Expects the loupe's source to end in `folder`: in the title row, or in the sheet the "…" or the name opens where the row has no room (LOUPE-001.41). */
async function expectSourceEnd(loupe: Locator, folder: string): Promise<void> {
	// A row without room for the whole path opens it from the "…" or the name.
	const opener = loupe.locator('.loupe-context__more, .loupe-title-row__name button')
	await expect(loupe.locator('nav.loupe-context[data-fitted], .loupe-title-row__name button').first()).toBeAttached()
	if (await opener.count() === 0) {
		await expect(loupe.locator('.loupe-context__segment--last')).toHaveText(folder)
		return
	}
	await opener.click()
	await expect(opener).toHaveAttribute('aria-expanded', 'true')
	await expect(loupe.locator('.loupe-context__level').last()).toHaveText(folder)
	await opener.click()
	await expect(opener).toHaveAttribute('aria-expanded', 'false')
	await expect(loupe.locator('.loupe-context__sheet')).toHaveCount(0)
}

/** The grid of the photo results. */
const results = (page: Page) => page.getByRole('grid', { name: 'Photos' })

for (const device of [...WIDE, ...TABLETS, ...PHONES]) {
	test.describe(device.name, () => {
		const touch = !WIDE.includes(device)
		const phone = PHONES.includes(device)
		test.use({ viewport: { width: device.width, height: device.height }, hasTouch: touch, isMobile: touch })

		// spec: SEARCH-003.1, SEARCH-003.6, LOUPE-001.41, SEARCH-003.7, SEARCH-003.8, SEARCH-003.13, SEARCH-003.16, LOUPE-001.38
		test('opens a photo result in the loupe over the results, back to its tile and in its folder', async ({ page }, testInfo) => {
			const shot = (name: string) => page.screenshot({ path: testInfo.outputPath(`search-results-${name}-${device.name}.png`) })
			await openBrowse(page)
			await search(page, phone, 'img')

			await expect(page.locator('.search-strip')).toHaveAttribute('data-state', 'done')
			await expect(page.getByRole('heading', { name: 'Photos (4)' })).toBeVisible()
			await expect(results(page).getByRole('gridcell')).toHaveCount(4)
			await expect(results(page).getByRole('rowheader')).toHaveText([`/${ROOT}/Iceland/Day 1`, `/${ROOT}/Iceland/Day 2`, `/${ROOT}/Jura`])
			await expect(page.locator('.search-tail')).toHaveText('End of the results')
			await shot('grid')

			await results(page).getByRole('gridcell').nth(1).click()
			const loupe = page.getByRole('dialog', { name: 'Loupe' })
			await expect(loupe.locator('.loupe-title-row__count')).toHaveText('2 / 4 results')
			const guide = loupe.getByRole('dialog', { name: 'How to cull' })
			await guide.getByRole('button', { name: 'Got it' }).click()
			await expect(guide).toBeHidden()
			await expectSourceEnd(loupe, 'Day 1')
			await shot('loupe')
			await page.keyboard.press('ArrowRight')
			await expect(loupe.locator('.loupe-title-row__count')).toHaveText('3 / 4 results')
			await expectSourceEnd(loupe, 'Day 2')
			await page.keyboard.press('ArrowRight')
			await page.keyboard.press('ArrowRight')
			await expect(loupe.locator('.loupe-end-card')).toContainText('End of the results. 4 photos for “img”.')
			await shot('loupe-end')
			await page.keyboard.press('ArrowLeft')
			await expect(loupe.locator('.loupe-title-row__count')).toHaveText('3 / 4 results')
			await page.keyboard.press('Escape')

			await expect(loupe).toHaveCount(0)
			await expect(results(page).getByRole('gridcell').nth(2)).toBeFocused()
			await expect(results(page).getByRole('gridcell').nth(2)).toBeInViewport()

			await page.keyboard.press('Enter')
			await loupe.getByRole('button', { name: 'Show in folder' }).click()
			await expect(loupe).toHaveCount(0)
			const chip = page.getByRole('button', { name: '← Results “img”' })
			await expect(chip).toBeVisible()
			await expect(page.locator('.search-strip')).toHaveCount(0)
			await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(1)
			await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell').first()).toBeFocused()
			await shot('folder')
			expect(await page.evaluate(() => document.documentElement.scrollWidth), 'page width').toBeLessThanOrEqual(device.width)
		})

		// spec: SEARCH-005.1, SEARCH-005.2, SEARCH-005.5, SEARCH-005.6, SEARCH-005.7
		test('decides results in place, undoes them, keeps the file actions for the folder', async ({ page }, testInfo) => {
			const shot = (name: string) => page.screenshot({ path: testInfo.outputPath(`search-decide-${name}-${device.name}.png`) })
			const third = results(page).getByRole('gridcell').nth(2)
			const menuButton = (name: string) => page.locator('.grid-more-menu').getByRole('button', { name })
			await openBrowse(page)
			await search(page, phone, 'img')
			await expect(results(page).getByRole('gridcell')).toHaveCount(4)
			await third.click()
			const loupe = page.getByRole('dialog', { name: 'Loupe' })
			await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
			await page.keyboard.press('Escape')
			await expect(third).toBeFocused()

			await page.keyboard.press('x')
			await expect(third).toHaveClass(/photo-tile--rejected/)
			await expect(third).toBeFocused()
			await expect(results(page).getByRole('gridcell')).toHaveCount(4)
			await shot('rejected')
			await page.keyboard.press('Control+z')
			await expect(third).not.toHaveClass(/photo-tile--rejected/)

			const more = page.locator('.grid-toolbar').getByRole('button', { name: 'More', exact: true })
			// A phone hides More while the search field is open (SEARCH-001.2).
			if (!phone) {
				await more.click()
				for (const name of ['Review rejects', 'Remove RAWs…', 'Move picks…', 'Move all…']) {
					await expect(menuButton(name)).toBeDisabled()
				}
				await expect(page.locator('.grid-more-menu__why')).toHaveText('Open the folder to delete or move. Search results only take decisions.')
				await shot('menu')
				expect(await page.evaluate(() => document.documentElement.scrollWidth), 'page width').toBeLessThanOrEqual(device.width)
				await more.click()
				await expect(page.locator('.grid-more-menu')).toBeHidden()
			}

			await third.focus()
			await page.keyboard.press('Enter')
			await expect(loupe.locator('.loupe-title-row__count')).toHaveText('3 / 4 results')
			await page.keyboard.press('Shift+X')
			await expect(loupe.locator('.loupe-title-row__count')).toHaveText('4 / 4 results')
			await shot('loupe')
			await loupe.getByRole('button', { name: 'Show in folder' }).click()
			await expect(page.getByRole('button', { name: '← Results “img”' })).toBeVisible()
			await expect(loupe).toBeHidden()
			await expect(results(page).getByRole('gridcell')).toHaveCount(1)
			await more.click()
			await expect(menuButton('Move all…')).toBeEnabled()
			await expect(page.locator('.grid-more-menu__why')).toHaveCount(0)
		})

		// spec: SEARCH-003.9
		test('opens a folder result while the run goes on and comes back by the chip', async ({ page }, testInfo) => {
			await page.route(`**${SEARCH_ENDPOINT}?**`, () => undefined)
			await openBrowse(page)
			await search(page, phone, 'jura')
			await expect(page.locator('.search-strip')).toHaveAttribute('data-state', 'running')
			await expect(page.locator('.search-tail')).toHaveText('Still searching. You can scroll, open and decide meanwhile.')

			await page.getByRole('button', { name: 'Open Jura in /Library' }).click()

			const chip = page.getByRole('button', { name: '← Results “jura” …' })
			await expect(chip).toBeVisible()
			await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(1)
			await page.screenshot({ path: testInfo.outputPath(`search-results-chip-${device.name}.png`) })
			await chip.click()
			await expect(page.locator('.search-strip')).toHaveAttribute('data-state', 'running')
			await expect(page.getByRole('heading', { name: 'Folders (1)' })).toBeVisible()
			// Stop aborts the held request, so no request is left open.
			await page.locator('.search-strip').getByRole('button', { name: 'Stop' }).click()
			await expect(page.locator('.search-tail')).toHaveText('The search is not complete')
		})
	})
}

test.describe('a large result', () => {
	test.use({ viewport: { width: WIDE[0]!.width, height: WIDE[0]!.height } })

	// spec: SEARCH-003.4
	test('keeps the DOM small', async ({ page }) => {
		const matches = Array.from({ length: MANY_RESULTS }, (_, i) => ({ root: `/${ROOT}`, folder: `/${ROOT}/Jura`, name: `IMG_${i}`, permissions: 31, files: [found(i + 1, `IMG_${i}.jpg`)] }))
		await page.route(`**${SEARCH_ENDPOINT}?**`, (route) => route.fulfill({ json: { matches, scanned: MANY_RESULTS, folder: `/${ROOT}/Jura`, nextCursor: null, unreadable: [] } }))
		await openBrowse(page)
		await search(page, false, 'img')

		await expect(page.getByRole('heading', { name: 'Photos (1,100)' })).toBeVisible()
		expect(await results(page).evaluate((element) => element.querySelectorAll('*').length)).toBeLessThan(RESULT_ELEMENTS_MAX)
	})
})
