// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Route } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { resetViewState } from './cull.ts'
import { aliceFile, copyThree, FOLDER, NAMES, openCopy, original, partsIn, PHONE } from './immich-copy-steps.ts'
import { ALICE } from './immich-grid.ts'
import { resetStub } from './immich-stub.ts'
import { addUser, deleteUser, logIn, withoutSampleFiles } from './server.ts'

const COPY = '**/api/v1/immich/family/copy'
const LAKE = FOLDER.replace('Zoo', 'Lake')
const DEVICES = [['desktop', undefined], ['iPad mini portrait', { width: 744, height: 1133 }], ['phone', PHONE]] as const

withoutSampleFiles()

for (const [device, viewport] of DEVICES) {
	test.describe(`Copied before on the ${device}`, () => {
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

		// spec: IMMICH-008.32, IMMICH-008.33
		test('names where the earlier copies are, copies one again and counts all as verified', async ({ page }) => {
			const panel = await copyThree(page, await openCopy(page, viewport !== undefined))
			await expect(panel).toContainText('Copied 3 photos to Nextcloud · ready to remove from Immich')
			await panel.getByRole('button', { name: 'Dismiss' }).click()

			const dialog = await openCopy(page, viewport !== undefined)
			await dialog.getByRole('textbox', { name: 'Event' }).fill('Lake')
			await dialog.getByRole('button', { name: 'Next: new names' }).click()
			const before = dialog.locator('li[data-state="before"]')
			await expect(before).toHaveCount(3)
			const newest = before.filter({ hasText: `/${FOLDER}/${NAMES[0]}` })
			await expect(newest).toContainText('Copied before')
			const again = newest.getByRole('button', { name: 'Copy again' })
			// The dialog is centred on a fraction of a pixel, which cuts under 0.1 px off the button.
			await expect(again).toBeInViewport({ ratio: 0.99 })
			expect(await dialog.evaluate((root) => root.scrollWidth - root.clientWidth)).toBeLessThanOrEqual(0)
			await page.screenshot({ path: test.info().outputPath('copied-before.png'), animations: 'disabled' })
			await again.click()
			await expect(before).toHaveCount(2)
			await dialog.getByRole('button', { name: 'Next: confirm' }).click()
			await dialog.getByRole('button', { name: 'Copy 1 photo to Nextcloud' }).click()

			await expect(panel.getByRole('button', { name: 'Remove 3 from Immich…' })).toBeEnabled()
			await expect(panel.locator('li[data-state="verified"]')).toContainText(`/${LAKE}/`)
			await expect(panel.locator('li[data-state="identical"]').filter({ hasText: `/${FOLDER}/${NAMES[1]}` })).toHaveCount(1)
			expect(await aliceFile(page, `${LAKE}/${NAMES[0]!.replace('Zoo', 'Lake')}`)).toEqual(original(0))
			expect(await aliceFile(page, `${LAKE}/${NAMES[1]!.replace('Zoo', 'Lake')}`)).toBeNull()
			expect(await aliceFile(page, `${FOLDER}/${NAMES[0]}`)).toEqual(original(0))
		})

		// spec: IMMICH-008.31
		test('copies the first photo of a folder alone and then two at a time', async ({ page }) => {
			const arrivals = NAMES.map(() => {
				let arrive: (route: Route) => void = () => {}
				return { route: new Promise<Route>((resolve) => {
					arrive = resolve
				}), arrive: (route: Route) => arrive(route) }
			})
			let sent = 0
			await page.route(COPY, (route) => arrivals[sent++]!.arrive(route))
			const panel = await copyThree(page, await openCopy(page, viewport !== undefined))
			const copying = panel.locator('li[data-state="copying"]')
			const first = await arrivals[0]!.route
			await expect(copying).toHaveCount(1)
			expect(sent).toBe(1)

			await first.continue()
			const both = await Promise.all([arrivals[1]!.route, arrivals[2]!.route])
			await expect(copying).toHaveCount(2)
			await Promise.all(both.map((route) => route.continue()))

			await expect(panel).toContainText('Copied 3 photos to Nextcloud · ready to remove from Immich')
			expect(await Promise.all(NAMES.map((name) => aliceFile(page, `${FOLDER}/${name}`)))).toEqual([original(0), original(4), original(5)])
			expect(await partsIn(page, FOLDER)).toEqual([])
		})
	})
}
