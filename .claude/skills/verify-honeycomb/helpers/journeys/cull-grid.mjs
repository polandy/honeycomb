// Journey cull-grid: a new user chooses a library root, culls a folder into the grid, rejects a photo, sees it in Browse and deletes it library-wide.
import { expect } from '@playwright/test'
import { JPEG, logIn, RAW, run, shot, step, webdav } from './lib.mjs'

const id = Date.now().toString(36)
const user = { username: `verify-${id}`, password: `honeycomb-verify-${id}-password` }
const folder = `Verify ${id}`

await run(async (page) => {
	await logIn(page, user)
	const dav = await webdav(page, user.username)
	await dav.mkcol(folder)
	for (const [name, data] of [['IMG_0001.jpg', JPEG], ['IMG_0001.NEF', RAW], ['IMG_0002.jpg', JPEG]]) {
		await dav.put(`${folder}/${name}`, data)
	}
	step(`uploaded ${folder}: IMG_0001.jpg + IMG_0001.NEF + IMG_0002.jpg over WebDAV`)

	await page.goto('/index.php/apps/honeycomb/')
	await page.getByRole('heading', { name: 'Where is your library?' }).waitFor()
	await shot(page, '01-app-first-open.png')
	// A first-time user has no library root: choose the uploaded folder as the root.
	await page.getByRole('treeitem', { name: folder }).click()
	await page.getByRole('button', { name: 'Add as root' }).click()
	await page.getByRole('button', { name: 'Show folders' }).click()
	step(`chose ${folder} as the library root and pressed Show folders`)
	await page.getByText('2 of 2 photos open').waitFor()
	await shot(page, '02-folders-screen.png')

	await page.getByRole('button', { name: 'Cull this folder' }).click()
	const grid = page.getByRole('grid', { name: 'Photos' })
	await grid.getByRole('gridcell', { name: 'IMG_0001' }).waitFor()
	await grid.getByRole('gridcell', { name: 'IMG_0002, JPG only' }).waitFor()
	await expect(grid.getByRole('gridcell')).toHaveCount(2)
	await page.getByText('0 of 2 photos decided').waitFor()
	await shot(page, '03-grid-two-tiles.png')
	step('grid shows tile IMG_0001 (pair) and IMG_0002 (JPG only), 2 tiles, 0 of 2 photos decided')

	await page.getByRole('button', { name: 'Select', exact: true }).click()
	await grid.getByRole('gridcell', { name: 'IMG_0002, JPG only' }).click()
	const saved = page.waitForResponse((r) => r.url().endsWith('/api/v1/flags') && r.request().method() === 'PUT')
	await page.getByRole('button', { name: 'Reject', exact: true }).click()
	if (!(await saved).ok()) {
		throw new Error('the reject was not saved')
	}
	// The first XMP sidecar write explains digiKam's two settings, once per user.
	await page.getByRole('dialog', { name: 'digiKam needs two settings' }).getByRole('button', { name: 'Got it' }).click()
	await page.getByText('Rejected IMG_0002. Rejected photos are hidden; show them with the Rejected filter.').waitFor()
	await page.getByRole('button', { name: 'Done', exact: true }).click()
	await page.getByText(/^1 of 2 photos decided/).waitFor()
	// GRID-002.14: the rejected tile stays in place, dimmed, until the page reloads.
	await expect(grid.getByRole('gridcell')).toHaveCount(2)
	await page.reload()
	await grid.getByRole('gridcell', { name: 'IMG_0001' }).waitFor()
	await expect(grid.getByRole('gridcell')).toHaveCount(1)
	step('selected IMG_0002, pressed Reject, Got it on the digiKam note, Done; after a reload Cull hides it, 1 of 2 photos decided')

	await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Browse', exact: true }).click()
	await grid.getByRole('gridcell', { name: 'IMG_0002, JPG only' }).waitFor()
	await expect(grid.getByRole('gridcell')).toHaveCount(2)
	await page.getByText('2 photos · 1 decided').waitFor()
	await shot(page, '04-browse.png')
	step('pressed Browse in the navigation: both tiles, the rejected one too, count line 2 photos · 1 decided')

	await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Folders', exact: true }).click()
	const list = page.locator('.folders-screen')
	await list.getByText(/^1 rejected photo · about .+ in 1 folder$/).waitFor()
	await list.getByRole('button', { name: 'Delete rejected…' }).click()
	const dialog = page.getByRole('dialog', { name: 'Delete rejected photos' })
	await dialog.getByRole('button', { name: 'Continue' }).click()
	await dialog.getByRole('button', { name: 'IMG_0002.jpg', exact: true }).waitFor()
	await shot(page, '05-rejects-review.png')
	await dialog.getByRole('button', { name: 'Continue: delete 1' }).click()
	await dialog.getByRole('button', { name: 'Move 2 files to trash' }).click()
	await dialog.waitFor({ state: 'hidden' })
	await page.getByRole('button', { name: /^Moved 1 photo to trash/ }).click()
	const panel = page.getByRole('dialog', { name: 'Moved to trash' })
	await panel.getByRole('button', { name: 'Restore 1' }).waitFor()
	await shot(page, '06-rejects-deleted.png')
	await panel.getByRole('button', { name: 'Close' }).click()
	await panel.waitFor({ state: 'hidden' })
	step('Folders: Delete rejected…, reviewed IMG_0002.jpg, the dialog closed at the start, the job strip ended at Moved 1 photo to trash, its panel offered Restore 1 and Close')

	if (await dav.exists(`${folder}/IMG_0002.jpg`) || await dav.exists(`${folder}/IMG_0002.jpg.xmp`) || !(await dav.exists(`${folder}/IMG_0001.NEF`))) {
		throw new Error('WebDAV after the delete: IMG_0002.jpg and its sidecar should be gone and the pair kept')
	}
	step('WebDAV: IMG_0002.jpg and its sidecar are gone from the folder, the IMG_0001 pair is still there')
	return { user: user.username, folder }
})
