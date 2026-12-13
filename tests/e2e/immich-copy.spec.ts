// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page, Route } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { resetViewState } from './cull.ts'
import { apiHeaders } from './files.ts'
import { ALICE, openFamily, openFamilyNarrow, tile } from './immich-grid.ts'
import { corruptOriginals, resetStub, stubState } from './immich-stub.ts'
import { leavePage, logIn, occ } from './server.ts'

const PHONE = { width: 412, height: 915 }
/** The stub's original of an upload: the thumbnail fixture with its index appended (`tests/e2e/upstream/immich.php`). */
const THUMBNAIL = readFileSync(new URL('../fixtures/images/landscape-600x400.jpg', import.meta.url))
const FOLDER = 'Photos/2026/11_November/Zoo'
/** The new names of uploads 1, 5 and 6 under By month and event, the event Zoo. */
const NAMES = ['20261118-174512_Zoo_0001.jpg', '20261118-174112_Zoo_0005.jpg', '20261118-174012_Zoo_0006.jpg']
const COPY = '**/api/v1/immich/family/copy'

/** Selects uploads 1, 5 and 6 and opens the move to Nextcloud on them. */
async function openCopy(page: Page, narrow: boolean): Promise<Locator> {
	await (narrow ? openFamilyNarrow(page) : openFamily(page))
	const main = page.getByRole('main')
	await page.keyboard.press('Control+a')
	await page.keyboard.press('Control+d')
	for (const n of [1, 5, 6]) {
		await tile(page, n).click()
	}
	await expect(main).toContainText('3 selected')
	await page.getByRole('button', { name: 'Move to Nextcloud…' }).click()
	const dialog = page.getByRole('dialog', { name: 'Move 3 photos to Nextcloud' })
	await expect(dialog.getByRole('radio', { name: 'By month and event' })).toHaveAttribute('aria-checked', 'true')
	return dialog
}

/** Names the event, checks the target and starts the copy of the three photos. */
async function copyThree(page: Page, dialog: Locator): Promise<Locator> {
	await expect(dialog.getByRole('button', { name: 'Next: new names' })).toBeDisabled()
	await dialog.getByRole('textbox', { name: 'Event' }).fill('Zoo')
	await expect(dialog.getByRole('list', { name: 'Target folders' })).toContainText(`/${FOLDER}/`)
	await dialog.getByRole('button', { name: 'Next: new names' }).click()
	for (const name of NAMES) {
		await expect(dialog).toContainText(name)
	}
	await dialog.getByRole('button', { name: 'Next: confirm' }).click()
	await dialog.getByRole('button', { name: 'Copy 3 photos to Nextcloud' }).click()
	await expect(dialog).toBeHidden()
	return page.getByRole('region', { name: 'Move to Nextcloud' })
}

/** The bytes of a file in Alice's files, or null when there is none. */
async function aliceFile(page: Page, path: string): Promise<Buffer | null> {
	const response = await page.request.get(`/remote.php/dav/files/${ALICE.username}/${path}`, { headers: await apiHeaders(page) })
	return response.ok() ? await response.body() : null
}

/** The stub's original of the upload at the index. */
function original(index: number): Buffer {
	return Buffer.concat([THUMBNAIL, Buffer.from(`E2E${String(index).padStart(4, '0')}`)])
}

for (const [width, viewport] of [['desktop', undefined], ['phone', PHONE]] as const) {
	test.describe(`Move to Nextcloud on the ${width}`, () => {
		test.use({ storageState: { cookies: [], origins: [] }, ...(viewport === undefined ? {} : { viewport }) })

		// A new Alice per test starts with no files and nothing copied.
		test.beforeEach(async ({ page }) => {
			await resetStub()
			occ(['user:add', '--password-from-env', ALICE.username], { OC_PASS: ALICE.password })
			await logIn(page, ALICE)
			await page.goto('/index.php/apps/honeycomb/')
			await resetViewState(page)
		})

		test.afterEach(async ({ page }) => {
			await leavePage(page)
			await resetStub()
			occ(['user:delete', ALICE.username])
		})

		// spec: IMMICH-008.1, IMMICH-008.4, IMMICH-008.12, IMMICH-008.22, IMMICH-008.24
		test('copies three photos by month and event, verifies them and offers the removal only as the next phase', async ({ page }) => {
			const dialog = await openCopy(page, viewport !== undefined)
			await expect(dialog.getByText('next phase')).toBeVisible()

			const panel = await copyThree(page, dialog)

			await expect(panel).toContainText('Copied 3 photos to Nextcloud · ready to remove from Immich')
			await expect(panel.getByRole('button', { name: 'Remove 3 from Immich…' })).toBeDisabled()
			await expect(panel.locator('li[data-state="verified"]')).toHaveCount(3)
			expect(await aliceFile(page, `${FOLDER}/${NAMES[0]}`)).toEqual(original(0))
			expect(await aliceFile(page, `${FOLDER}/${NAMES[2]}`)).toEqual(original(5))
			expect(await aliceFile(page, `${FOLDER}/.${NAMES[0]}.honeycomb-part`)).toBeNull()
			const immich = await stubState()
			expect([immich.trashed, immich.archived, immich.favourite]).toEqual([undefined, undefined, undefined])
		})

		// spec: IMMICH-008.13, IMMICH-008.22
		test('ends partial when one original differs from Immich\'s checksum, keeping nothing of it', async ({ page }) => {
			await corruptOriginals([4])
			const dialog = await openCopy(page, viewport !== undefined)

			const panel = await copyThree(page, dialog)

			await expect(panel).toContainText('Copied 2 photos to Nextcloud · 1 failed')
			await expect(panel.locator('li[data-state="failed"]')).toContainText('Checksum differs from Immich’s. Nothing was kept. Stays in Immich.')
			await expect(panel.getByRole('button', { name: 'Try again (1)' })).toBeVisible()
			expect(await aliceFile(page, `${FOLDER}/${NAMES[1]}`)).toBeNull()
			expect(await aliceFile(page, `${FOLDER}/.${NAMES[1]}.honeycomb-part`)).toBeNull()
			expect(await aliceFile(page, `${FOLDER}/${NAMES[0]}`)).toEqual(original(0))
		})

		// spec: IMMICH-008.18, IMMICH-008.23
		test('resumes a copy a reload broke off, and copies each photo once', async ({ page }) => {
			const dialog = await openCopy(page, viewport !== undefined)
			let copies = 0
			let held: Route | null = null
			const second = new Promise<void>((resolve) => {
				void page.route(COPY, async (route) => {
					copies++
					if (copies === 2) {
						held = route
						resolve()
						return
					}
					await route.continue()
				})
			})

			await copyThree(page, dialog)
			await second
			// The held copy never reaches the server: the reload breaks it off while the browser still waits for it.
			await page.reload()
			await (held as Route | null)?.abort()

			const panel = page.getByRole('region', { name: 'Move to Nextcloud' })
			await expect(panel).toContainText('Paused: copied 1 of 3 photos to Nextcloud')
			await panel.getByRole('button', { name: 'Resume' }).click()
			await expect(panel).toContainText('Copied 3 photos to Nextcloud · ready to remove from Immich')
			for (const [index, name] of [[0, NAMES[0]], [4, NAMES[1]], [5, NAMES[2]]] as const) {
				expect(await aliceFile(page, `${FOLDER}/${name}`)).toEqual(original(index))
			}
			expect(await aliceFile(page, `${FOLDER}/${NAMES[1]!.replace('.jpg', '-2.jpg')}`)).toBeNull()
		})
	})
}
