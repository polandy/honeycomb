// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page, Route } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { expectAccessible } from './a11y.ts'
import { ADMIN } from './admin.ts'
import { cullFolder, resetViewState, viewStateSaved } from './cull.ts'
import { apiHeaders, CLIP, createFolder, JPEG, trashLocations, upload } from './files.ts'
import { pressBarAction } from './selection-bar.ts'
import { touchTargetFaults } from './touch-targets.ts'

const PHONE = { width: 360, height: 740 }
/** The sizes the dialog, the strip and the report are held against. */
const SCREENS = [PHONE, { width: 360, height: 800 }, { width: 390, height: 844 }, { width: 427, height: 900 }, { width: 744, height: 1133 }, { width: 1194, height: 834 }, { width: 1440, height: 900 }]
/** The page's own upload, whichever way the server writes its URLs. */
const UPLOAD = '**/apps/honeycomb/api/v1/exports'
const PHOTOS = ['IMG_0001.jpg', 'IMG_0002.jpg', 'IMG_0003.jpg']

/** The container has no GPU, so Chromium draws WebGL2 in software. */
test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } })

/** A new folder with the files and an empty Prints, open in the grid with every picture selected. */
async function selectAll(page: Page, files: Readonly<Record<string, Buffer>> = Object.fromEntries(PHOTOS.map((name) => [name, JPEG]))): Promise<string> {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const forgotten = await page.request.put('/index.php/apps/honeycomb/api/v1/view-state', { data: { viewState: { export_folder: null } }, headers: await apiHeaders(page) })
	expect(forgotten.status(), await forgotten.text()).toBe(200)
	const folder = `Many ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await createFolder(page, `${folder}/Prints`)
	for (const [name, bytes] of Object.entries(files)) {
		await upload(page, `${folder}/${name}`, bytes)
	}
	await cullFolder(page, folder)
	await expect(page.getByRole('gridcell')).toHaveCount(Object.keys(files).length)
	await page.keyboard.press('Control+a')
	await expect(page.getByRole('gridcell', { selected: true })).toHaveCount(Object.keys(files).length)
	return folder
}

const dialogOf = (page: Page) => page.locator('.export-dialog[role=dialog]')
const stripOf = (page: Page) => page.locator('.job-strip')
const panelOf = (page: Page) => page.locator('.job-panel')
const panelButton = (page: Page, name: string) => panelOf(page).getByRole('button', { name, exact: true })

/** Opens the dialog for the selection. */
async function openExport(page: Page, how: 'tap' | 'click' = 'click'): Promise<Locator> {
	await pressBarAction(page, 'Export', how)
	await expect(dialogOf(page)).toBeVisible()
	return dialogOf(page)
}

/** Takes the folder's Prints in the tree of the dialog. */
async function choosePrints(dialog: Locator, folder: string) {
	await dialog.getByRole('button', { name: 'Choose' }).click()
	await dialog.getByRole('treeitem', { name: new RegExp(`^${folder}`) }).press('ArrowRight')
	await dialog.getByRole('treeitem', { name: /^Prints/ }).click()
	await dialog.getByRole('button', { name: 'Back' }).click()
	await expect(dialog.locator('.export-folder__path')).toHaveText(`${folder}/Prints`)
}

/** Waits out the run's software renders, which take longer than an assertion, up to the mark only an ended strip has. */
const stripEnded = (page: Page) => stripOf(page).locator('.job-strip__end').waitFor()
/** The same for the open panel, whose *Close* comes with the end of its run. */
const panelEnded = (page: Page) => panelButton(page, 'Close').waitFor()

const start = (page: Page) => dialogOf(page).getByRole('button', { name: 'Export', exact: true }).click()

/** The names in the admin's folder, sorted. */
async function namesIn(page: Page, folder: string): Promise<string[]> {
	const answer = await page.request.fetch(`/remote.php/dav/files/${ADMIN.username}/${folder}/`, { method: 'PROPFIND', headers: await apiHeaders(page, { Depth: '1' }) })
	expect(answer.status()).toBe(207)
	return [...(await answer.text()).matchAll(/<d:href>([^<]+)<\/d:href>/g)].slice(1).map(([, href]) => decodeURIComponent(href!.replace(/\/$/, '').split('/').pop()!)).sort()
}

/** Holds the upload of the name back until the answer is called; `sent` resolves once it is there. */
async function holdUpload(page: Page, name: string) {
	let release = (): void => undefined
	const held = new Promise<void>((resolve) => {
		release = resolve
	})
	let arrive = (): void => undefined
	const sent = new Promise<void>((resolve) => {
		arrive = resolve
	})
	await page.route(UPLOAD, async (route: Route) => {
		if (route.request().postDataBuffer()?.includes(name)) {
			arrive()
			await held
		}
		await route.continue()
	})
	return { sent, release }
}

// spec: EDIT-008.16
test('two of three photos are written, the broken one is named with its reason, and Undo takes only the copies', async ({ page }) => {
	const folder = await selectAll(page)
	await page.route(/IMG_0002\.jpg/, async (route) => {
		if (route.request().method() !== 'GET') {
			await route.fallback()
			return
		}
		await route.fulfill({ status: 200, contentType: 'image/jpeg', body: JPEG.subarray(0, 60) })
	})
	const dialog = await openExport(page)
	await expect(dialog.locator('.export-dialog__summary')).toHaveText('3 photos')
	await expect(dialog.getByRole('radio', { name: 'Download' })).toHaveCount(0)
	await expect(dialog.getByRole('button', { name: 'Export', exact: true })).toBeFocused()
	await expectAccessible(page, 'the export dialog for several photos')
	await choosePrints(dialog, folder)
	const saved = viewStateSaved(page)
	await start(page)
	await saved

	await expect(dialog).toBeHidden()
	await stripEnded(page)
	await expect(stripOf(page)).toContainText(`Exported 2 of 3 photos to ${folder}/Prints`)
	await expect(stripOf(page)).toContainText('2 exported, 1 failed')
	await stripOf(page).click()
	await expect(panelOf(page)).toContainText('IMG_0002: This browser cannot open the photo')
	await expect(panelOf(page)).toContainText('Exported: IMG_0001-export.jpg, IMG_0003-export.jpg.')
	expect(await namesIn(page, `${folder}/Prints`)).toEqual(['IMG_0001-export.jpg', 'IMG_0003-export.jpg'])
	await expectAccessible(page, 'the report of an export')

	await panelButton(page, 'Undo').click()
	await expect(page.getByText('Moved 2 copies to the trash bin')).toBeVisible()
	await expect(stripOf(page)).toHaveCount(0)
	expect(await namesIn(page, `${folder}/Prints`)).toEqual([])
	expect(await namesIn(page, folder)).toEqual([...PHOTOS, 'Prints'])
	const trash = await trashLocations(page)
	expect(trash).toContain(`${folder}/Prints/IMG_0001-export.jpg`)
	expect(trash).toContain(`${folder}/Prints/IMG_0003-export.jpg`)
	expect(trash).not.toContain(`${folder}/IMG_0001.jpg`)
})

// spec: EDIT-008.16
test('Stop ends after the photo in flight, the grid works meanwhile, and Try again exports the rest', async ({ page }) => {
	const folder = await selectAll(page)
	const second = await holdUpload(page, 'IMG_0002-export.jpg')
	await choosePrints(await openExport(page), folder)
	await start(page)
	await second.sent
	await expect(stripOf(page)).toContainText('Exporting photos…')
	await expect(stripOf(page)).toContainText('1 of 3 photos · IMG_0002')
	const strip = await stripOf(page).boundingBox()
	await page.getByRole('gridcell', { name: /^IMG_0003, / }).click()
	await expect(page.getByRole('gridcell', { selected: true })).toHaveCount(2)
	await page.locator('.selection-bar').getByRole('button', { name: 'More', exact: true }).click()
	const refused = page.getByRole('menuitem', { name: 'Export An export is already running.', exact: true })
	await expect(refused).toHaveAttribute('aria-disabled', 'true')
	await refused.press('Enter')
	await expect(dialogOf(page), 'a second run is refused').toHaveCount(0)
	await page.keyboard.press('Escape')
	expect(await stripOf(page).boundingBox()).toEqual(strip)

	await stripOf(page).click()
	await expectAccessible(page, 'a running export')
	const box = await panelOf(page).boundingBox()
	await panelButton(page, 'Stop').click()
	await expect(panelOf(page).getByRole('heading')).toHaveText('Stopping…')
	expect((await panelOf(page).boundingBox())!.width).toBe(box!.width)
	second.release()
	await panelEnded(page)

	await expect(panelOf(page).getByRole('heading')).toHaveText(`Stopped: exported 2 of 3 photos to ${folder}/Prints`)
	await expect(panelOf(page)).toContainText('2 of 3 photos')
	expect(await namesIn(page, `${folder}/Prints`)).toEqual(['IMG_0001-export.jpg', 'IMG_0002-export.jpg'])
	await panelButton(page, 'Try again').click()
	await panelEnded(page)
	await expect(panelOf(page).getByRole('heading')).toHaveText(`Exported 3 photos to ${folder}/Prints`)
	expect(await namesIn(page, `${folder}/Prints`)).toEqual(['IMG_0001-export.jpg', 'IMG_0002-export.jpg', 'IMG_0003-export.jpg'])
})

// spec: EDIT-008.16
test('a connection lost in the middle of a run ends it, and the copies show in the grid once the selection ends', async ({ page }) => {
	const folder = await selectAll(page, { ...Object.fromEntries(PHOTOS.map((name) => [name, JPEG])), 'CLIP_0009.webm': CLIP })
	await page.route(UPLOAD, async (route) => {
		if (route.request().postDataBuffer()?.includes('IMG_0002-export.jpg')) {
			await route.abort('internetdisconnected')
			return
		}
		await route.continue()
	})
	const dialog = await openExport(page)
	await expect(dialog.locator('.export-dialog__summary')).toHaveText('3 photos, 1 video is left out.')
	await start(page)
	await stripEnded(page)
	await expect(stripOf(page)).toContainText(`Exported 1 of 3 photos to ${folder}`)
	await stripOf(page).click()
	await expect(panelOf(page)).toContainText('IMG_0002: No connection')
	await expect(panelOf(page)).toContainText('The export ended early')
	await expect(panelOf(page)).toContainText('Skipped: CLIP_0009 (a video).')
	await page.unroute(UPLOAD)
	await panelButton(page, 'Try again').click()
	await panelEnded(page)
	await expect(panelOf(page).getByRole('heading')).toHaveText(`Exported 3 photos to ${folder}`)
	const copies = page.getByRole('gridcell', { name: /^IMG_000\d-export, / })
	await expect(page.getByRole('gridcell', { selected: true })).toHaveCount(4)
	await expect(copies).toHaveCount(0)
	await panelButton(page, 'Close').click()
	await page.getByRole('button', { name: 'Done', exact: true }).click()

	await expect(copies, 'the grid lists the copies without a page reload').toHaveCount(3)
})

// spec: EDIT-008.16
test('one selected photo opens the ordinary dialog with both targets, in the colours of the theme', async ({ page }) => {
	await selectAll(page, { 'IMG_0001.jpg': JPEG })
	const dialog = await openExport(page)

	await expect(dialog.getByRole('radio', { name: 'Download' })).toBeVisible()
	await expect(dialog.getByRole('textbox', { name: 'File name' })).toHaveValue('IMG_0001-export')
	await expect(dialog).not.toHaveClass(/export-dialog--stage/)
	await expectAccessible(page, 'the export dialog over the grid')
})

test.describe('with a finger', () => {
	test.use({ viewport: PHONE, hasTouch: true })

	// spec: EDIT-008.16
	test('the dialog, the running job and the report fit every screen, and nothing jumps', async ({ page }) => {
		const folder = await selectAll(page)
		const second = await holdUpload(page, 'IMG_0002-export.jpg')
		const dialog = await openExport(page, 'tap')
		/** Holds the part against the viewport, its targets against a finger, and the page against a sideways scroll. */
		const expectFits = async (part: Locator, height: number) => {
			const box = (await part.boundingBox())!
			expect(box.y).toBeGreaterThanOrEqual(0)
			expect(box.y + box.height).toBeLessThanOrEqual(height)
			expect(await page.evaluate(() => document.scrollingElement!.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
			// What a cut path or a tooltip's hidden text holds is inside its own box.
			expect(await part.evaluate((root) => [root, ...root.querySelectorAll('*')].filter((element) => element.closest('.hidden-visually, bdi') === null && getComputedStyle(element).visibility !== 'hidden').filter((element) => {
				const { width, left, right } = element.getBoundingClientRect()
				return width > 0 && (left < -0.5 || right > window.innerWidth + 0.5)
			}).map((element) => element.className.toString()))).toEqual([])
			expect(await touchTargetFaults(part)).toEqual([])
		}
		const onEveryScreen = async (what: string, check: (height: number) => Promise<void>) => {
			for (const screen of SCREENS) {
				await test.step(`${what} at ${screen.width} x ${screen.height}`, async () => {
					await page.setViewportSize(screen)
					await check(screen.height)
				})
			}
			await page.setViewportSize(PHONE)
		}
		const frame = dialog.locator('.modal-container')
		await onEveryScreen('the dialog', async (height) => {
			await expectFits(frame, height)
			expect(await dialog.locator('[role=radio] .button-vue__text').evaluateAll((labels) => labels.filter((label) => label.scrollWidth > label.clientWidth).map((label) => label.textContent.trim())), 'no choice is cut').toEqual([])
			expect(await dialog.locator('.export-options__names').evaluate((line) => {
				const text = line.firstChild!
				return [...text.textContent!.matchAll(/-\u2060?(?:edited|export)/g)].map(({ index, 0: ending }) => {
					const range = document.createRange()
					range.setStart(text, index)
					range.setEnd(text, index + ending.length)
					return new Set([...range.getClientRects()].map(({ top }) => top)).size
				})
			}), 'no ending is broken over two lines').toEqual([1, 1])
			const before = await frame.boundingBox()
			await dialog.getByRole('radio', { name: '1600 px' }).click()
			await dialog.getByRole('button', { name: 'Choose' }).click()
			await expect(dialog.getByRole('treeitem', { name: new RegExp(`^${folder}`) })).toBeVisible()
			expect(await frame.boundingBox()).toEqual(before)
			await dialog.getByRole('button', { name: 'Back' }).click()
			await dialog.getByRole('radio', { name: 'Original' }).click()
			expect(await frame.boundingBox()).toEqual(before)
		})
		await choosePrints(dialog, folder)
		await start(page)
		await second.sent
		await onEveryScreen('the strip', (height) => expectFits(stripOf(page), height))
		await stripOf(page).tap()
		await onEveryScreen('the running job', (height) => expectFits(panelOf(page), height))
		await panelButton(page, 'Stop').tap()
		second.release()
		await panelEnded(page)
		await expect(panelOf(page).getByRole('heading')).toContainText('Stopped: exported 2 of 3 photos')
		await onEveryScreen('the report', (height) => expectFits(panelOf(page), height))
	})
})
