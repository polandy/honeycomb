// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page, Route } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { resetViewState } from './cull.ts'
import { apiHeaders } from './files.ts'
import { aliceFile, copyThree, FOLDER, NAMES, openCopy, original, partsIn, PHONE, selectTiles } from './immich-copy-steps.ts'
import { ALICE, openFamily, openFamilyNarrow } from './immich-grid.ts'
import { corruptOriginals, resetStub, stubState } from './immich-stub.ts'
import { addUser, deleteUser, logIn, withoutSampleFiles } from './server.ts'

const COPY = '**/api/v1/immich/family/copy'
const SIDECARS = '**/api/v1/sidecars'
/** The upload whose original embeds XMP (`tests/e2e/upstream/immich.php`), and its copy. */
const EMBEDDING = 9
const EMBEDDING_COPY = `${FOLDER}/20261118-173712_Zoo_0009.jpg`

/** Picks the embedding upload in honeycomb, without stars. */
async function pickEmbedding(page: Page): Promise<void> {
	const decision = { assetId: `00000000-0000-4000-8000-${String(EMBEDDING - 1).padStart(12, '0')}`, rating: 0, colourLabel: null, flag: 'picked', keepRaw: false, takenAt: 1795023432, cameraModel: null, kind: 'photo', assetUpdatedAt: '2026-11-21T20:33:35.789Z' }
	const saved = await page.request.put('/index.php/apps/honeycomb/api/v1/immich/family/decisions', { headers: await apiHeaders(page), data: { decisions: [decision] } })
	expect(saved.status(), await saved.text()).toBe(200)
}

withoutSampleFiles()

for (const [width, viewport] of [['desktop', undefined], ['phone', PHONE]] as const) {
	test.describe(`Move to Nextcloud on the ${width}`, () => {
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

		// spec: IMMICH-008.1, IMMICH-008.4, IMMICH-008.12, IMMICH-008.22, IMMICH-008.24
		test('copies three photos by month and event, verifies them and only offers the removal', async ({ page }) => {
			const dialog = await openCopy(page, viewport !== undefined)
			await expect(dialog.getByText('after the verify, confirmed separately')).toBeVisible()

			const panel = await copyThree(page, dialog)

			await expect(panel).toContainText('Copied 3 photos to Nextcloud · ready to remove from Immich')
			await expect(panel.getByRole('button', { name: 'Remove 3 from Immich…' })).toBeEnabled()
			await expect(panel.locator('li[data-state="verified"]')).toHaveCount(3)
			expect(await aliceFile(page, `${FOLDER}/${NAMES[0]}`)).toEqual(original(0))
			expect(await aliceFile(page, `${FOLDER}/${NAMES[2]}`)).toEqual(original(5))
			expect(await partsIn(page, FOLDER)).toEqual([])
			const immich = await stubState()
			expect([immich.trashed, immich.archived, immich.favourite, immich.trashCalls]).toEqual([undefined, undefined, undefined, undefined])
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
			expect(await partsIn(page, FOLDER)).toEqual([])
			expect(await aliceFile(page, `${FOLDER}/${NAMES[0]}`)).toEqual(original(0))
		})

		// spec: IMMICH-008.28, IMMICH-008.29
		test('keeps a photo in Immich until its sidecar holds the decision and all the JPEG embeds', async ({ page }) => {
			await page.route(SIDECARS, (route) => route.abort())
			await pickEmbedding(page)
			await (viewport === undefined ? openFamily(page) : openFamilyNarrow(page))
			await selectTiles(page, [EMBEDDING])
			await page.getByRole('button', { name: 'Move to Nextcloud…' }).click()
			const dialog = page.getByRole('dialog', { name: 'Move 1 photo to Nextcloud' })
			await dialog.getByRole('textbox', { name: 'Event' }).fill('Zoo')
			await dialog.getByRole('button', { name: 'Next: new names' }).click()
			await dialog.getByRole('button', { name: 'Next: confirm' }).click()
			await dialog.getByRole('button', { name: 'Copy 1 photo to Nextcloud' }).click()

			const panel = page.getByRole('region', { name: 'Move to Nextcloud' })
			await expect(panel).toContainText('Copied, but could not write 1 sidecar. Nothing left Immich. Try again.')
			await expect(panel.getByRole('button', { name: /^Remove/ })).toHaveCount(0)
			expect(await aliceFile(page, EMBEDDING_COPY)).not.toBeNull()
			expect(await aliceFile(page, `${EMBEDDING_COPY}.xmp`)).toBeNull()

			await page.unroute(SIDECARS)
			await panel.getByRole('button', { name: 'Try again (1)' }).click()
			await expect(panel.getByRole('button', { name: 'Remove 1 from Immich…' })).toBeEnabled()
			const sidecar = (await aliceFile(page, `${EMBEDDING_COPY}.xmp`))?.toString() ?? ''
			for (const text of ['Tram &amp; hill', 'Places/Lisbon', '<digiKam:PickLabel>3</digiKam:PickLabel>', '<xmp:Rating>4</xmp:Rating>']) {
				expect(sidecar).toContain(text)
			}
			expect(await aliceFile(page, EMBEDDING_COPY.replace('.jpg', '-2.jpg'))).toBeNull()
		})

		// spec: IMMICH-008.18, IMMICH-008.23
		test('resumes a copy a reload broke off, and copies each photo once', async ({ page }) => {
			const dialog = await openCopy(page, viewport !== undefined)
			const panel = page.getByRole('region', { name: 'Move to Nextcloud' })
			let copies = 0
			let reloaded = false
			const held: Route[] = []
			// Two copies run at once, so the third one starts as soon as the first ends: every copy after the first is held.
			await page.route(COPY, async (route) => {
				copies++
				if (copies > 1 && !reloaded) {
					held.push(route)
					return
				}
				await route.continue()
			})

			await copyThree(page, dialog)
			await expect(panel.locator('li[data-state="verified"]')).toHaveCount(1)
			// The held copies never reach the server: the reload breaks them off while the browser still waits for them.
			await page.reload()
			reloaded = true
			await Promise.all(held.map((route) => route.abort()))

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
