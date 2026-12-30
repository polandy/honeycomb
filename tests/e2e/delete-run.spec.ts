// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, E2E_SETTINGS, putSettings } from './cull.ts'
import { deleteStrip, forgetDeleteRun, holdSteps, openDeletePanel } from './delete-strip.ts'
import { apiHeaders, createFolder, exists, JPEG, pickLabel, upload } from './files.ts'
import { occ } from './server.ts'

const RUN = '**/apps/honeycomb/api/v1/library/rejects/run'
/** From here on the toolbar shows *Review rejects*; below it is in the ⋯ menu. */
const TOOLBAR_WIDTH = 600

/** Culls a new folder of `rejects` rejected photos and IMG_0009, which is not rejected. */
async function cullRejects(page: Page, rejects = 4): Promise<string> {
	await page.goto('/index.php/apps/honeycomb/')
	await putSettings(page, { ...E2E_SETTINGS, writeFlagsToXmp: false })
	const folder = `Run ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	for (let index = 1; index <= rejects; index++) {
		await upload(page, `${folder}/IMG_000${index}.jpg`, JPEG)
		await upload(page, `${folder}/IMG_000${index}.jpg.xmp`, pickLabel(1))
	}
	await upload(page, `${folder}/IMG_0009.jpg`, JPEG)
	await cullFolder(page, folder)
	return folder
}

/** Confirms the delete of the folder's `count` rejects. */
async function deleteRejects(page: Page, count = 4): Promise<void> {
	if (page.viewportSize()!.width < TOOLBAR_WIDTH) {
		await page.getByRole('button', { name: 'More', exact: true }).click()
	}
	await page.getByRole('button', { name: /^Review rejects/ }).first().click()
	await page.getByRole('dialog', { name: 'Review rejects' }).getByRole('button', { name: `Continue: delete ${count}` }).click()
	const summary = page.getByRole('dialog', { name: `Delete ${count} photo` })
	await summary.getByRole('button', { name: /^Move \d+ files to trash$/ }).click()
	await expect(summary).toBeHidden()
}

/** Which of IMG_0001 to IMG_0004 and IMG_0009 are still in the folder. */
async function left(page: Page, folder: string): Promise<number[]> {
	const found: number[] = []
	for (const index of [1, 2, 3, 4, 9]) {
		if (await exists(page, `${folder}/IMG_000${index}.jpg`)) {
			found.push(index)
		}
	}
	return found
}

/** Shows the rejected photos in the grid, which hides them by default. */
const showRejected = (page: Page) => page.locator('.flag-filter').getByRole('button', { name: 'Rejected' }).click()

test.afterEach(async ({ page }) => {
	await page.unrouteAll({ behavior: 'ignoreErrors' })
	await forgetDeleteRun(page)
	await putSettings(page, E2E_SETTINGS)
})

for (const [name, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]] as const) {
	test.describe(name, () => {
		test.use({ viewport })

		// spec: DELETE-002.13, DELETE-002.43, DELETE-002.45, DELETE-002.46, DELETE-002.49
		test('runs in the job strip while the grid stays usable, ends without a toast and restores into the grid', async ({ page }, testInfo) => {
			const folder = await cullRejects(page)
			const run = await holdSteps(page)
			await deleteRejects(page)
			await run.held

			await expect(deleteStrip(page, 'Checking the photos…')).toBeVisible()
			await expect(page.getByRole('button', { name: 'Run in background' })).toHaveCount(0)
			if (name === 'desktop') {
				await showRejected(page)
				await expect(page.getByLabel(/queued for trash/)).toHaveCount(4)
			}
			await page.screenshot({ path: testInfo.outputPath(`grid-delete-running-${name}.png`), animations: 'disabled' })
			run.release()

			const panel = await openDeletePanel(page, 'Moved 4 photos to trash', 'Moved to trash')
			expect(await left(page, folder)).toEqual([9])
			await expect(page.getByLabel(/queued for trash/)).toHaveCount(0)
			await expect(page.getByRole('button', { name: 'Open trash bin' })).toHaveCount(0)
			await page.screenshot({ path: testInfo.outputPath(`grid-delete-done-${name}.png`), animations: 'disabled' })
			await panel.getByRole('button', { name: 'Restore 4' }).click()
			const restored = page.getByRole('dialog', { name: 'Restored' })
			await restored.getByRole('button', { name: 'Close' }).click()
			await expect(page.locator('.job-strip')).toHaveCount(0)
			expect(await left(page, folder)).toEqual([1, 2, 3, 4, 9])
			if (name === 'desktop') {
				await expect(page.getByRole('button', { name: 'Review rejects: 4' })).toBeVisible()
			}
		})

		// spec: DELETE-002.44, DELETE-005.46
		test('Stop leaves every photo not yet moved in place, also shown after a reload', async ({ page }) => {
			const folder = await cullRejects(page)
			const run = await holdSteps(page)
			await deleteRejects(page)
			await run.held

			const panel = await openDeletePanel(page, 'Checking the photos…', 'Moving to trash')
			const stopped = page.waitForResponse((response) => response.url().endsWith('/api/v1/library/rejects/run/stop') && response.ok())
			await panel.getByRole('button', { name: 'Stop' }).click()
			await stopped
			run.release()

			await expect(page.getByText('Stopped: moved 0 of 4').first()).toBeVisible()
			expect(await left(page, folder)).toEqual([1, 2, 3, 4, 9])

			await page.reload()
			await expect(deleteStrip(page, 'Stopped: moved 0 of 4')).toBeVisible()
		})

		// spec: DELETE-002.20, DELETE-005.14
		test('files the trash bin cannot keep wait for the warning, and Cancel leaves them', async ({ page }, testInfo) => {
			const folder = await cullRejects(page)
			const permanent: string[] = []
			page.on('request', (request) => request.url().endsWith('/run/permanent') && permanent.push(request.url()))
			// The server's own run, answered as if no file fitted the trash bin; it moves nothing.
			await page.route(`${RUN}/step`, async (route) => {
				const { run } = await (await page.request.get('/index.php/apps/honeycomb/api/v1/library/rejects/run?after=0&full=1', { headers: await apiHeaders(page) })).json()
				const answers = run.pictures.map(({ id, files }: { id: number, files: { fileId: number }[] }) => ({ id, files: files.map(({ fileId }) => ({ fileId, result: 'tooLarge' })) }))
				await route.fulfill({ json: { run: { ...run, state: 'done', answered: answers.length, answers } } })
			})
			await deleteRejects(page)

			const warning = page.getByRole('dialog', { name: /^\d+ files will be deleted permanently$/ })
			await expect(warning).toContainText('IMG_0001.jpg')
			await expect(warning.getByRole('button', { name: 'Cancel' })).toBeFocused()
			await page.screenshot({ path: testInfo.outputPath(`grid-delete-warning-${name}.png`), animations: 'disabled' })
			await warning.getByRole('button', { name: 'Cancel' }).click()
			await expect(warning).toBeHidden()
			expect(permanent).toEqual([])
			expect(await left(page, folder)).toEqual([1, 2, 3, 4, 9])
		})

		// spec: DELETE-002.11, DELETE-002.46
		test('a refused start moves nothing, says why and Try again moves the same photos', async ({ page }, testInfo) => {
			const folder = await cullRejects(page)
			await page.route(RUN, (route) => (route.request().method() === 'POST' ? route.fulfill({ status: 500, json: { error: 'internal' } }) : route.continue()))
			await deleteRejects(page)

			const panel = await openDeletePanel(page, 'Not moved', 'Not moved')
			await expect(panel).toContainText('The server did not take the delete, so nothing moved')
			await page.screenshot({ path: testInfo.outputPath(`grid-delete-refused-${name}.png`), animations: 'disabled' })
			expect(await left(page, folder)).toEqual([1, 2, 3, 4, 9])

			await page.unrouteAll({ behavior: 'ignoreErrors' })
			await panel.getByRole('button', { name: 'Try again' }).click()
			await expect(deleteStrip(page, 'Moved 4 photos to trash')).toBeVisible()
			expect(await left(page, folder)).toEqual([9])
		})
	})
}

// spec: DELETE-002.49, DELETE-005.28
test('a photo rescued in the grid while its run waits stays in its folder', async ({ page }) => {
	const folder = await cullRejects(page)
	const run = await holdSteps(page)
	await deleteRejects(page)
	await run.held
	await showRejected(page)
	const saved = page.waitForResponse((response) => response.url().endsWith('/api/v1/flags') && response.request().method() === 'PUT' && response.ok())
	await page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell', { name: /^IMG_0002/ }).focus()
	await page.keyboard.press('u')
	await saved
	run.release()

	const panel = await openDeletePanel(page, 'Moved 3 photos to trash', 'Moved to trash')
	await expect(panel).toContainText('IMG_0002.jpg: No longer rejected')
	expect(await left(page, folder)).toEqual([2, 9])
})

// spec: DELETE-002.34, DELETE-002.49, DELETE-005.46
test('asks before leaving only until the server has the run, and a reload takes it up to its end', async ({ page }) => {
	const folder = await cullRejects(page)
	const run = await holdSteps(page)
	await deleteRejects(page)
	await run.held
	const asked: string[] = []
	page.on('dialog', async (dialog) => {
		asked.push(dialog.type())
		await dialog.accept()
	})
	await page.unrouteAll({ behavior: 'ignoreErrors' })
	await page.reload()

	await expect(deleteStrip(page, 'Moved 4 photos to trash')).toBeVisible()
	expect(asked).toEqual([])
	expect(await left(page, folder)).toEqual([9])
})

// spec: DELETE-002.34
test('asks before leaving while the photos are still checked, and nothing moves', async ({ page }) => {
	const folder = await cullRejects(page)
	let checking = (): void => {}
	const checked = new Promise<void>((resolve) => (checking = resolve))
	await page.route('**/apps/honeycomb/api/v1/entries**', () => checking())
	await deleteRejects(page)
	await checked

	const asked = page.waitForEvent('dialog')
	page.on('dialog', (dialog) => void dialog.dismiss())
	await page.evaluate(() => window.location.reload()).catch(() => undefined)

	expect((await asked).type()).toBe('beforeunload')
	expect(await left(page, folder)).toEqual([1, 2, 3, 4, 9])
})

// spec: DELETE-005.27, DELETE-002.49
test('a delete confirmed in a second tab joins the run, and only the confirmed photos go', async ({ page, context }) => {
	const folder = await cullRejects(page)
	const run = await holdSteps(page)
	await deleteRejects(page)
	await run.held

	const second = await context.newPage()
	// Held before the page opens: it takes the run up at once and would step it to its end.
	const held = await holdSteps(second)
	await second.goto('/index.php/apps/honeycomb/')
	const other = `Run ${randomUUID().slice(0, 8)}`
	await createFolder(second, other)
	await upload(second, `${other}/IMG_0001.jpg`, JPEG)
	await upload(second, `${other}/IMG_0002.jpg`, JPEG)
	await cullFolder(second, other)
	await second.getByRole('grid', { name: 'Photos' }).getByRole('gridcell', { name: /^IMG_0002/ }).focus()
	await second.keyboard.press('Delete')
	await second.getByRole('dialog', { name: 'Delete 1 photo' }).getByRole('button', { name: 'Move 1 file to trash' }).click()
	await expect(second.getByRole('button', { name: /5 photos/ })).toBeVisible()
	held.release()
	run.release()

	await expect(deleteStrip(second, 'Moved 5 photos to trash')).toBeVisible()
	await expect(deleteStrip(page, 'Moved 5 photos to trash')).toBeVisible()
	expect(await left(page, folder)).toEqual([9])
	expect([await exists(page, `${other}/IMG_0001.jpg`), await exists(page, `${other}/IMG_0002.jpg`)]).toEqual([true, false])
	await second.unrouteAll({ behavior: 'ignoreErrors' })
	await second.close()
})

// spec: DELETE-002.38, DELETE-005.33
test('moves nothing when the administrator protected the originals after the page loaded', async ({ page }) => {
	const folder = await cullRejects(page)
	await occ(['config:app:set', 'honeycomb', 'protect_originals', '--value=yes'])
	try {
		await deleteRejects(page)
		await expect(page.getByRole('button', { name: 'Not moved. Deleting and moving is turned off by the administrator.' })).toBeVisible()
		expect(await left(page, folder)).toEqual([1, 2, 3, 4, 9])
	} finally {
		await occ(['config:app:delete', 'honeycomb', 'protect_originals'])
	}
})
