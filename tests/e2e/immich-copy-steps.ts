// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { apiHeaders } from './files.ts'
import { ALICE, openFamily, openFamilyNarrow, tile } from './immich-grid.ts'

export const PHONE = { width: 412, height: 915 }
/** The stub's original of an upload: the thumbnail fixture with its index appended (`tests/e2e/upstream/immich.php`). */
const THUMBNAIL = readFileSync(new URL('../fixtures/images/landscape-600x400.jpg', import.meta.url))
export const FOLDER = 'Photos/2026/11_November/Zoo'
/** The new names of uploads 1, 5 and 6 under By month and event, the event Zoo. */
export const NAMES = ['20261118-174512_Zoo_0001.jpg', '20261118-174112_Zoo_0005.jpg', '20261118-174012_Zoo_0006.jpg']

/** Selects uploads 1, 5 and 6 and opens the move to Nextcloud on them. */
export async function openCopy(page: Page, narrow: boolean): Promise<Locator> {
	await (narrow ? openFamilyNarrow(page) : openFamily(page))
	await selectTiles(page, [1, 5, 6])
	await page.getByRole('button', { name: 'Move to Nextcloud…' }).click()
	const dialog = page.getByRole('dialog', { name: 'Move 3 photos to Nextcloud' })
	await expect(dialog.getByRole('radio', { name: 'By month and event' })).toHaveAttribute('aria-checked', 'true')
	return dialog
}

/** Starts selection mode with exactly the uploads of the numbers selected. */
export async function selectTiles(page: Page, numbers: readonly number[]): Promise<void> {
	await page.keyboard.press('Control+a')
	await page.keyboard.press('Control+d')
	for (const n of numbers) {
		await tile(page, n).click()
	}
	await expect(page.getByRole('main')).toContainText(`${numbers.length} selected`)
}

/** Names the event, checks the target and starts the copy of the three photos. */
export async function copyThree(page: Page, dialog: Locator): Promise<Locator> {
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
export async function aliceFile(page: Page, path: string): Promise<Buffer | null> {
	const response = await page.request.get(`/remote.php/dav/files/${ALICE.username}/${path}`, { headers: await apiHeaders(page) })
	return response.ok() ? await response.body() : null
}

/** The names of the hidden parts in a folder of Alice's files; the folder must exist. */
export async function partsIn(page: Page, folder: string): Promise<string[]> {
	const response = await page.request.fetch(`/remote.php/dav/files/${ALICE.username}/${folder}`, { method: 'PROPFIND', headers: { ...await apiHeaders(page), Depth: '1' } })
	expect(response.status()).toBe(207)
	return [...(await response.text()).matchAll(/<d:href>([^<]*\.honeycomb-part)<\/d:href>/g)].map((match) => match[1] ?? '')
}

/** Replaces a file in Alice's files with the bytes, as an edit in Nextcloud would. */
export async function replaceAliceFile(page: Page, path: string, bytes: Buffer): Promise<void> {
	const response = await page.request.put(`/remote.php/dav/files/${ALICE.username}/${path}`, { headers: await apiHeaders(page), data: bytes })
	expect(response.status(), await response.text()).toBe(204)
}

/** The stub's original of the upload at the index. */
export function original(index: number): Buffer {
	return Buffer.concat([THUMBNAIL, Buffer.from(`E2E${String(index).padStart(4, '0')}`)])
}
