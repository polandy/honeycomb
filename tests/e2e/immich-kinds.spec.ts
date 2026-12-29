// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { resetViewState } from './cull.ts'
import { ALICE, openFamily, openFamilyNarrow } from './immich-grid.ts'
import { nameUploads, resetStub } from './immich-stub.ts'
import { addUser, deleteUser, logIn, occ, runBackgroundJob, withoutSampleFiles } from './server.ts'

/** Whether nothing of the page or the filters reaches past its right edge. */
async function fitsSideways(page: Page, filters: Locator): Promise<boolean> {
	return await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth) && await filters.evaluate((element) => element.scrollWidth <= element.clientWidth)
}

/** The places of the kind chips, to prove that none moved. */
async function places(chips: Locator): Promise<string[]> {
	return chips.evaluateAll((elements) => elements.map((element) => {
		const box = element.getBoundingClientRect()
		return `${Math.round(box.left)},${Math.round(box.top)}`
	}))
}

/** Runs every queued background job `name` once, as the next cron run would. */
async function runQueuedJobs(name: string): Promise<void> {
	const jobs = JSON.parse(await occ(['background-job:list', `--class=OCA\\Honeycomb\\BackgroundJob\\${name}`, '--output=json'])) as { id: number }[]
	if (jobs.length === 0) {
		throw new Error(`expected a queued background job ${name}, found none`)
	}
	for (const { id } of jobs) {
		await occ(['background-job:execute', String(id), '--force-execute'])
	}
}

withoutSampleFiles()

test.describe('Immich kinds', () => {
	test.use({ storageState: { cookies: [], origins: [] } })

	test.beforeEach(async ({ page }) => {
		await resetStub()
		await nameUploads([4, 5, 6], [8, 9])
		await addUser(ALICE)
		await logIn(page, ALICE)
		await page.goto('/index.php/apps/honeycomb/')
		await resetViewState(page)
	})

	test.afterEach(async ({ page }) => {
		await deleteUser(ALICE.username, page)
		await resetStub()
	})

	for (const [device, viewport] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 800 }]] as const) {
		test.describe(`on a ${device}`, () => {
			test.use({ viewport })
			const phone = device === 'phone'

			/** Opens the library and its filters: the panel on a desktop, the sheet on a phone. */
			async function openFilters(page: Page): Promise<Locator> {
				if (!phone) {
					await openFamily(page)
					return page.locator('.filter-bar')
				}
				await openFamilyNarrow(page)
				await page.locator('.grid-toolbar').getByRole('button', { name: /^Filters/ }).click()
				const sheet = page.getByRole('dialog', { name: 'Filters' })
				await expect(sheet).toHaveCSS('transform', 'none')
				return sheet
			}

			// spec: IMMICH-006.7, IMMICH-006.8, IMMICH-006.11
			test('offers Screenshots and Messenger images once the library is classified, and lists the chosen kind', async ({ page }) => {
				const before = await openFilters(page)
				const waiting = before.getByRole('group', { name: 'Kind' })
				await expect(waiting.getByRole('button')).toHaveText(['Photos 3,658', 'Motion photos 1', 'Videos 1', 'Screenshots Not available yet', 'Messenger images Not available yet'])
				await expect(waiting.getByRole('status')).toContainText('until then they count as Photos')
				await waiting.getByRole('button', { name: 'Screenshots' }).click({ force: true })
				await expect(waiting.getByRole('button', { name: 'Screenshots' })).toHaveAttribute('aria-pressed', 'false')
				expect(await fitsSideways(page, before)).toBe(true)

				await runBackgroundJob('QueueImmichClassifications')
				await runQueuedJobs('ClassifyImmichAssets')
				const filters = await openFilters(page)
				const kinds = filters.getByRole('group', { name: 'Kind' })
				await expect(kinds.getByRole('button')).toHaveText(['Photos 3,653', 'Motion photos 1', 'Videos 1', 'Screenshots 3', 'Messenger images 2'])
				await expect(kinds.getByRole('status')).toHaveCount(0)
				expect(await fitsSideways(page, filters)).toBe(true)
				await kinds.getByRole('button', { name: 'Messenger images' }).scrollIntoViewIfNeeded()
				const unmoved = await places(kinds.getByRole('button'))

				await kinds.getByRole('button', { name: 'Screenshots' }).click()
				await expect(kinds.getByRole('button', { name: 'Screenshots' })).toHaveAttribute('aria-pressed', 'true')
				// While counting, the chips hold their last numbers unseen.
				await expect(kinds.locator('.immich-filter-bar__count--held')).toHaveCount(0)
				await expect(kinds.getByRole('button')).toHaveText(['Photos 3,653', 'Motion photos 1', 'Videos 1', 'Screenshots 3', 'Messenger images 2'])
				expect(await places(kinds.getByRole('button'))).toEqual(unmoved)
				await expect(page.getByRole('gridcell')).toHaveCount(3)
				await expect(page.getByRole('gridcell').first()).toHaveAccessibleName(/^Screenshot_E2E_0005, .*Screenshot/)

				await kinds.getByRole('button', { name: 'Messenger images' }).click()
				await expect(page.getByRole('gridcell')).toHaveCount(5)
				if (phone) {
					await filters.getByRole('button', { name: 'Done' }).click()
				}
				await page.getByRole('gridcell', { name: /^IMG-20261119-WA0009/ }).click()
				const loupe = page.getByRole('dialog', { name: 'Loupe' })
				await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
				await page.keyboard.press('i')
				await expect(loupe.getByRole('complementary', { name: 'Photo info' })).toContainText('Name IMG-YYYYMMDD-WA…, no camera data')
			})
		})
	}
})
