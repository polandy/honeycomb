// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page, Route } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, E2E_SETTINGS, putSettings } from './cull.ts'
import { createFolder, JPEG, pickLabel, upload } from './files.ts'

const TRASH = '**/apps/honeycomb/api/v1/trash'
/** Photo names: the first run sends 1, 2 and 4 photos at once (3 in flight), so a larger set keeps some unsent. */
const names = (count: number) => Array.from({ length: count }, (_, index) => `IMG_${String(index + 1).padStart(4, '0')}`)

type Wire = { pictures: { fileId: number }[][] }
type Held = { route: Route, wire: Wire, answer: (result?: string) => Promise<void> }

type Server = { held: Held[], arrived: (count: number) => Promise<void>, answered: { requests: number, photos: number } }

/** Holds each trash request until the test answers it per photo; nothing is really trashed. `arrived(n)` settles when the n-th request is held. */
async function fakeServer(page: Page): Promise<Server> {
	const held: Held[] = []
	const waiting: { count: number, resolve: () => void }[] = []
	await page.route(TRASH, (route) => {
		const wire = route.request().postDataJSON() as Wire
		held.push({
			route,
			wire,
			answer: (result = 'trashed') => route.fulfill({ json: { pictures: wire.pictures.map((files) => files.map(({ fileId }) => ({ fileId, result }))) } }),
		})
		waiting.filter(({ count }) => count <= held.length).forEach(({ resolve }) => resolve())
		return Promise.resolve()
	})
	return {
		held,
		answered: { requests: 0, photos: 0 },
		arrived: (count) => new Promise((resolve) => (held.length >= count ? resolve() : waiting.push({ count, resolve }))),
	}
}

/** Answers each request as it arrives until `photos` photos are answered in all. */
async function answerUntil({ held, arrived, answered }: Server, photos: number): Promise<void> {
	while (answered.photos < photos) {
		await arrived(answered.requests + 1)
		const request = held[answered.requests]!
		await request.answer()
		answered.requests++
		answered.photos += request.wire.pictures.length
	}
}

/** Rejected photos, opened up to the confirm of their delete summary. */
async function openSummary(page: Page, count = 4): Promise<void> {
	await page.goto('/index.php/apps/honeycomb/')
	await putSettings(page, { ...E2E_SETTINGS, writeFlagsToXmp: false })
	const folder = `Run ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	for (const name of names(count)) {
		await upload(page, `${folder}/${name}.jpg`, JPEG)
		await upload(page, `${folder}/${name}.jpg.xmp`, pickLabel(1))
	}
	await cullFolder(page, folder)
	await page.getByRole('button', { name: /^Review rejects/ }).first().click()
	await page.getByRole('dialog', { name: 'Review rejects' }).getByRole('button', { name: `Continue: delete ${count}` }).click()
}

const confirm = (page: Page, count = 4) => page.getByRole('dialog', { name: `Delete ${count} photos` }).getByRole('button', { name: /^Move \d+ files to trash$/ }).click()
const run = (page: Page, count = 4) => page.getByRole('dialog', { name: `Moving ${count} photos to trash` })

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

for (const [name, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 800 }]] as const) {
	test.describe(name, () => {
		test.use({ viewport })

		// spec: DELETE-002.13, DELETE-002.45, DELETE-002.42
		test('shows 0 of 4 at once, counts as answers arrive and ends with Open trash bin', async ({ page }) => {
			const server = await fakeServer(page)
			await openSummary(page)
			await confirm(page)

			await expect(run(page)).toContainText('Moving 0 of 4 photos to trash…')
			await expect(run(page).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
			await answerUntil(server, 1)
			await expect(run(page)).toContainText('Moving 1 of 4 photos to trash…')
			await expect(run(page).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
			await answerUntil(server, 4)
			await expect(page.getByRole('status').filter({ hasText: 'Moved 4 photos' })).toBeVisible()
			await expect(page.getByRole('button', { name: 'Open trash bin' })).toBeVisible()
			await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0)
		})

		// spec: DELETE-002.43, DELETE-002.34
		test('keeps working in the background as a job and still guards the tab', async ({ page }) => {
			const { arrived } = await fakeServer(page)
			await openSummary(page)
			await confirm(page)
			await arrived(1)

			await run(page).getByRole('button', { name: 'Run in background' }).click()
			await expect(run(page)).toBeHidden()
			const asked = page.waitForEvent('dialog')
			page.on('dialog', (dialog) => void dialog.dismiss())
			await page.evaluate(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
			await page.close({ runBeforeUnload: true })
			expect((await asked).type()).toBe('beforeunload')
		})

		// spec: DELETE-002.44
		test('stops after the photo in progress and offers the remaining photos', async ({ page }) => {
			const server = await fakeServer(page)
			await openSummary(page, 8)
			await confirm(page, 8)
			await server.arrived(3)

			await run(page, 8).getByRole('button', { name: 'Stop' }).click()
			await expect(run(page, 8)).toContainText('Stopping after the photo in progress')
			await answerUntil(server, 7)
			await expect(page.getByRole('dialog', { name: 'Stopped after 7 of 8' })).toBeVisible()
			await expect(page.getByRole('button', { name: 'Move the remaining 1' })).toBeVisible()
			expect(server.held).toHaveLength(3)
		})

		// spec: DELETE-002.46
		test('reports a partial failure with the counts and a retry', async ({ page }) => {
			const server = await fakeServer(page)
			await openSummary(page)
			await confirm(page)
			await answerUntil(server, 1)
			await server.arrived(3)
			await server.held[1]!.route.abort()
			await server.held[2]!.answer()

			const report = page.getByRole('dialog', { name: 'Deletion finished with errors' })
			await expect(report).toBeVisible()
			await expect(report).toContainText('failed')
			await expect(report.getByRole('button', { name: 'Try failed files again' })).toBeVisible()
		})
	})
}
