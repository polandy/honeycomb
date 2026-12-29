// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { putSettings, resetViewState } from './cull.ts'
import { scanAndHash, showGroups } from './duplicates.ts'
import { createFolder, exists, JPEG, upload } from './files.ts'
import { deleteUser, logIn, occ, withoutSampleFiles } from './server.ts'

const PAGE = '/index.php/apps/honeycomb/duplicates'
const VIEWPORTS = [
	{ name: 'phone', width: 390, height: 844 },
	{ name: 'tablet', width: 744, height: 1133 },
	{ name: 'desktop', width: 1280, height: 800 },
]
const HISTORY = '&lt;history version=&quot;1&quot;&gt;&lt;file uuid=&quot;0123&quot; type=&quot;original&quot;/&gt;&lt;/history&gt;'
const PACKET = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:digiKam="http://www.digikam.org/ns/1.0/" digiKam:ImageHistory="${HISTORY}"/></rdf:RDF></x:xmpmeta>`

test.use({ storageState: { cookies: [], origins: [] } })
withoutSampleFiles()

/** The picture of `JPEG` as digiKam saves a version of it: the edit history in an XMP segment. */
function versionOf(jpeg: Buffer): Buffer {
	const payload = Buffer.from(`http://ns.adobe.com/xap/1.0/\0${PACKET}`)
	const head = Buffer.from([0xFF, 0xE1, 0, 0])
	head.writeUInt16BE(payload.length + 2, 2)
	return Buffer.concat([jpeg.subarray(0, 2), head, payload, jpeg.subarray(2)])
}

let user = { username: '', password: '' }
test.beforeEach(async ({ page }) => {
	user = { username: `version-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
})

test.afterEach(async ({ page }) => {
	await deleteUser(user.username, page)
})

// spec: DUPLICATES-002.21, DUPLICATES-002.23
test('keeps a digiKam version and moves only the copy of its original', async ({ page }, testInfo) => {
	for (const folder of ['Photos', 'Photos/Backup']) {
		await createFolder(page, folder, user.username)
	}
	await upload(page, 'Photos/IMG_0001_v1.jpg', versionOf(JPEG), user.username)
	await upload(page, 'Photos/IMG_0001.jpg', JPEG, user.username)
	await upload(page, 'Photos/Backup/IMG_0001.jpg', JPEG, user.username)
	await putSettings(page, { libraryRoots: ['/Photos'] })
	await page.goto(PAGE)
	await scanAndHash(page, 'Scan library')
	await page.goto(PAGE)
	await showGroups(page)
	await page.locator('[data-duplicate-open]').click()

	const version = page.getByRole('article', { name: /Photos\/IMG_0001_v1\.jpg, Version, kept$/ })
	await page.getByRole('article', { name: /Photos\/IMG_0001\.jpg/ }).getByRole('button', { name: 'Keep this one' }).click()
	for (const viewport of VIEWPORTS) {
		await page.setViewportSize({ width: viewport.width, height: viewport.height })
		await version.scrollIntoViewIfNeeded()
		await expect(version.getByText('Version, kept')).toBeVisible()
		await expect(version.getByRole('button', { name: /this/ })).toHaveCount(0)
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
		await page.screenshot({ path: testInfo.outputPath(`duplicates-version-${viewport.name}.png`), animations: 'disabled' })
	}
	await page.getByRole('button', { name: 'Move 1 copy to trash…' }).click()
	await page.getByRole('dialog').getByRole('button', { name: 'Move 1 copy to trash' }).click()

	await expect(page.locator('[data-cleanup-report]')).toContainText('Cleaned 1 group, 1 copy')
	expect(await exists(page, 'Photos/Backup/IMG_0001.jpg', user.username)).toBe(false)
	expect(await exists(page, 'Photos/IMG_0001.jpg', user.username)).toBe(true)
	expect(await exists(page, 'Photos/IMG_0001_v1.jpg', user.username)).toBe(true)
})
