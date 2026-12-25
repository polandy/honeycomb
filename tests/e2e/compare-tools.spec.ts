// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { cullFolder, resetViewState } from './cull.ts'
import { createFolder, JPEG, rawWithCaptureTime, upload, withCaptureTime } from './files.ts'
import { pressBarAction } from './selection-bar.ts'

const DESKTOP = { width: 1440, height: 900 }
// One scene twice: a grain patch in the top left corner, blurred in the soft photo.
const SOFT = readFileSync('tests/fixtures/images/series-soft.jpg')
const SHARP = readFileSync('tests/fixtures/images/series-sharp.jpg')

/** A sidecar with two MWG face regions, side by side in the upper half. */
const FACES = Buffer.from(`<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:mwg-rs="http://www.metadataworkinggroup.com/schemas/regions/" xmlns:stArea="http://ns.adobe.com/xmp/sType/Area#">
<mwg-rs:Regions rdf:parseType="Resource"><mwg-rs:RegionList><rdf:Bag>
<rdf:li><rdf:Description mwg-rs:Type="Face"><mwg-rs:Area stArea:x="0.7" stArea:y="0.3" stArea:w="0.1" stArea:h="0.15" stArea:unit="normalized"/></rdf:Description></rdf:li>
<rdf:li><rdf:Description mwg-rs:Type="Face"><mwg-rs:Area stArea:x="0.3" stArea:y="0.3" stArea:w="0.1" stArea:h="0.15" stArea:unit="normalized"/></rdf:Description></rdf:li>
</rdf:Bag></mwg-rs:RegionList></mwg-rs:Regions>
</rdf:Description></rdf:RDF></x:xmpmeta>`)

/** Culls a new folder of the given files and compares its first two photos from the selection bar. */
async function compare(page: Page, files: Record<string, Buffer>): Promise<ReturnType<Page['getByRole']>> {
	await page.setViewportSize(DESKTOP)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Compare tools ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	for (const [name, content] of Object.entries(files)) {
		await upload(page, `${folder}/${name}`, content)
	}
	await cullFolder(page, folder)
	await expect(page.getByRole('gridcell')).toHaveCount(2)
	await page.getByRole('button', { name: 'Select', exact: true }).click()
	await page.getByRole('gridcell', { name: /^IMG_0001/ }).click()
	await page.getByRole('gridcell', { name: /^IMG_0002/ }).click()
	await pressBarAction(page, 'Compare')
	const dialog = page.getByRole('dialog', { name: 'Compare 2 photos' })
	await expect(dialog.locator('.compare-two__name')).toHaveText(['A · IMG_0001', 'B · IMG_0002'])
	return dialog
}

/** Opens the compare's More menu, which holds the tools. */
async function openMore(page: Page, dialog: Locator): Promise<void> {
	await dialog.getByRole('button', { name: 'More', exact: true }).click()
	await expect(page.getByRole('menu')).toBeVisible()
}

/** Closes the More menu with its button again. */
async function closeMore(dialog: Locator): Promise<void> {
	await dialog.getByRole('button', { name: 'More', exact: true }).click()
	await expect(dialog.page().getByRole('menu')).toBeHidden()
}

// spec: SERIES-010.16, SERIES-010.18, SERIES-010.23
test('tints the edges with Shift F and puts the sharper hint on the sharp photo', async ({ page }) => {
	const dialog = await compare(page, {
		'IMG_0001.jpg': withCaptureTime(SOFT, '2026:11:10 10:00:00'),
		'IMG_0002.jpg': withCaptureTime(SHARP, '2026:11:10 10:00:01'),
	})

	await page.keyboard.press('Shift+F')
	await openMore(page, dialog)
	await expect(page.getByRole('menuitemcheckbox', { name: 'Peaking' })).toHaveAttribute('aria-checked', 'true')
	await closeMore(dialog)
	await expect(dialog.locator('.compare-two__peaking')).toHaveCount(2)
	await expect(dialog.locator('.compare-two__peaking').nth(1)).toBeVisible()
	await expect(dialog.locator('.compare-two__note')).toHaveCount(0)

	await openMore(page, dialog)
	await page.getByRole('menuitemcheckbox', { name: 'Sharper hint' }).click()
	const captions = dialog.locator('.compare-two__caption')
	await expect(captions.nth(1).locator('.compare-two__note')).toHaveText(/^Sharper( \+\d+ %)?$/)
	await expect(captions.nth(0).locator('.compare-two__note')).toHaveCount(0)
})

// spec: SERIES-010.19, SERIES-010.21
test('skips peaking for a small RAW-only preview and disables the jump without face regions', async ({ page }) => {
	const dialog = await compare(page, {
		'IMG_0001.NEF': rawWithCaptureTime('2026:11:10 10:00:00'),
		'IMG_0002.jpg': withCaptureTime(JPEG, '2026:11:10 10:00:01'),
	})

	await openMore(page, dialog)
	await expect(page.getByRole('menuitem', { name: 'Face ▸' })).toHaveAttribute('data-tip', 'Jump to the next face: No face regions in these photos\' XMP.')
	await expect(page.getByRole('menuitem', { name: 'Eyes ▸' })).toBeDisabled()
	await closeMore(dialog)
	await page.keyboard.press('Shift+F')

	const captions = dialog.locator('.compare-two__caption')
	await expect(captions.nth(0).locator('.compare-two__note')).toHaveText('No peaking: preview 0.2 MP')
	await expect(dialog.locator('.compare-two__peaking').nth(1)).toBeVisible()
	await expect(dialog.locator('.compare-two__peaking').nth(0)).toBeHidden()
})

// spec: SERIES-010.20, SERIES-010.21
test('jumps both photos to the faces of their XMP sidecars with J and to the eyes with Shift J', async ({ page }) => {
	const dialog = await compare(page, {
		'IMG_0001.jpg': withCaptureTime(JPEG, '2026:11:10 10:00:00'),
		'IMG_0001.jpg.xmp': FACES,
		'IMG_0002.jpg': withCaptureTime(JPEG, '2026:11:10 10:00:01'),
		'IMG_0002.jpg.xmp': FACES,
	})
	const status = dialog.locator('.compare-two__status [aria-live]')

	await openMore(page, dialog)
	await expect(page.getByRole('menuitem', { name: 'Face ▸' })).toBeEnabled()
	await closeMore(dialog)
	await page.keyboard.press('j')
	await expect(status).toHaveText(/^Face 1 of 2, in both photos \(\d+ %\)\.$/)
	await openMore(page, dialog)
	await page.getByRole('menuitem', { name: 'Face ▸' }).click()
	await expect(status).toHaveText(/^Face 2 of 2, in both photos \(\d+ %\)\.$/)
	await page.keyboard.press('Shift+J')
	await expect(status).toHaveText(/^Eyes 1 of 2, in both photos \(\d+ %\)\.$/)
})
