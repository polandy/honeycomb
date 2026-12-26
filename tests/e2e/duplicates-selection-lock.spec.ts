// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { E2E_SETTINGS, putSettings } from './cull.ts'
import { expectTouchTargets } from './touch-targets.ts'

const APP = '/index.php/apps/honeycomb/'
const PAGE = '/index.php/apps/honeycomb/duplicates'
const PAIRS = /\/apps\/honeycomb\/api\/v1\/duplicates\/folders\?/
const SELECTION_API = '**/apps/honeycomb/api/v1/selection-folders/'
const VIEWPORTS = { 'desktop-1440x900': { width: 1440, height: 900 }, 'tablet-1194x834': { width: 1194, height: 834 }, 'phone-390x844': { width: 390, height: 844 } }
const SLIDESHOW = 'Photos/Diashow Rom 2015'

const side = (folderId: number, path: string, kind: string) => ({ folderId, path, kind, overridden: false, pictures: 120, copies: 86, bytes: 640_000_000, coverage: 71 })
const PAIRS_ANSWER = {
	pairs: [{ id: '503-504', groups: 86, copies: 172, bytes: 1_280_000_000, savedBytes: 640_000_000, tiers: { exact: 86, same: 0 }, decide: 0, check: 0, moreFolders: 0, state: 'selection', keep: null, a: side(503, 'Photos/2015/2015-04 Rom', 'trip'), b: side(504, SLIDESHOW, 'slideshow') }],
	total: 1,
}
const SCAN = { state: 'done', scanId: 'scan1', pass: 'done', startedAt: 1_765_700_000, scannedAt: 1_765_700_100, stopped: false, done: true, copies: 0, level: 1, passes: { library: { done: 1, total: 1 }, copies: { done: 0, total: 0 }, match: { done: 0, total: 0 } }, counts: { documentId: 0, contentHash: 0, exif: 0, left: 0 }, finished: [504] }
const LATEST = { scan: SCAN, folders: [{ folderId: 504, path: `/${SLIDESHOW}`, name: 'Diashow Rom 2015', included: true, trip: 'Rom 2015', kind: 'slideshow', scanned: true }], copies: [] }

const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

/** Answers the folder pairs and the last selection-folder scan, then opens Duplicates. */
async function openDuplicates(page: Page, latest: unknown = LATEST): Promise<void> {
	await page.route(PAIRS, (route) => route.fulfill(json(PAIRS_ANSWER)))
	await page.route(`${SELECTION_API}scans/latest`, (route) => route.fulfill(json(latest)))
	await page.route(`${SELECTION_API}tag-runs/latest`, (route) => route.fulfill(json({ run: null })))
	await page.route(`${SELECTION_API}folders/empty`, (route) => route.fulfill(json({ folderIds: [] })))
	await page.goto(APP)
	await putSettings(page, { libraryRoots: ['/Photos'] })
	await page.goto(PAGE)
}

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

for (const [device, viewport] of Object.entries(VIEWPORTS)) {
	test.describe(device, () => {
		test.use({ viewport, hasTouch: true, isMobile: true })

		// spec: DUPLICATES-006.15, SELFOLDERS-001.14
		test('a pair handled in Selection folders opens that folder\'s detail there', async ({ page }, testInfo) => {
			await openDuplicates(page)
			await page.locator('[data-folder-pair]').click()
			const note = page.locator('[data-pair-lock]')
			await expect(note).toContainText('Locked: selection folder.')
			await expect(note).toContainText(`Copies in ${SLIDESHOW} belong to Selection folders.`)
			await expect(page.locator('[data-pair-rule]')).toHaveCount(0)
			await expectTouchTargets(note, device)
			await page.screenshot({ path: testInfo.outputPath(`duplicates-selection-lock-${device}.png`), animations: 'disabled' })

			await note.getByRole('button', { name: 'Open in Selection folders' }).click()

			const detail = page.locator('.folder-detail')
			await expect(detail).toBeVisible()
			await expect(detail.locator('.folder-detail__title')).toHaveText('Rom 2015')
			await expect(page.locator('[data-pair-lock]')).toHaveCount(0)
			await page.locator('.selection-folders-page[data-settled]').waitFor()
			await expect(page.locator('.selection-folders-page').getByRole('heading', { name: 'Selection folders' })).toBeFocused()
			await page.screenshot({ path: testInfo.outputPath(`duplicates-selection-handoff-${device}.png`), animations: 'disabled' })
		})

		// spec: SELFOLDERS-001.14
		test('data-settled is set only once the focus is on the scan button', async ({ page }) => {
			const candidate = { folderId: 504, path: `/${SLIDESHOW}`, name: 'Diashow Rom 2015', photos: 4, kind: 'slideshow' }
			await page.route(`${SELECTION_API}candidates`, (route) => route.fulfill(json({ folders: [candidate] })))
			await openDuplicates(page, { ...LATEST, folders: [{ ...LATEST.folders[0], folderId: 999, path: '/Photos/Other', name: 'Other' }] })
			// the hand-off's last read is held, so an early data-settled has time to show
			let release = () => {}
			const held = new Promise<void>((resolve) => (release = resolve))
			await page.route(`${SELECTION_API}folders/empty`, async (route) => {
				await held
				await route.fulfill(json({ folderIds: [] }))
			})
			await page.locator('[data-folder-pair]').click()
			await page.evaluate(() => {
				new MutationObserver((_records, observer) => {
					if (document.querySelector('.selection-folders-page[data-settled]')) {
						document.body.dataset.focusAtSettled = document.activeElement?.textContent?.trim() ?? ''
						observer.disconnect()
					}
				}).observe(document.body, { subtree: true, childList: true, attributes: true })
			})
			const read = page.waitForRequest(`${SELECTION_API}folders/empty`)
			await page.locator('[data-pair-lock]').getByRole('button', { name: 'Open in Selection folders' }).click()
			await read
			release()

			await expect(page.locator('body')).toHaveAttribute('data-focus-at-settled', /^Scan 1 folder/)
		})
	})
}
