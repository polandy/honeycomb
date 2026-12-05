// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { apiHeaders, createFolder, etagOf, exists, JPEG, upload } from './files.ts'
import { occ } from './server.ts'

const API = '/index.php/apps/honeycomb/api/v1'

test.beforeEach(() => {
	occ(['config:app:set', 'honeycomb', 'protect_originals', '--value=yes'])
})

test.afterEach(() => {
	occ(['config:app:delete', 'honeycomb', 'protect_originals'])
})

// spec: DELETE-001.23
test('protected originals refuse a trash for good and keep the photo', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Protected ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	const path = `${folder}/IMG_0001.jpg`
	const fileId = await upload(page, path, JPEG)
	const etag = await etagOf(page, path)

	const response = await page.request.post(`${API}/trash`, { data: { pictures: [[{ fileId, etag, permanent: true }]] }, headers: await apiHeaders(page) })

	expect(response.status()).toBe(403)
	expect(await response.json()).toEqual({ error: 'protected' })
	expect(await exists(page, path)).toBe(true)
	expect(await etagOf(page, path)).toBe(etag)
})
