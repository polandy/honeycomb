// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { putSettings, resetViewState } from './cull.ts'
import { apiHeaders } from './files.ts'
import { rejectsRunEnded } from './run-ends.ts'
import { containerShell, deleteUser, logIn, occ, withoutSampleFiles } from './server.ts'

const API = '/index.php/apps/honeycomb/api/v1'
const ROOT = '/Library'
/** Below `Library/Trip`, two levels deep; each holds one RAW + JPEG + XMP sidecar and some lone JPEGs. */
const FOLDERS = ['Trip/Day 1', 'Trip/Day 2/Morning', 'Trip/Day 3']
const PAIR = ['IMG_0001.cr3', 'IMG_0001.jpg', 'IMG_0001.cr3.xmp']
/** Lone JPEGs make the pictures that fill a second server chunk without the files of more pairs. */
const LONE = ['IMG_0002.jpg', 'IMG_0003.jpg', 'IMG_0004.jpg']
const SIDECAR = '<x:xmpmeta xmlns:x="adobe:ns:meta/"/>'
const PICTURES = 1 + FOLDERS.length * (1 + LONE.length)

test.use({ storageState: { cookies: [], origins: [] } })
withoutSampleFiles()

let user = { username: '', password: '' }
test.beforeEach(async ({ page }) => {
	user = { username: `tree-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user, '/index.php/apps/honeycomb/')
	await resetViewState(page)
})

test.afterEach(async ({ page }) => {
	await deleteUser(user.username, page)
})

/** Each folder of the tree, the root first, with the files it holds itself. */
const TREE: [string, string[]][] = [['Library', ['Top.jpg']], ['Library/Trip', []], ...FOLDERS.map((folder): [string, string[]] => [`Library/${folder}`, [...PAIR, ...LONE]])]
const PATHS = TREE.flatMap(([folder, names]) => names.map((name) => `${folder}/${name}`))

/** Writes the tree into the user's files in the container, so seeding it costs none of the case's requests, and rejects every photo. */
async function rejectedTree(page: Page) {
	const writes = PATHS.map((path) => path.endsWith('.xmp') ? `printf '%s' '${SIDECAR}' > '${path}'` : `printf '%s' '${path}' > '${path}'`)
	containerShell(['set -e', `mkdir -p /var/www/html/data/${user.username}/files && cd /var/www/html/data/${user.username}/files`, ...TREE.map(([folder]) => `mkdir -p '${folder}'`), ...writes].join('\n'))
	occ(['files:scan', user.username])
	const headers = await apiHeaders(page)
	const fileIds: number[] = []
	for (const [folder] of TREE) {
		const listing = await page.request.get(`${API}/entries`, { params: { path: `/${folder}` }, headers })
		const { entries } = await listing.json() as { entries: { fileId: number, path: string }[] }
		fileIds.push(...entries.filter(({ path }) => !path.endsWith('.xmp')).map(({ fileId }) => fileId))
	}
	expect(fileIds).toHaveLength(PATHS.filter((path) => !path.endsWith('.xmp')).length)
	const saved = await page.request.put(`${API}/flags`, { data: { flags: fileIds.map((fileId) => ({ fileId, flag: 'rejected', keepRaw: false })) }, headers })
	expect(saved.status()).toBe(200)
}

/** The original locations of the user's trash bin entries. */
async function trashed(page: Page): Promise<string[]> {
	const trash = await page.request.fetch(`/remote.php/dav/trashbin/${user.username}/trash`, {
		method: 'PROPFIND',
		headers: await apiHeaders(page, { Depth: '1' }),
		data: '<d:propfind xmlns:d="DAV:" xmlns:nc="http://nextcloud.org/ns"><d:prop><nc:trashbin-original-location/></d:prop></d:propfind>',
	})
	return [...(await trash.text()).matchAll(/<nc:trashbin-original-location>([^<]+)<\/nc:trashbin-original-location>/g)].map(([, path]) => path!).sort()
}

// spec: DELETE-005.11, DELETE-005.44
test('a delete of rejected RAW+JPEG pairs in nested folders moves every file to the trash bin', async ({ page }) => {
	await rejectedTree(page)

	await putSettings(page, { libraryRoots: [ROOT] })
	await page.goto('/index.php/apps/honeycomb/')
	const list = page.locator('.folders-screen')
	await list.getByRole('button', { name: 'Delete rejected…' }).click()
	const dialog = page.getByRole('dialog', { name: 'Delete rejected photos' })
	await dialog.getByRole('button', { name: 'Continue' }).click()
	await dialog.getByRole('button', { name: `Continue: delete ${PICTURES}` }).click()
	const ended = rejectsRunEnded(page)
	await dialog.getByRole('button', { name: `Move ${PATHS.length} files to trash` }).click()

	await ended
	await expect(page.getByRole('button', { name: new RegExp(`^Moved ${PICTURES} photos to trash\\.`) })).toBeVisible()
	expect(await trashed(page)).toEqual([...PATHS].sort())
})
