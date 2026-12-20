// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, resetViewState, viewStateSaved } from './cull.ts'
import { createFolder, JPEG, RAW, upload, withCaptureTime } from './files.ts'

/** Answers every look-up with the widest chip text, so a header spec never depends on the library's other photos. */
export async function answerLookalikes(page: Page): Promise<void> {
	const found = { lead: 1, copies: null, similar: Array.from({ length: 51 }, (_, at) => ({ fileId: at + 10 })) }
	await page.route('**/apps/honeycomb/api/v1/photos/*/lookalikes*', (route) => route.fulfill({ json: found }))
}

export const NAMES = ['IMG_0001', 'IMG_0002', 'IMG_0003', 'IMG_0004', 'IMG_0005']

/** Culls a new folder of five photos (a RAW beside each named one) and opens the loupe on the first, its guide dismissed. */
export async function openFive(page: Page, times: readonly string[] = [], raws: readonly string[] = []): Promise<Locator> {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Bar ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	for (const [at, name] of NAMES.entries()) {
		await upload(page, `${folder}/${name}.jpg`, times[at] === undefined ? JPEG : withCaptureTime(JPEG, `2026:11:10 ${times[at]}`))
	}
	for (const name of raws) {
		await upload(page, `${folder}/${name}.CR3`, RAW)
	}
	await cullFolder(page, folder)
	await page.getByRole('gridcell', { name: raws.includes('IMG_0001') ? 'IMG_0001, JPG+CR3 pair' : 'IMG_0001, JPG only' }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	const saved = viewStateSaved(page)
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await saved
	await shows(loupe, 'IMG_0001')
	return loupe
}

/** Waits until the loupe shows the photo, painted, so Reject acts on it (LOUPE-002.28). */
export async function shows(loupe: Locator, name: string) {
	await expect(loupe.getByRole('heading', { name })).toBeAttached()
	await expect(loupe.locator('[data-painted]')).toBeAttached()
}
