// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page, Route } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { openBrowse, PHONES, ROOT, SEARCH_ENDPOINT, TABLETS, useSearchLibrary, WIDE } from './search.ts'

/** How the faked endpoint answers: holds the request, passes it to the server, or answers a state. */
type Answer = 'hold' | 'server' | 'partial' | 'failed' | 'capped'

/** The strip's height on a wide screen and on a phone (SEARCH-002.12). */
const STRIP_HEIGHT_PX = 58
const PHONE_STRIP_HEIGHT_PX = 98
const PHOTO_CAP = 2000
const page_ = (extra: object) => ({ matches: [], scanned: 4, folder: `/${ROOT}/Jura`, nextCursor: null, unreadable: [], ...extra })
const capped = Array.from({ length: PHOTO_CAP }, (_, i) => ({ root: `/${ROOT}`, folder: `/${ROOT}/Jura`, name: `IMG_${i}`, files: [] }))

useSearchLibrary()

/** Answers the search endpoint as `answer()` says at the time of each request. */
async function fakeSearch(page: Page, answer: () => Answer): Promise<void> {
	await page.route(`**${SEARCH_ENDPOINT}?**`, async (route: Route) => {
		switch (answer()) {
			case 'hold':
				return
			case 'server':
				return route.continue()
			case 'partial':
				return route.fulfill({ json: page_({ unreadable: [{ path: `/${ROOT}/Jura`, reason: 'not-readable' }] }) })
			case 'failed':
				return route.abort()
			case 'capped':
				return route.fulfill({ json: page_({ matches: capped }) })
		}
	})
}

/** Opens the search field, behind the magnifier on a phone. */
async function searchField(page: Page, phone: boolean): Promise<Locator> {
	if (phone) {
		await page.locator('.grid-toolbar').getByRole('button', { name: 'Search', exact: true }).click()
	}
	return page.getByRole('searchbox', { name: 'Search folders and photos' })
}

/** The strip's height once it shows `state` with `first` as its first line; each scope label reads on one line, in full, inside the strip. */
async function stripIn(strip: Locator, state: string, first: RegExp): Promise<number> {
	await expect(strip).toHaveAttribute('data-state', state)
	await expect(strip.locator('.search-strip__first')).toHaveText(first)
	for (const segment of await strip.locator('.search-strip__segment').all()) {
		const fit = await segment.evaluate((element) => {
			const range = document.createRange()
			range.selectNodeContents(element)
			return { lines: new Set([...range.getClientRects()].map((box) => Math.round(box.top))).size, clipped: element.scrollWidth > element.clientWidth }
		})
		expect(fit, `${state}: ${await segment.textContent()}`).toEqual({ lines: 1, clipped: false })
	}
	const stripBox = (await strip.boundingBox())!
	for (const button of await strip.locator(':scope > button, :scope > * > button').filter({ visible: true }).all()) {
		const box = (await button.boundingBox())!
		expect(box.y + box.height, `${state}: ${await button.textContent()} inside the strip`).toBeLessThanOrEqual(stripBox.y + stripBox.height)
	}
	return (await strip.boundingBox())?.height ?? 0
}

for (const device of [...WIDE, ...TABLETS, ...PHONES]) {
	test.describe(device.name, () => {
		const touch = !WIDE.includes(device)
		const phone = PHONES.includes(device)
		test.use({ viewport: { width: device.width, height: device.height }, hasTouch: touch, isMobile: touch })

		// spec: SEARCH-002.12, SEARCH-002.15, SEARCH-002.1, SEARCH-002.3, SEARCH-002.5, SEARCH-002.7, SEARCH-002.8, SEARCH-002.9
		test('keeps the strip\'s height through running, stopped, done, partial, failed and capped', async ({ page }, testInfo) => {
			let answer: Answer = 'hold'
			await fakeSearch(page, () => answer)
			await openBrowse(page)
			const field = await searchField(page, phone)
			const strip = page.locator('.search-strip')
			const heights: number[] = []
			const shot = (state: string) => page.screenshot({ path: testInfo.outputPath(`search-strip-${state}-${device.name}.png`) })

			await field.fill('img')
			heights.push(await stripIn(strip, 'running', /^Searching 0 of ~?4 photos… · no matches yet$/))
			await expect(strip.getByRole('progressbar', { name: 'Search progress' })).toHaveAttribute('aria-valuenow', '0')
			await shot('running')
			await strip.getByRole('button', { name: 'Stop' }).click()
			heights.push(await stripIn(strip, 'stopped', /^Stopped · searched 0 of ~?4 photos · 0 found$/))
			await shot('stopped')

			answer = 'server'
			await strip.getByRole('button', { name: 'Search the rest' }).click()
			heights.push(await stripIn(strip, 'done', /^Search finished · 4 photos · \d+\.\d s$/))
			await expect(strip.getByRole('progressbar', { name: 'Search progress' })).toHaveAttribute('aria-valuenow', '100')
			await shot('done')

			answer = 'partial'
			await field.fill('imgs')
			heights.push(await stripIn(strip, 'partial', /^Search finished · nothing · 1 folder could not be read$/))
			await expect(strip.locator('.search-strip__second')).toHaveText(`/${ROOT}/Jura`)
			await strip.getByRole('button', { name: 'Details' }).click()
			await expect(strip.locator('.search-strip__details li')).toHaveCount(1)
			await expect(strip.locator('.search-strip__details li')).toContainText(`/${ROOT}/Jura`)
			await expect(strip.locator('.search-strip__reason')).toHaveText('No permission to read it')
			await shot('partial')
			await strip.getByRole('button', { name: 'Close' }).click()

			answer = 'failed'
			await field.fill('imgx')
			heights.push(await stripIn(strip, 'failed', /^Could not search: the server did not answer$/))
			await expect(strip.getByRole('button', { name: 'Try again' })).toBeVisible()
			await shot('failed')

			answer = 'capped'
			await field.fill('imgy')
			heights.push(await stripIn(strip, 'capped', /^Showing the first 2,000 photos · type more letters to narrow the search$/))
			await shot('capped')

			const expected = phone ? PHONE_STRIP_HEIGHT_PX : STRIP_HEIGHT_PX
			expect(heights, 'strip heights per state').toEqual(heights.map(() => expected))
			expect(await page.evaluate(() => document.documentElement.scrollWidth), 'page width').toBeLessThanOrEqual(device.width)
		})
	})
}

test.describe('reduced motion', () => {
	test.use({ viewport: { width: WIDE[0]!.width, height: WIDE[0]!.height } })

	// spec: SEARCH-002.14
	test('stills the bar of a running search', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' })
		await fakeSearch(page, () => 'hold')
		await openBrowse(page)
		const strip = page.locator('.search-strip')

		await (await searchField(page, false)).fill('img')

		await expect(strip).toHaveAttribute('data-state', 'running')
		expect(await strip.locator('.progress-bar__done').evaluate((element) => getComputedStyle(element).transitionDuration)).toBe('0s')
		// Stop aborts the held request, so no request is left open.
		await strip.getByRole('button', { name: 'Stop' }).click()
		await expect(strip).toHaveAttribute('data-state', 'stopped')
	})
})
