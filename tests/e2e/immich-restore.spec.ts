// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { resetViewState } from './cull.ts'
import { aliceFile, copyThree, FOLDER, NAMES, openCopy, original, PHONE } from './immich-copy-steps.ts'
import { ALICE } from './immich-grid.ts'
import { resetStub, stubState } from './immich-stub.ts'
import { addUser, deleteUser, logIn, withoutSampleFiles } from './server.ts'

const DEVICES = [['desktop', undefined], ['iPad mini portrait', { width: 744, height: 1133 }], ['phone', PHONE]] as const

withoutSampleFiles()

for (const [device, viewport] of DEVICES) {
	test.describe(`Restore in Immich on the ${device}`, () => {
		test.use({ storageState: { cookies: [], origins: [] }, ...(viewport === undefined ? {} : { viewport }) })

		// A new Alice per test starts with no files and nothing copied.
		test.beforeEach(async ({ page }) => {
			await resetStub()
			await addUser(ALICE)
			await logIn(page, ALICE)
			await page.goto('/index.php/apps/honeycomb/')
			await resetViewState(page)
		})

		test.afterEach(async ({ page }) => {
			await deleteUser(ALICE.username, page)
			await resetStub()
		})

		// spec: IMMICH-009.22
		test('takes the removed photos back out of the trash and offers the removal again', async ({ page }) => {
			const panel = await copyThree(page, await openCopy(page, viewport !== undefined))
			const remove = async () => {
				await panel.getByRole('button', { name: 'Remove 3 from Immich…' }).click()
				await page.getByRole('dialog', { name: 'Remove 3 photos from Immich?' }).getByRole('button', { name: 'Remove 3 from Immich' }).click()
				await expect(panel).toContainText('Moved 3 photos to Nextcloud · removed from Immich')
				expect((await stubState()).trashed?.length).toBe(3)
			}
			await remove()
			const restore = panel.getByRole('button', { name: 'Restore in Immich' })
			await expect(panel).toContainText('Removed 3 photos from Immich. They are in Immich’s trash for 30 days.')
			await restore.scrollIntoViewIfNeeded()
			await expect(restore).toBeInViewport({ ratio: 1 })
			expect(await page.evaluate(() => document.scrollingElement!.scrollWidth - document.scrollingElement!.clientWidth)).toBeLessThanOrEqual(0)
			await page.screenshot({ path: test.info().outputPath('restore.png'), animations: 'disabled' })
			await restore.click()

			await expect(panel).toContainText('Copied 3 photos to Nextcloud · restored in Immich')
			await expect(panel).toContainText('The photos are back in Immich')
			expect((await stubState()).trashed ?? []).toEqual([])
			expect(await aliceFile(page, `${FOLDER}/${NAMES[0]}`)).toEqual(original(0))
			await remove()
		})
	})
}
