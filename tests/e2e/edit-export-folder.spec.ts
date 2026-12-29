// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { createHash, randomUUID } from 'node:crypto'
import { expectAccessible } from './a11y.ts'
import { ADMIN } from './admin.ts'
import { cullFolder, resetViewState, viewStateSaved } from './cull.ts'
import { dialogOf, exportEnded, exportReady } from './export-dialog.ts'
import { apiHeaders, createFolder, exists, JPEG, RAW, trashLocations, upload } from './files.ts'
import { deleteUser, occ, withoutSampleFiles } from './server.ts'
import { SHARE, shareWithoutDownload } from './share-without-download.ts'
import { SOFTWARE_WEBGL } from './software-webgl.ts'
import { touchTargetFaults } from './touch-targets.ts'
import { expectDialogFits } from './viewports.ts'

const PHONE = { width: 360, height: 740 }
/** The sizes the dialog is held against, from the smallest phone to the desktop. */
const SCREENS = [PHONE, { width: 360, height: 800 }, { width: 390, height: 844 }, { width: 427, height: 900 }, { width: 744, height: 1133 }, { width: 1194, height: 834 }, { width: 1440, height: 900 }]
const EXPORTS = '/index.php/apps/honeycomb/api/v1/exports'
/** The page's own upload, whichever way the server writes its URLs. */
const UPLOAD = '**/apps/honeycomb/api/v1/exports'
const VIEW_STATE = '/index.php/apps/honeycomb/api/v1/view-state'
const COPY = 'IMG_0001-export.jpg'
/** As a camera with a long model name and a template give it. */
const LONG_NAME = 'NIKON-Z-8-2026-12-25-WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW-export'
const LONG_RAW = 'NIKON-Z-8-2026-12-25-WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW'

test.use({ launchOptions: SOFTWARE_WEBGL })
withoutSampleFiles()

/** Sets the last export folder, which every test of the admin shares; null forgets it. */
async function rememberFolder(page: Page, path: string | null) {
	const answer = await page.request.put(VIEW_STATE, { data: { viewState: { export_folder: path } }, headers: await apiHeaders(page) })
	expect(answer.status(), await answer.text()).toBe(200)
}

/** The last export folder as the server keeps it. */
async function lastFolder(page: Page): Promise<unknown> {
	const answer = await page.request.get(VIEW_STATE, { headers: await apiHeaders(page) })
	expect(answer.status()).toBe(200)
	return (await answer.json() as { viewState: { export_folder?: unknown } }).viewState.export_folder
}

/** Opens the loupe on IMG_0001 of the folder. */
async function openPhoto(page: Page, folder: string): Promise<Locator> {
	await cullFolder(page, folder)
	await page.getByRole('gridcell', { name: /^IMG_0001, / }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await expect(loupe.locator('.loupe-stage').getByRole('img', { name: 'IMG_0001' })).toBeVisible()
	return loupe
}

/** A new folder with IMG_0001 and an empty subfolder, open in the loupe. */
async function openLoupe(page: Page): Promise<{ loupe: Locator, folder: string }> {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	await rememberFolder(page, null)
	const folder = `Export ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await createFolder(page, `${folder}/Prints`)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	return { loupe: await openPhotoFirstTime(page, folder), folder }
}

/** Opens the loupe on IMG_0001 and closes the help a first visit shows. */
async function openPhotoFirstTime(page: Page, folder: string): Promise<Locator> {
	const loupe = await openPhoto(page, folder)
	const saved = viewStateSaved(page)
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await saved
	return loupe
}

const action = (page: Page, name: string) => dialogOf(page).getByRole('button', { name, exact: true })
const stateIs = (page: Page, state: string) => expect(dialogOf(page)).toHaveAttribute('data-state', state)

/** A photo's tile in the grid, also while the loupe lies over it. */
const tileOf = (page: Page, name: string) => page.getByRole('gridcell', { name: new RegExp(`^${name}, `), includeHidden: true })

/** Opens the dialog by its key and waits for the copy. */
async function openExport(page: Page): Promise<Locator> {
	await page.keyboard.press('Shift+S')
	await exportReady(page)
	return dialogOf(page)
}

/** The names in the admin's folder, sorted. */
async function namesIn(page: Page, folder: string): Promise<string[]> {
	const answer = await page.request.fetch(`/remote.php/dav/files/${ADMIN.username}/${folder}/`, { method: 'PROPFIND', headers: await apiHeaders(page, { Depth: '1' }) })
	expect(answer.status()).toBe(207)
	return [...(await answer.text()).matchAll(/<d:href>([^<]+)<\/d:href>/g)].slice(1).map(([, href]) => decodeURIComponent(href!.replace(/\/$/, '').split('/').pop()!)).sort()
}

/** The bytes of a stored file as a hash. */
async function hashOf(page: Page, path: string): Promise<string> {
	const answer = await page.request.get(`/remote.php/dav/files/${ADMIN.username}/${path}`, { headers: await apiHeaders(page) })
	expect(answer.status()).toBe(200)
	return createHash('sha256').update(await answer.body()).digest('hex')
}

/** Sends an export as the dialog does. */
async function postExport(page: Page, folder: string, name: string, bytes: Buffer) {
	const answer = await page.request.post(EXPORTS, { headers: await apiHeaders(page), multipart: { folder: `/${folder}`, name, file: { name, mimeType: 'image/jpeg', buffer: bytes } } })
	return { status: answer.status(), body: await answer.json() as Record<string, unknown> }
}

// spec: EDIT-008.5, EDIT-008.11
test('a copy goes into the photo\'s folder under the reported name', async ({ page }) => {
	const { loupe, folder } = await openLoupe(page)
	const original = await hashOf(page, `${folder}/IMG_0001.jpg`)
	const dialog = await openExport(page)
	await expect(dialog.getByRole('radio', { name: 'Nextcloud folder' })).toHaveAttribute('aria-checked', 'true')
	await expect(dialog.locator('.export-folder__path')).toHaveText(folder)
	await expect(tileOf(page, 'IMG_0001')).toHaveCount(1)
	await expect(tileOf(page, 'IMG_0001-export')).toHaveCount(0)
	await action(page, 'Export').click()

	await expect(page.getByText(`Exported to ${folder}/${COPY}`)).toBeVisible()
	await expect(tileOf(page, 'IMG_0001-export'), 'the grid behind the loupe lists the copy without a page reload').toHaveCount(1)
	await expect(dialog).toBeHidden()
	await expect(loupe.locator('.loupe-stage').getByRole('img', { name: 'IMG_0001', exact: true })).toBeVisible()
	expect(await namesIn(page, folder)).toEqual([COPY, 'IMG_0001.jpg', 'Prints'])
	expect(await hashOf(page, `${folder}/IMG_0001.jpg`)).toBe(original)
})

// spec: EDIT-008.5
test('a taken name is told, and the copy is saved beside the file that has it', async ({ page }) => {
	const { folder } = await openLoupe(page)
	await upload(page, `${folder}/${COPY}`, JPEG)
	const before = [await hashOf(page, `${folder}/${COPY}`), await hashOf(page, `${folder}/IMG_0001.jpg`)]
	const dialog = await openExport(page)
	await expect(dialog.locator('.export-options__hint')).toHaveText(`${COPY} is already there. The copy is saved as IMG_0001-export-2.jpg.`)
	await action(page, 'Export').click()
	await expect(page.getByText(`Exported to ${folder}/IMG_0001-export-2.jpg`)).toBeVisible()
	expect(await namesIn(page, folder)).toEqual(['IMG_0001-export-2.jpg', COPY, 'IMG_0001.jpg', 'Prints'])
	expect([await hashOf(page, `${folder}/${COPY}`), await hashOf(page, `${folder}/IMG_0001.jpg`)]).toEqual(before)
})

// spec: EDIT-008.19
test('a photo of a share without download is not exported, and its original is never read', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	await rememberFolder(page, null)
	const { sharer, shared } = await shareWithoutDownload(randomUUID().slice(0, 8), SHARE.EDIT)
	await openPhotoFirstTime(page, shared)
	const originals: string[] = []
	page.on('request', (sent) => {
		if (sent.method() === 'GET' && sent.url().includes('/remote.php/dav/files/')) {
			originals.push(sent.url())
		}
	})
	await page.keyboard.press('Shift+S')
	await exportEnded(page, 'failed')

	const dialog = dialogOf(page)
	await expect(dialog).toContainText('This photo is in a share without download, or it is gone. Nothing was exported.')
	expect(originals).toEqual([])
	expect(await namesIn(page, shared)).toEqual(['IMG_0001.jpg'])
	await expectDialogFits(page, dialog, 'export-share-without-download')
	await deleteUser(sharer.username, page)
})

// spec: EDIT-008.18
test('a name that would pair with a RAW is refused in the dialog and by the server, and another one is taken', async ({ page }) => {
	const { folder } = await openLoupe(page)
	await upload(page, `${folder}/DSC_7.NEF`, RAW)
	const raw = await hashOf(page, `${folder}/DSC_7.NEF`)
	const dialog = await openExport(page)
	const name = dialog.getByRole('textbox', { name: 'File name' })
	const hint = dialog.locator('.export-options__hint')
	await name.fill('dsc_7')
	await expect(hint).toHaveText('dsc_7.jpg would pair with the RAW of that name. Choose another name.')
	await expect(name).toHaveAttribute('aria-invalid', 'true')
	await expect(action(page, 'Export')).toHaveAttribute('aria-disabled', 'true')
	await expectAccessible(page, 'the export dialog with the name of a RAW')
	const refused = await postExport(page, folder, 'dsc_7.jpg', JPEG)
	expect([refused.status, refused.body.error]).toEqual([409, 'pairs-with-raw'])
	expect(await namesIn(page, folder)).toEqual(['DSC_7.NEF', 'IMG_0001.jpg', 'Prints'])

	await name.fill('DSC_7-web')
	await expect(hint).toHaveText('')
	await action(page, 'Export').click()
	await expect(page.getByText(`Exported to ${folder}/DSC_7-web.jpg`)).toBeVisible()
	expect(await namesIn(page, folder)).toEqual(['DSC_7-web.jpg', 'DSC_7.NEF', 'IMG_0001.jpg', 'Prints'])
	expect(await hashOf(page, `${folder}/DSC_7.NEF`)).toBe(raw)
})

// spec: EDIT-008.7
test('two exports of one name at the same moment give two files', async ({ page }) => {
	const { folder } = await openLoupe(page)
	const [one, two] = [JPEG, Buffer.concat([JPEG, Buffer.from('two')])]
	const answers = await Promise.all([one, two].map((bytes) => postExport(page, folder, 'same.jpg', bytes)))

	expect(answers.map(({ status }) => status)).toEqual([201, 201])
	expect(answers.map(({ body }) => body.name).sort()).toEqual(['same-2.jpg', 'same.jpg'])
	const hashes = await Promise.all(answers.map(({ body }) => hashOf(page, `${folder}/${String(body.name)}`)))
	expect(hashes).toEqual([one, two].map((bytes) => createHash('sha256').update(bytes).digest('hex')))
})

// spec: EDIT-008.14
test('the server refuses what is no target, no name or no JPEG and leaves no file', async ({ page }) => {
	const { folder } = await openLoupe(page)
	const refusals = [
		await postExport(page, `${folder}/Gone`, 'a.jpg', JPEG),
		await postExport(page, `${folder}/../..`, 'a.jpg', JPEG),
		await postExport(page, `${folder}/IMG_0001.jpg`, 'a.jpg', JPEG),
		await postExport(page, folder, 'a/b.jpg', JPEG),
		await postExport(page, folder, 'a.jpg', Buffer.from('GIF89a')),
	]

	expect(refusals.map(({ status, body }) => [status, body.error])).toEqual([[404, 'folder-not-found'], [400, 'request'], [404, 'folder-not-found'], [400, 'name'], [400, 'not-a-jpeg']])
	expect(await namesIn(page, folder)).toEqual(['IMG_0001.jpg', 'Prints'])
})

// spec: EDIT-008.11, EDIT-008.12
test('Stop takes the place of Export during the upload and leaves the folder as it was', async ({ page }) => {
	const { folder } = await openLoupe(page)
	const dialog = await openExport(page)
	await dialog.getByRole('textbox', { name: 'File name' }).fill('harbour')
	await page.route(UPLOAD, () => undefined)
	const sent = page.waitForRequest(UPLOAD)
	const boxOf = (name: string) => action(page, name).boundingBox()
	const [place, size] = [await boxOf('Export'), await dialog.locator('.modal-container').boundingBox()]
	await action(page, 'Export').click()
	await stateIs(page, 'uploading')
	await expect(dialog.getByRole('progressbar', { name: 'Uploading…' })).toBeVisible()
	expect([await boxOf('Stop'), await dialog.locator('.modal-container').boundingBox()]).toEqual([place, size])
	await expect(action(page, 'Stop')).toBeFocused()
	await expectAccessible(page, 'the export dialog during the upload')
	await sent
	await action(page, 'Stop').click()
	await stateIs(page, 'ready')

	await expect(page.getByText('Stopped: nothing was exported')).toBeVisible()
	await expect(dialog.getByRole('textbox', { name: 'File name' })).toHaveValue('harbour')
	expect(await namesIn(page, folder)).toEqual(['IMG_0001.jpg', 'Prints'])
	await page.unroute(UPLOAD)
	await action(page, 'Export').click()
	await expect(page.getByText(`Exported to ${folder}/harbour.jpg`)).toBeVisible()
})

// spec: EDIT-008.11
test('an upload in the background closes the dialog and ends with the toast', async ({ page }) => {
	const { folder } = await openLoupe(page)
	const dialog = await openExport(page)
	let letGo = (): void => undefined
	const held = new Promise<void>((resolve) => {
		letGo = resolve
	})
	await page.route(UPLOAD, async (route) => {
		await held
		await route.continue()
	})
	await action(page, 'Export').click()
	await expect(action(page, 'Cancel')).toHaveCount(0)
	await action(page, 'Run in background').click()
	await expect(dialog).toBeHidden()
	letGo()

	await expect(page.getByText(`Exported to ${folder}/${COPY}`)).toBeVisible()
	expect(await namesIn(page, folder)).toEqual([COPY, 'IMG_0001.jpg', 'Prints'])
})

// spec: EDIT-008.14
test('a failure in the background is an error that stays, and Try again exports the copy', async ({ page }) => {
	const { folder } = await openLoupe(page)
	const dialog = await openExport(page)
	let cut = (): void => undefined
	const held = new Promise<void>((resolve) => {
		cut = resolve
	})
	await page.route(UPLOAD, async (route) => {
		await held
		await route.abort('internetdisconnected')
	})
	await action(page, 'Export').click()
	await action(page, 'Run in background').click()
	await expect(dialog).toBeHidden()
	cut()
	const error = page.getByRole('alert').filter({ hasText: 'No connection. Nothing was exported.' })
	await expect(error).toBeVisible()
	await page.unroute(UPLOAD)
	await error.getByRole('button', { name: 'Try again' }).click()

	await expect(page.getByText(`Exported to ${folder}/${COPY}`)).toBeVisible()
	expect(await namesIn(page, folder)).toEqual([COPY, 'IMG_0001.jpg', 'Prints'])
})

// spec: EDIT-008.11, EDIT-008.14
test('Try again after the loupe was closed lists the copy in the grid, and Undo takes it away again', async ({ page }) => {
	const { loupe, folder } = await openLoupe(page)
	const dialog = await openExport(page)
	let cut = (): void => undefined
	const held = new Promise<void>((resolve) => {
		cut = resolve
	})
	await page.route(UPLOAD, async (route) => {
		await held
		await route.abort('internetdisconnected')
	})
	await action(page, 'Export').click()
	await action(page, 'Run in background').click()
	await expect(dialog).toBeHidden()
	await page.keyboard.press('Escape')
	await expect(loupe).toBeHidden()
	await expect(page.getByRole('gridcell', { name: /^IMG_0001, / })).toBeVisible()
	cut()
	const error = page.getByRole('alert').filter({ hasText: 'No connection. Nothing was exported.' })
	await expect(error).toBeVisible()
	await page.unroute(UPLOAD)
	await error.getByRole('button', { name: 'Try again' }).click()

	await expect(page.getByText(`Exported to ${folder}/${COPY}`)).toBeVisible()
	const copy = page.getByRole('gridcell', { name: /^IMG_0001-export, / })
	await expect(copy, 'the grid lists the copy without a page reload').toHaveCount(1)
	await page.locator('.undo-toast').getByRole('button', { name: 'Undo', exact: true }).click()
	await expect(page.getByText(`${COPY} moved to the trash bin`)).toBeVisible()
	await expect(copy).toHaveCount(0)
	await expect(page.getByRole('gridcell', { name: /^IMG_0001, / })).toBeVisible()
})

// spec: EDIT-008.12, EDIT-008.14
test('a lost connection and a folder that is gone leave the dialog open and say what to do', async ({ page }) => {
	const { folder } = await openLoupe(page)
	const dialog = await openExport(page)
	await page.route(UPLOAD, (route) => route.abort('internetdisconnected'))
	await action(page, 'Export').click()
	await stateIs(page, 'failed')
	await expect(dialog.getByRole('alert')).toHaveText('No connection. Nothing was exported.')
	await page.unroute(UPLOAD)

	await dialog.getByRole('button', { name: 'Choose' }).click()
	await dialog.getByRole('treeitem', { name: new RegExp(`^${folder}`) }).press('ArrowRight')
	await dialog.getByRole('treeitem', { name: /^Prints/ }).click()
	await dialog.getByRole('button', { name: 'Back' }).click()
	const removed = await page.request.fetch(`/remote.php/dav/files/${ADMIN.username}/${folder}/Prints`, { method: 'DELETE', headers: await apiHeaders(page) })
	expect(removed.status()).toBe(204)
	await action(page, 'Export').click()
	await expect(dialog.getByRole('alert')).toHaveText('The folder is gone. Nothing was exported. Choose another folder.')
	expect(await namesIn(page, folder)).toEqual(['IMG_0001.jpg'])
})

// spec: EDIT-008.11
test('Undo moves only the copy to the trash bin', async ({ page }) => {
	const { folder } = await openLoupe(page)
	await openExport(page)
	await action(page, 'Export').click()
	await page.locator('.undo-toast').getByRole('button', { name: 'Undo', exact: true }).click()

	await expect(page.getByText(`${COPY} moved to the trash bin`)).toBeVisible()
	expect(await namesIn(page, folder)).toEqual(['IMG_0001.jpg', 'Prints'])
	const trash = await trashLocations(page)
	expect(trash).toContain(`${folder}/${COPY}`)
	expect(trash).not.toContain(`${folder}/IMG_0001.jpg`)
})

/** Exports once and waits for the toast. */
async function exportOnce(page: Page, path: string) {
	await openExport(page)
	await action(page, 'Export').click()
	await expect(page.getByText(`Exported to ${path}`)).toBeVisible()
}

const undoButton = (page: Page) => page.locator('.undo-toast').getByRole('button', { name: 'Undo', exact: true })

// spec: EDIT-008.11
test('a server without a trash bin offers no Undo', async ({ page }) => {
	await occ(['app:disable', 'files_trashbin'])
	try {
		const { folder } = await openLoupe(page)
		await exportOnce(page, `${folder}/${COPY}`)
		await expect(undoButton(page)).toHaveCount(0)
	} finally {
		await occ(['app:enable', 'files_trashbin'])
	}
})

// spec: EDIT-008.11
test('protected originals offer no Undo', async ({ page }) => {
	await occ(['config:app:set', 'honeycomb', 'protect_originals', '--value=yes'])
	try {
		const { folder } = await openLoupe(page)
		await exportOnce(page, `${folder}/${COPY}`)
		await expect(undoButton(page)).toHaveCount(0)
	} finally {
		await occ(['config:app:delete', 'honeycomb', 'protect_originals'])
	}
})

// spec: EDIT-008.15
test('the folder tree takes the focus, marks the folder of the photo and is accessible', async ({ page }) => {
	const { folder } = await openLoupe(page)
	const dialog = await openExport(page)
	await dialog.getByRole('button', { name: 'Choose' }).click()
	const tree = dialog.getByRole('tree', { name: 'Folders' })
	await expect(tree).toBeFocused()
	await expect(tree.getByRole('treeitem', { name: new RegExp(`^${folder}`) })).toHaveAttribute('aria-selected', 'true')
	await expectAccessible(page, 'the folder tree of the export')
})

// spec: EDIT-008.15
test('a folder created in the tree takes the copy and is saved as the last one', async ({ page }) => {
	const { folder } = await openLoupe(page)
	const dialog = await openExport(page)
	await dialog.getByRole('button', { name: 'Choose' }).click()
	const tree = dialog.getByRole('tree', { name: 'Folders' })
	await dialog.getByRole('button', { name: 'New folder' }).click()
	await dialog.getByRole('group', { name: `New folder in ${folder}` }).getByRole('textbox').fill('Web')
	await page.keyboard.press('Enter')
	await expect(tree.getByRole('treeitem', { name: /^Web/ })).toHaveAttribute('aria-selected', 'true')
	await dialog.getByRole('button', { name: 'Back' }).press('Escape')
	await expect(dialog.getByRole('button', { name: 'Choose' })).toBeFocused()
	await dialog.getByRole('button', { name: 'Choose' }).click()
	await tree.getByRole('treeitem', { name: /^Web/ }).press('Escape')
	await expect(dialog.getByRole('button', { name: 'Choose' })).toBeFocused()
	await expect(dialog.locator('.export-folder__path')).toHaveText(`${folder}/Web`)
	const saved = viewStateSaved(page)
	await action(page, 'Export').click()
	await saved
	await expect(page.getByText(`Exported to ${folder}/Web/${COPY}`)).toBeVisible()
	expect(await exists(page, `${folder}/Web/${COPY}`)).toBe(true)
	expect(await lastFolder(page)).toBe(`/${folder}/Web`)
})

// spec: EDIT-008.15
test('the last export folder is offered again after a reload', async ({ page }) => {
	const { folder } = await openLoupe(page)
	await createFolder(page, `${folder}/Web`)
	await upload(page, `${folder}/Web/${COPY}`, JPEG)
	await rememberFolder(page, `/${folder}/Web`)
	await page.goto('/index.php/apps/honeycomb/')
	await openPhoto(page, folder)
	const dialog = await openExport(page)
	await expect(dialog.locator('.export-folder__path')).toHaveText(`${folder}/Web`)
	await expect(dialog.locator('.export-options__hint')).toContainText('IMG_0001-export-2.jpg')
})

test.describe('with a finger', () => {
	test.use({ viewport: PHONE, hasTouch: true })

	// spec: EDIT-008.17
	test('the dialog, its tree and a taken name fit every screen, and nothing jumps', async ({ page }) => {
		const { loupe, folder } = await openLoupe(page)
		await upload(page, `${folder}/${COPY}`, JPEG)
		await upload(page, `${folder}/${LONG_NAME}.jpg`, JPEG)
		await upload(page, `${folder}/${LONG_RAW}.NEF`, RAW)
		await expect(loupe).toBeVisible()
		await page.keyboard.press('Shift+S')
		await exportReady(page)
		const dialog = dialogOf(page)
		const box = async () => (await dialog.locator('.modal-container').boundingBox())!
		/** The elements of the dialog past the viewport; what a cut path hides is inside its own box. */
		const beyond = () => dialog.locator('.modal-container').evaluate((root) => [root, ...root.querySelectorAll('*')]
			.filter((element) => element.closest('.hidden-visually, bdi') === null && getComputedStyle(element).visibility !== 'hidden')
			.filter((element) => {
				const { width, left, right } = element.getBoundingClientRect()
				return width > 0 && (left < -0.5 || right > window.innerWidth + 0.5)
			}).map((element) => element.className.toString()))
		for (const screen of SCREENS) {
			await test.step(`${screen.width} x ${screen.height}`, async () => {
				await page.setViewportSize(screen)
				await expect(dialog.locator('.export-options__hint')).toContainText('is already there')
				const before = await box()
				expect(before.y).toBeGreaterThanOrEqual(0)
				expect(before.y + before.height).toBeLessThanOrEqual(screen.height)
				expect(await page.evaluate(() => document.scrollingElement!.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
				expect(await beyond()).toEqual([])
				expect(await touchTargetFaults(dialog.locator('.modal-container'))).toEqual([])
				await dialog.getByRole('textbox', { name: 'File name' }).fill('a/b')
				expect(await box()).toEqual(before)
				await dialog.getByRole('textbox', { name: 'File name' }).fill(LONG_NAME)
				await expect(dialog.locator('.export-options__hint')).toContainText('-2.jpg.')
				expect(await dialog.locator('.export-options__hint').evaluate((hint) => hint.scrollHeight - hint.clientHeight), 'the whole note is shown').toBeLessThanOrEqual(1)
				expect(await box()).toEqual(before)
				await dialog.getByRole('textbox', { name: 'File name' }).fill(LONG_RAW)
				await expect(dialog.locator('.export-options__hint')).toContainText('would pair with the RAW')
				expect(await dialog.locator('.export-options__hint').evaluate((hint) => hint.scrollHeight - hint.clientHeight), 'the whole reason is shown').toBeLessThanOrEqual(1)
				expect(await box()).toEqual(before)
				await dialog.getByRole('textbox', { name: 'File name' }).fill('IMG_0001-export')
				await dialog.getByRole('button', { name: 'Choose' }).click()
				await expect(dialog.getByRole('treeitem', { name: new RegExp(`^${folder}`) })).toBeVisible()
				expect(await box()).toEqual(before)
				expect(await beyond()).toEqual([])
				expect(await touchTargetFaults(dialog.locator('.dialog__actions'))).toEqual([])
				await dialog.getByRole('button', { name: 'Back' }).click()
			})
		}
	})
})
