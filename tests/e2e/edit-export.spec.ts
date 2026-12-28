// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Download, Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { createHash, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expectAccessible } from './a11y.ts'
import { ADMIN } from './admin.ts'
import { cullFolder, resetViewState, viewStateSaved } from './cull.ts'
import { dialogOf, exportEnded, exportReady } from './export-dialog.ts'
import { apiHeaders, createFolder, JPEG, upload, withCaptureTime } from './files.ts'
import { SOFTWARE_WEBGL } from './software-webgl.ts'
import { touchTargetFaults } from './touch-targets.ts'

const PHONE = { width: 360, height: 740 }
const TABLET = { width: 744, height: 1133 }
/** The sizes the dialog is held against, from the smallest phone to the desktop. */
const SCREENS = {
	phone: [PHONE, { width: 360, height: 800 }, { width: 390, height: 844 }, { width: 427, height: 900 }],
	'tablet and desktop': [TABLET, { width: 1194, height: 834 }, { width: 1440, height: 900 }],
}
/** What scrolls sideways behind the dialog: the filmstrip. */
const SCROLLS_SIDEWAYS = '.loupe-filmstrip__strip'
/** How far a channel of the copy may lie from the loupe's: two JPEG encodings and one scaling. */
const TOLERANCE = 3
const EDIT = 'crs:Exposure2012="+0.50" crs:Saturation="+20"'
/** Wider than the smallest canvas limit, and low, as WebGL2 in software takes seconds for a photo of full height. */
const LARGE = { width: 4200, height: 1400 }
/** Just over the 33.2 megapixels Chromium draws at once with WebGL. */
const OVER_BUFFER = { width: 8000, height: 4200 }
/** Wider than a fixed size, so the dialog offers two. */
const EDITED = { width: 1800, height: 600 }

test.use({ launchOptions: SOFTWARE_WEBGL })

const sidecar = (properties: string) => Buffer.from(`<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/" crs:HasSettings="True" ${properties}/></rdf:RDF></x:xmpmeta>`)

/** A JPEG of four plain fields, so a pixel of it is the same at every size: red, green, blue and sand. */
async function fields(page: Page, { width, height }: { width: number, height: number }): Promise<Buffer> {
	const base64 = await page.evaluate(({ width, height }) => {
		const canvas = Object.assign(document.createElement('canvas'), { width, height })
		const context = canvas.getContext('2d')!
		;['#803020', '#207040', '#304090', '#c0a070'].forEach((colour, index) => {
			context.fillStyle = colour
			context.fillRect(index % 2 * width / 2, Math.floor(index / 2) * height / 2, width / 2, height / 2)
		})
		return canvas.toDataURL('image/jpeg', 0.95).split(',')[1]!
	}, { width, height })
	return Buffer.from(base64, 'base64')
}

/** A new folder with the files, open in the loupe on IMG_0001. */
async function openLoupe(page: Page, files: Readonly<Record<string, Buffer | { width: number, height: number }>>): Promise<{ loupe: Locator, folder: string }> {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Export ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	for (const [name, content] of Object.entries(files)) {
		await upload(page, `${folder}/${name}`, Buffer.isBuffer(content) ? content : await fields(page, content))
	}
	await cullFolder(page, folder)
	await page.getByRole('gridcell', { name: /^IMG_0001, / }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	const saved = viewStateSaved(page)
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await saved
	await expect(loupe.locator('.loupe-stage').getByRole('img', { name: 'IMG_0001' })).toBeVisible()
	return { loupe, folder }
}

const summaryOf = (page: Page) => dialogOf(page).locator('.export-dialog__summary')

/** Opens the dialog by its key and waits for the copy. */
async function openExport(page: Page): Promise<Locator> {
	await page.keyboard.press('Shift+S')
	await exportReady(page)
	return dialogOf(page)
}

/** Takes *Download* as the target instead of the default, a Nextcloud folder. */
async function chooseDownload(page: Page): Promise<void> {
	await dialogOf(page).getByRole('radio', { name: 'Download', exact: true }).click()
	await exportReady(page)
}

/** Exports with the target *Download* and gives the file. */
async function downloaded(page: Page): Promise<{ download: Download, bytes: Buffer }> {
	await chooseDownload(page)
	const started = page.waitForEvent('download')
	await dialogOf(page).getByRole('button', { name: 'Download', exact: true }).click()
	const download = await started
	return { download, bytes: await readFile(await download.path()) }
}

/** The size of a picture and its colours at the places, each a share of its width and height. */
function measured(page: Page, bytes: Buffer, places: readonly (readonly [number, number])[], type = 'image/jpeg') {
	return page.evaluate(async ({ base64, places, type }) => {
		const image = new Image()
		image.src = `data:${type};base64,${base64}`
		await image.decode()
		const { naturalWidth: width, naturalHeight: height } = image
		const context = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d')!
		context.drawImage(image, 0, 0)
		return { width, height, colours: places.map(([x, y]) => [...context.getImageData(Math.floor(x * width), Math.floor(y * height), 1, 1).data].slice(0, 3)) }
	}, { base64: bytes.toString('base64'), places, type })
}

const largestChange = (from: number[], to: number[]) => Math.max(...from.map((level, at) => Math.abs(level - to[at]!)))
const PLACES = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]] as const

/** The loupe's photo once its edit is drawn. */
const editedPhoto = (loupe: Locator) => loupe.locator('canvas[data-painted=true]').first()

/** The colours the loupe shows in the middle of the photo's four fields. */
async function shownColours(page: Page, loupe: Locator): Promise<number[][]> {
	await expect(editedPhoto(loupe)).toBeVisible()
	const box = (await editedPhoto(loupe).boundingBox())!
	return (await measured(page, await page.screenshot({ clip: box }), PLACES, 'image/png')).colours
}

/** The bytes of a stored file as a hash. */
async function hashOf(page: Page, path: string): Promise<string> {
	const answer = await page.request.get(`/remote.php/dav/files/${ADMIN.username}/${path}`, { headers: await apiHeaders(page) })
	expect(answer.status()).toBe(200)
	return createHash('sha256').update(await answer.body()).digest('hex')
}

/** The elements of the dialog that reach past the viewport, and whether the page scrolls sideways. */
function pastTheEdge(page: Page) {
	return page.evaluate((scrollers) => ({
		beyond: [...document.querySelectorAll('.export-dialog .modal-container, .export-dialog .modal-container *, .photo-loupe .loupe-title-row *')]
			.filter((element) => element.closest(scrollers) === null && getComputedStyle(element).visibility !== 'hidden' && element.closest('.hidden-visually') === null)
			.map((element) => ({ name: element.className.toString(), box: element.getBoundingClientRect() }))
			.filter(({ box }) => box.width > 0 && (box.right > window.innerWidth + 0.5 || box.left < -0.5))
			.map(({ name }) => name),
		scrolls: document.scrollingElement!.scrollWidth > window.innerWidth,
	}), SCROLLS_SIDEWAYS)
}

// spec: EDIT-008.1, EDIT-008.3, EDIT-008.10, EDIT-008.13
test('a photo is downloaded as the loupe shows it, at the size the summary names, and the original stays as it is', async ({ page }) => {
	const { loupe, folder } = await openLoupe(page, { 'IMG_0001.jpg': EDITED, 'IMG_0001.jpg.xmp': sidecar(EDIT) })
	const shown = await shownColours(page, loupe)
	const before = await hashOf(page, `${folder}/IMG_0001.jpg`)
	const dialog = await openExport(page)

	await expect(dialog.getByRole('textbox', { name: 'File name' })).toHaveValue('IMG_0001-edited')
	await expect(summaryOf(page)).toHaveText(/^JPEG · 1800 × 600 px · [\d.,]+ [kM]B$/)
	await dialog.getByRole('radio', { name: '1600 px' }).click()
	await exportReady(page)
	await expect(summaryOf(page)).toContainText('JPEG · 1600 × 533 px')
	const { download, bytes } = await downloaded(page)

	expect(download.suggestedFilename()).toBe('IMG_0001-edited.jpg')
	const copy = await measured(page, bytes, PLACES)
	expect([copy.width, copy.height]).toEqual([1600, 533])
	copy.colours.forEach((colour, at) => expect(largestChange(colour, shown[at]!), `field ${at}: ${colour} against ${shown[at]}`).toBeLessThanOrEqual(TOLERANCE))
	await expect(page.getByText('Download started: IMG_0001-edited.jpg')).toBeVisible()
	await expect(page.getByRole('button', { name: 'Undo', exact: true }).filter({ hasText: 'Undo' })).toHaveCount(0)
	await expect(dialog).toBeHidden()
	expect(await hashOf(page, `${folder}/IMG_0001.jpg`)).toBe(before)
})

// spec: EDIT-008.4, EDIT-008.10
test('a photo larger than the drawing buffer is exported at its own size', async ({ page }) => {
	await openLoupe(page, { 'IMG_0001.jpg': OVER_BUFFER })
	await openExport(page)
	await expect(summaryOf(page)).toContainText('JPEG · 8000 × 4200 px')
	const { bytes } = await downloaded(page)

	const copy = await measured(page, bytes, PLACES)
	expect([copy.width, copy.height]).toEqual([8000, 4200])
	;[[0x80, 0x30, 0x20], [0x20, 0x70, 0x40], [0x30, 0x40, 0x90], [0xC0, 0xA0, 0x70]].forEach((colour, at) => expect(largestChange(copy.colours[at]!, colour), `field ${at}`).toBeLessThanOrEqual(TOLERANCE))
})

// spec: EDIT-008.8, EDIT-008.10
test('a photo with a turn in its EXIF is exported upright, turned once', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const lying = withCaptureTime(await fields(page, { width: 1200, height: 800 }), '2026:05:01 10:00:00', 6)
	const { loupe } = await openLoupe(page, { 'IMG_0001.jpg': lying, 'IMG_0001.jpg.xmp': sidecar(EDIT) })
	const shown = await shownColours(page, loupe)
	await openExport(page)
	await expect(summaryOf(page)).toContainText('JPEG · 800 × 1200 px')
	const { bytes } = await downloaded(page)

	const copy = await measured(page, bytes, PLACES)
	expect([copy.width, copy.height]).toEqual([800, 1200])
	copy.colours.forEach((colour, at) => expect(largestChange(colour, shown[at]!), `field ${at}`).toBeLessThanOrEqual(TOLERANCE))
})

// spec: EDIT-008.2
test('Export inside Edit saves the change first and leaves Edit open', async ({ page }) => {
	const { loupe, folder } = await openLoupe(page, { 'IMG_0001.jpg': JPEG })
	await loupe.getByRole('button', { name: 'Edit', exact: true }).click()
	const screen = page.locator('.edit-screen')
	await expect(screen).toHaveAttribute('data-settled', 'true')
	const exposure = screen.getByRole('slider', { name: 'Exposure' })
	await exposure.focus()
	await exposure.press('ArrowRight')
	await screen.getByRole('button', { name: 'Export', exact: true }).click()
	await exportReady(page)

	const saved = await page.request.get(`/remote.php/dav/files/${ADMIN.username}/${folder}/IMG_0001.jpg.xmp`, { headers: await apiHeaders(page) })
	expect(await saved.text()).toMatch(/crs:Exposure2012/)
	await expect(dialogOf(page).getByRole('textbox', { name: 'File name' })).toHaveValue('IMG_0001-edited')
	await page.keyboard.press('Escape')
	await expect(dialogOf(page)).toBeHidden()
	await expect(screen).toBeVisible()
	await expect(screen.getByRole('button', { name: 'Export', exact: true })).toBeFocused()
})

// spec: EDIT-008.9
test('a broken original says so and downloads nothing', async ({ page }) => {
	const downloads: string[] = []
	page.on('download', (download) => downloads.push(download.suggestedFilename()))
	await openLoupe(page, { 'IMG_0001.jpg': JPEG })
	const original = '**/remote.php/dav/files/**/IMG_0001.jpg'
	await page.route(original, (route) => route.fulfill({ status: 200, contentType: 'image/jpeg', body: JPEG.subarray(0, 2000) }))
	await page.keyboard.press('Shift+S')
	const dialog = dialogOf(page)
	await exportEnded(page, 'failed')

	await expect(dialog.getByRole('alert')).toContainText('Nothing was exported.')
	expect(downloads).toEqual([])
	await page.route(original, (route) => route.abort('internetdisconnected'))
	await dialog.getByRole('button', { name: 'Try again' }).click()
	await expect(dialog.getByRole('alert')).toHaveText('No connection. Nothing was exported.')
	await page.unroute(original)
	await dialog.getByRole('button', { name: 'Try again' }).click()
	await exportReady(page)
	expect(downloads).toEqual([])
})

for (const [device, sizes] of Object.entries(SCREENS)) {
	// spec: EDIT-008.17
	test(`the dialog fits every ${device} screen, and nothing in it moves with the choices`, async ({ page }) => {
		const { loupe } = await openLoupe(page, { 'IMG_0001.jpg': EDITED, 'IMG_0001.jpg.xmp': sidecar(EDIT) })
		await expect(editedPhoto(loupe)).toBeVisible()
		const dialog = await openExport(page)
		await chooseDownload(page)
		const boxes = () => dialog.locator('.modal-container, .export-dialog__summary, [role=radio], input, .dialog__actions button').evaluateAll((all) => all.map((each) => {
			const { x, y, width, height } = each.getBoundingClientRect()
			return [x, y, width, height].map(Math.round).join()
		}))
		for (const [index, size] of sizes.entries()) {
			await page.setViewportSize(size)
			await test.step(`${size.width} x ${size.height}`, async () => {
				expect(await pastTheEdge(page)).toEqual({ beyond: [], scrolls: false })
				const box = (await dialog.locator('.modal-container').boundingBox())!
				expect(box.y).toBeGreaterThanOrEqual(0)
				expect(box.y + box.height).toBeLessThanOrEqual(size.height)
				const before = await boxes()
				await dialog.getByRole('radio', { name: index % 2 === 0 ? '1600 px' : 'Original' }).click()
				await exportReady(page)
				expect(await boxes()).toEqual(before)
				await dialog.getByRole('textbox', { name: 'File name' }).fill('a/b')
				await expect(dialog.getByRole('button', { name: 'Download', exact: true })).toHaveAttribute('aria-disabled', 'true')
				expect(await boxes()).toEqual(before)
				await dialog.getByRole('textbox', { name: 'File name' }).fill('harbour')
			})
		}
	})
}

test('the dialog is accessible, ready and with a bad name', async ({ page }) => {
	await openLoupe(page, { 'IMG_0001.jpg': JPEG })
	const dialog = await openExport(page)
	await expectAccessible(page, 'the export dialog')
	await dialog.getByRole('textbox', { name: 'File name' }).fill('')
	await expectAccessible(page, 'the export dialog with a bad name')
})

test('the keyboard alone exports a copy', async ({ page }) => {
	await openLoupe(page, { 'IMG_0001.jpg': JPEG })
	const dialog = await openExport(page)
	const name = dialog.getByRole('textbox', { name: 'File name' })
	await expect(name).toBeFocused()
	await page.keyboard.type('harbour')
	await dialog.getByRole('radio', { name: 'Nextcloud folder' }).press('ArrowRight')
	await expect(dialog.getByRole('radio', { name: 'Download', exact: true })).toBeFocused()
	await dialog.getByRole('radio', { name: 'High' }).press('ArrowRight')
	await exportReady(page)
	await expect(dialog.getByRole('radio', { name: 'Small' })).toBeFocused()
	await expect(dialog.getByRole('radio', { name: 'Small' })).toHaveAttribute('aria-checked', 'true')
	const started = page.waitForEvent('download')
	await name.press('Enter')

	expect((await started).suggestedFilename()).toBe('harbour.jpg')
})

test.describe('on a phone', () => {
	test.use({ viewport: PHONE, hasTouch: true })

	// spec: EDIT-008.1, EDIT-008.17
	test('Export is in the ⋮ menu, opens no keyboard and has targets for a finger', async ({ page }) => {
		const { loupe } = await openLoupe(page, { 'IMG_0001.jpg': JPEG })
		await loupe.getByRole('button', { name: 'More', exact: true }).press('Enter')
		await page.getByRole('menuitem', { name: 'Export', exact: true }).press('Enter')
		await exportReady(page)
		const dialog = dialogOf(page)

		await expect(dialog.getByRole('heading', { name: 'Export' })).toBeFocused()
		expect(await touchTargetFaults(dialog.locator('.modal-container'))).toEqual([])
		const box = (await dialog.locator('.modal-container').boundingBox())!
		expect([box.x, box.width]).toEqual([0, PHONE.width])
		expect(box.y).toBeGreaterThanOrEqual(0)
		expect(box.y + box.height).toBeLessThanOrEqual(PHONE.height)
		await chooseDownload(page)
		const action = (await dialog.getByRole('button', { name: 'Download', exact: true }).boundingBox())!
		const cancel = (await dialog.getByRole('button', { name: 'Cancel', exact: true }).boundingBox())!
		expect(action.width).toBeGreaterThan(PHONE.width * 0.85)
		expect(action.y).toBeGreaterThanOrEqual(cancel.y + cancel.height)
	})
})

test.describe('on a tablet', () => {
	test.use({ viewport: TABLET, hasTouch: true })

	// spec: EDIT-008.1, EDIT-008.4
	test('the largest picture is exported at its own size from the title row', async ({ page }) => {
		const { loupe } = await openLoupe(page, { 'IMG_0001.jpg': LARGE })
		await loupe.getByRole('button', { name: 'Export', exact: true }).press('Enter')
		await exportReady(page)
		expect(await touchTargetFaults(dialogOf(page).locator('.modal-container'))).toEqual([])
		const { download, bytes } = await downloaded(page)

		expect(download.suggestedFilename()).toBe('IMG_0001-export.jpg')
		const { width, height, colours } = await measured(page, bytes, PLACES)
		expect({ width, height }).toEqual(LARGE)
		expect(largestChange(colours[0]!, [0x80, 0x30, 0x20])).toBeLessThanOrEqual(TOLERANCE)
	})
})
