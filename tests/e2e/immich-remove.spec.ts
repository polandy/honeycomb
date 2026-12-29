// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { resetViewState } from './cull.ts'
import { apiHeaders } from './files.ts'
import { copyThree, FOLDER, NAMES, openCopy, PHONE, replaceAliceFile, selectTiles } from './immich-copy-steps.ts'
import { ALICE, openFamily, openFamilyNarrow, tile } from './immich-grid.ts'
import { corruptOriginals, resetStub, stubState } from './immich-stub.ts'
import { deleteUser, logIn, occ, withoutSampleFiles } from './server.ts'
import { expectDialogFits } from './viewports.ts'

/** The stub's asset id of the upload at the index (`tests/e2e/upstream/immich.php`). */
function assetId(index: number): string {
	return `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`
}

/** Every trash request the stub Immich received, its ids sorted. */
async function trashCalls() {
	return ((await stubState()).trashCalls ?? []).map(({ ids, force }) => ({ ids: [...(ids as string[])].sort(), force }))
}

withoutSampleFiles()

test.describe('The confirmation on every screen', () => {
	test.use({ storageState: { cookies: [], origins: [] } })

	test.beforeEach(async ({ page }) => {
		await resetStub()
		occ(['user:add', '--password-from-env', ALICE.username], { OC_PASS: ALICE.password })
		await logIn(page, ALICE)
		await page.goto('/index.php/apps/honeycomb/')
		await resetViewState(page)
	})

	test.afterEach(async ({ page }) => {
		await deleteUser(ALICE.username, page)
		await resetStub()
	})

	// spec: IMMICH-009.3
	test('fits two phones and a tablet without scrolling sideways', async ({ page }) => {
		const panel = await copyThree(page, await openCopy(page, false))
		await panel.getByRole('button', { name: 'Remove 3 from Immich…' }).click()
		const confirm = page.getByRole('dialog', { name: 'Remove 3 photos from Immich?' })
		await expect(confirm).toContainText('A live photo copied without its motion part stays in Immich.')

		await expectDialogFits(page, confirm, 'immich-remove-confirm')
	})
})

for (const [width, viewport] of [['desktop', undefined], ['phone', PHONE]] as const) {
	test.describe(`Remove from Immich on the ${width}`, () => {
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
			await deleteUser(ALICE.username, page)
			await resetStub()
		})

		// spec: IMMICH-009.2, IMMICH-009.3, IMMICH-009.4, IMMICH-009.10, IMMICH-009.11, IMMICH-009.15
		test('sends nothing after Cancel, then trashes only the verified photos, never with force', async ({ page }) => {
			await corruptOriginals([4])
			const panel = await copyThree(page, await openCopy(page, viewport !== undefined))
			await expect(panel).toContainText('Copied 2 photos to Nextcloud · 1 failed')

			await panel.getByRole('button', { name: 'Remove 2 from Immich…' }).click()
			const confirm = page.getByRole('dialog', { name: 'Remove 2 photos from Immich?' })
			await expect(confirm).toContainText('They go to Immich’s trash and can be restored there for 30 days.')
			await expect(confirm).toContainText('A live photo copied without its motion part stays in Immich.')
			await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused()
			await expect(confirm.getByRole('button', { name: 'Remove 2 from Immich' })).toBeEnabled()
			await confirm.getByRole('button', { name: 'Cancel' }).click()
			await expect(confirm).toBeHidden()
			expect(await trashCalls()).toEqual([])

			await panel.getByRole('button', { name: 'Remove 2 from Immich…' }).click()
			await confirm.getByRole('button', { name: 'Remove 2 from Immich' }).click()

			await expect(panel).toContainText('Moved 2 photos to Nextcloud · removed from Immich')
			expect(await trashCalls()).toEqual([{ ids: [assetId(0), assetId(5)], force: false }])
			expect((await stubState()).trashed?.sort()).toEqual([0, 5])
		})

		// spec: IMMICH-009.8, IMMICH-009.15
		test('keeps a photo whose copy changed after the copy in Immich and trashes the others', async ({ page }) => {
			const panel = await copyThree(page, await openCopy(page, viewport !== undefined))
			await expect(panel).toContainText('Copied 3 photos to Nextcloud · ready to remove from Immich')
			await replaceAliceFile(page, `${FOLDER}/${NAMES[0]}`, Buffer.from('edited in Nextcloud'))

			await panel.getByRole('button', { name: 'Remove 3 from Immich…' }).click()
			await page.getByRole('dialog', { name: 'Remove 3 photos from Immich?' }).getByRole('button', { name: 'Remove 3 from Immich' }).click()

			await expect(panel).toContainText('Removed 2 of 3 photos from Immich · 1 stay in Immich')
			await expect(panel.locator('li[data-removal="kept"]')).toContainText('The copy in Nextcloud changed; kept in Immich.')
			await expect(panel.getByRole('button', { name: 'Try again (1)' })).toBeVisible()
			expect(await trashCalls()).toEqual([{ ids: [assetId(4), assetId(5)], force: false }])
		})

		// spec: IMMICH-009.6, IMMICH-009.17, IMMICH-009.18
		test('keeps a copy in Immich, then removes one In Nextcloud tile later from the selection', async ({ page }) => {
			const panel = await copyThree(page, await openCopy(page, viewport !== undefined))
			await panel.getByRole('button', { name: 'Keep in Immich' }).click()
			await expect(panel).toContainText('Copied 3 photos to Nextcloud · kept in Immich')
			expect(await trashCalls()).toEqual([])
			await panel.getByRole('button', { name: 'Dismiss' }).click()

			await (viewport === undefined ? openFamily(page) : openFamilyNarrow(page))
			await expect(tile(page, 1)).toContainText('In Nextcloud')
			await expect(tile(page, 2)).not.toContainText('In Nextcloud')
			await selectTiles(page, [1, 2])
			await page.getByRole('button', { name: 'Remove 1 from Immich…' }).click()
			await page.getByRole('dialog', { name: 'Remove 1 photo from Immich?' }).getByRole('button', { name: 'Remove 1 from Immich' }).click()

			await expect(page.getByRole('region', { name: 'Move to Nextcloud' })).toContainText('Moved 1 photo to Nextcloud · removed from Immich')
			expect(await trashCalls()).toEqual([{ ids: [assetId(0)], force: false }])
		})

		// spec: IMMICH-009.16
		test('shows no removal while the admin protects the originals, and the server refuses one', async ({ page }) => {
			occ(['config:app:set', 'honeycomb', 'protect_originals', '--value=yes'])
			try {
				const panel = await copyThree(page, await openCopy(page, viewport !== undefined))
				await expect(panel).toContainText('Copied 3 photos to Nextcloud · ready to remove from Immich')
				await expect(panel.getByRole('button', { name: /from Immich…$/ })).toHaveCount(0)
				await panel.getByRole('button', { name: 'Dismiss' }).click()
				await selectTiles(page, [1])
				await expect(page.getByRole('button', { name: /from Immich…$/ })).toHaveCount(0)

				const refused = await page.request.post('/index.php/apps/honeycomb/api/v1/immich/family/remove', { headers: await apiHeaders(page), data: { assetIds: [assetId(0)] } })

				expect([refused.status(), await refused.json()]).toEqual([403, { error: 'protected' }])
				expect(await trashCalls()).toEqual([])
			} finally {
				occ(['config:app:delete', 'honeycomb', 'protect_originals'])
			}
		})
	})
}
