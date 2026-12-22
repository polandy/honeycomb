// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, resetViewState } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'

const UPRIGHT = 'matrix(1, 0, 0, 1, 0, 0)'

/** The loupe's image as the page renders it: its transform and the box it takes on the page after the turn. */
async function renderedShape(page: Page) {
	const image = page.getByRole('dialog', { name: 'Loupe' }).getByRole('img', { name: 'IMG_0001' })
	const transform = await image.evaluate((element) => getComputedStyle(element).transform)
	const box = (await image.boundingBox())!
	return { transform, tall: box.height > box.width }
}

/** Opens IMG_0001 of the folder in the loupe with the guide dismissed. */
async function openFirst(page: Page, folder: string) {
	await cullFolder(page, folder)
	await page.getByRole('gridcell', { name: 'IMG_0001, JPG only' }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await expect(loupe.getByRole('img', { name: 'IMG_0001' })).toHaveJSProperty('complete', true)
	return loupe
}

// spec: LOUPE-004.1, LOUPE-004.5
test('rotates the shown photo by a key and the menu, stores it in the sidecar and shows it turned after a reload', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Rotate ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	const loupe = await openFirst(page, folder)
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	expect(await renderedShape(page)).toEqual({ transform: UPRIGHT, tall: false })

	await page.keyboard.press('.')

	await expect(loupe.getByRole('img', { name: 'IMG_0001' })).toHaveCSS('transform', 'matrix(0, 1, -1, 0, 0, 0)')
	await expect(loupe.locator('.save-state')).toHaveAttribute('data-settled', 'true')
	// The write is answered and the sidecar it created is not in the listing: the photo must stay turned.
	expect(await renderedShape(page)).toEqual({ transform: 'matrix(0, 1, -1, 0, 0, 0)', tall: true })

	await page.reload()
	const reloaded = await openFirst(page, folder)
	await expect(reloaded.getByRole('img', { name: 'IMG_0001' })).toHaveCSS('transform', 'matrix(0, 1, -1, 0, 0, 0)')
	expect((await renderedShape(page)).tall).toBe(true)

	await reloaded.getByRole('button', { name: 'More' }).click()
	await page.getByRole('menuitem', { name: 'Rotate left' }).click()
	await expect(reloaded.getByRole('img', { name: 'IMG_0001' })).toHaveCSS('transform', UPRIGHT)
	expect((await renderedShape(page)).tall).toBe(false)
})
