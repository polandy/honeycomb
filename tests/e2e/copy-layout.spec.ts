// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { chooseCopyTarget, clearCopyJobs, copyStarted, openCopy } from './copy.ts'
import { cullFolder } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'
import { pressBarAction } from './selection-bar.ts'

const VIEWPORTS = { 'laptop-1180x820': { width: 1180, height: 820 }, 'tablet-820x1180': { width: 820, height: 1180 }, 'phone-390x844': { width: 390, height: 844 }, 'desktop-1440x900': { width: 1440, height: 900 } }
const PHONE_MAX = 520
const BIG = 20
const SETUP_TIMEOUT_MS = 120_000
const TOUCH_TARGET = 44

// A job left queued would hold Copy… for the next test; an ended one shows its strip in later specs.
test.afterEach(async ({ page }) => {
	await clearCopyJobs(page)
})

for (const [device, viewport] of Object.entries(VIEWPORTS)) {
	for (const scheme of ['light', 'dark'] as const) {
		test.describe(`${device} ${scheme}`, () => {
			test.use({ viewport, colorScheme: scheme })

			// spec: MOVE-006.26, MOVE-006.29, MOVE-006.32, MOVE-006.36
			test('lays out the dialog, the strip and its panel', async ({ page }, testInfo) => {
				test.setTimeout(SETUP_TIMEOUT_MS)
				await page.goto('/index.php/apps/honeycomb/')
				const id = randomUUID().slice(0, 8)
				const [source, target] = [`CopyLayout ${id}`, `CopyLayout to ${id}`]
				await createFolder(page, source)
				await createFolder(page, target)
				for (let index = 1; index <= BIG; index++) {
					await upload(page, `${source}/IMG_${String(index).padStart(4, '0')}.jpg`, JPEG)
				}
				await cullFolder(page, source)
				const dialog = await openCopy(page, 'all', `Copy ${BIG} photos`)
				await pressBarAction(page, 'Copy…')
				await expect(dialog.getByRole('radio', { name: 'All files' })).toBeVisible()
				const phone = viewport.width <= PHONE_MAX
				const box = (await dialog.boundingBox())!
				expect(box.width).toBeLessThanOrEqual(viewport.width)
				expect(box.y + box.height).toBeLessThanOrEqual(viewport.height)
				if (phone) {
					expect(box.height).toBeGreaterThan(viewport.height * 0.85)
					for (const name of ['Next: what to copy', 'Cancel']) {
						expect((await dialog.getByRole('button', { name }).boundingBox())!.height, name).toBeGreaterThanOrEqual(TOUCH_TARGET)
					}
				}
				await page.screenshot({ path: testInfo.outputPath(`copy-destination-${device}-${scheme}.png`), animations: 'disabled' })

				await chooseCopyTarget(dialog, target, 'Library')
				await expect(dialog.getByRole('button', { name: `Copy ${BIG} files` })).toBeEnabled()
				await page.screenshot({ path: testInfo.outputPath(`copy-what-${device}-${scheme}.png`), animations: 'disabled' })

				const started = copyStarted(page)
				await dialog.getByRole('button', { name: `Copy ${BIG} files` }).click()
				await started
				const strip = page.locator('.job-strip')
				await expect(strip).toBeVisible()
				const bar = (await strip.boundingBox())!
				expect(bar.y + bar.height).toBeLessThanOrEqual(viewport.height)
				const selectionBar = (await page.locator('.selection-bar').boundingBox())!
				expect(bar.y + bar.height).toBeLessThanOrEqual(selectionBar.y)
				if (phone) {
					expect(bar.width).toBeGreaterThan(viewport.width - 24)
				}
				await page.screenshot({ path: testInfo.outputPath(`copy-strip-${device}-${scheme}.png`), animations: 'disabled' })
				await strip.click()
				await expect(page.getByRole('dialog', { name: `Copying to ${target}` }).getByRole('button', { name: 'Stop' })).toBeVisible()
				await page.screenshot({ path: testInfo.outputPath(`copy-panel-${device}-${scheme}.png`), animations: 'disabled' })
			})
		})
	}
}
