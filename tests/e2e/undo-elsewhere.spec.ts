// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { ADMIN } from './admin.ts'
import { cullFolder, resetViewState } from './cull.ts'
import { apiHeaders, createFolder, JPEG, upload } from './files.ts'

const SHOTS_DIR = process.env.HONEYCOMB_UNDO_ELSEWHERE_SHOTS
const RATING = /(xmp:Rating(?:="|>))3/

for (const { width, height } of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 1194, height: 834 }]) {
	test.describe(`${width}x${height}`, () => {
		test.use({ viewport: { width, height } })

		// spec: XMP-003.61
		test('undo leaves a rating another program changed since, and says so', async ({ page }) => {
			await page.goto('/index.php/apps/honeycomb/')
			await resetViewState(page)
			const folder = `Undo elsewhere ${randomUUID().slice(0, 8)}`
			const sidecar = `/remote.php/dav/files/${ADMIN.username}/${folder}/IMG_0001.jpg.xmp`
			const stated = async () => (await page.request.get(sidecar, { headers: await apiHeaders(page) })).text()
			await createFolder(page, folder)
			await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
			await cullFolder(page, folder)

			const saved = page.waitForResponse((response) => response.request().method() === 'PUT' && response.url().endsWith('/api/v1/sidecars'))
			await page.keyboard.press('3')
			await saved
			expect(await stated()).toMatch(RATING)
			await expect(page.locator('.grid-toolbar [role="status"]')).toHaveAttribute('data-settled', 'true')
			const elsewhere = (await stated()).replace(RATING, (_, name: string) => `${name}5`)
			await upload(page, `${folder}/IMG_0001.jpg.xmp`, Buffer.from(elsewhere))
			await page.keyboard.press('Control+z')

			await expect(page.getByText('Could not write 1 sidecar. Another program changed the photo since; undo keeps its value')).toBeVisible()
			expect(await stated()).toBe(elsewhere)
			expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
			if (SHOTS_DIR !== undefined) {
				await page.screenshot({ path: `${SHOTS_DIR}/undo-elsewhere-${width}.png` })
			}
		})
	})
}
