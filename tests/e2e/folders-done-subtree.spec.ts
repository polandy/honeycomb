// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { expectAccessible, SCHEMES } from './a11y.ts'
import { E2E_SETTINGS, putSettings } from './cull.ts'
import { expectTouchTargets } from './touch-targets.ts'

const ROOT = '/Library'
const DONE = { by: 'e2e', at: 1_800_000_000, photos: 3 }
const VIEWPORTS = [
	{ name: 'a phone', width: 390, height: 844, touch: true },
	{ name: 'a desktop', width: 1440, height: 900, touch: false },
]

/** A rateable row of the stubbed list. */
function folder(fileId: number, name: string, fields: object) {
	return { fileId, root: ROOT, path: `${ROOT}/${name}`, photos: 3, bytes: 3_000_000, rawBytes: 0, picked: 1, rejected: 0, undecided: 2, unflagged: 2, bursts: 0, oldest: 1_600_000_000, newest: 1_600_000_100, lastActivity: null, previews: [], shotDays: [], permissions: 31, done: null, ...fields }
}

// A flat open row beside an open row with subfolders.
const FOLDERS = [
	folder(9101, 'Open', {}),
	folder(9102, 'Trip/Day 1', {}),
	folder(9103, 'Trip/Day 2', {}),
]

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

for (const viewport of VIEWPORTS) {
	test.describe(`on ${viewport.name}`, () => {
		test.use({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: viewport.touch })

		// spec: FOLDERS-009.29, FOLDERS-008.2
		test('offers a quiet Mark all done left of Cull in an open row with subfolders, as Mark done in a flat one', async ({ page }, testInfo) => {
			const writes: string[] = []
			await page.route('**/apps/honeycomb/api/v1/library/folders?**', (route) => route.fulfill({ json: { folders: FOLDERS, nextCursor: null, withoutPhotos: 0, scanning: null } }))
			await page.route('**/apps/honeycomb/api/v1/library/done', (route) => {
				const body = route.request().postDataJSON() as { folders: { fileId: number }[] }
				writes.push(`${route.request().method()} ${body.folders.map(({ fileId }) => fileId).join(',')}`)
				return route.fulfill({ json: { done: body.folders.map(({ fileId }) => ({ fileId, done: DONE })), skipped: [] } })
			})
			await page.goto('/index.php/apps/honeycomb/')
			// The settings write needs the page's request token; the reload reads the roots.
			await putSettings(page, { libraryRoots: [ROOT] })
			await page.reload()
			const list = page.locator('.folders-screen')
			const trip = list.getByRole('article', { name: 'Trip' })
			const open = list.getByRole('article', { name: 'Open' })
			await expect(trip).toBeVisible()

			const labels = (row: typeof trip) => row.locator('.folder-row__actions button').evaluateAll((each) => each.map((button) => button.getAttribute('aria-label')))
			expect(await labels(open)).toEqual(['Mark done: Open', 'Cull Open', 'More for Open'])
			expect(await labels(trip)).toEqual(['Mark all done: Trip', 'Cull Trip', 'More for Trip', 'Open Trip'])
			const cullRights = await list.locator('.folder-row__cull').evaluateAll((each) => each.map((button) => Math.round(button.getBoundingClientRect().right)))
			expect(new Set(cullRights).size).toBe(1)
			const cut = await list.locator('.folder-row__actions .button-vue__text').evaluateAll((each) => each.filter((text) => text.scrollWidth > text.clientWidth).map((text) => text.textContent))
			expect(cut).toEqual([])
			const sizeLefts = await list.locator('.folder-row__size').evaluateAll((each) => each.map((size) => Math.round(size.getBoundingClientRect().left)))
			expect(sizeLefts, 'the size bars line up').toEqual(sizeLefts.map(() => sizeLefts[0]))
			if (viewport.touch) {
				await expectTouchTargets(trip.locator('.folder-row__actions'), 'open row with subfolders on a phone')
			}
			for (const scheme of SCHEMES) {
				await page.emulateMedia({ colorScheme: scheme })
				await expectAccessible(page, `open row with subfolders on ${viewport.name}, ${scheme}`)
				await trip.screenshot({ path: testInfo.outputPath(`folders-mark-all-row-${scheme}.png`) })
			}

			await trip.getByRole('button', { name: 'Mark all done: Trip' }).click()

			await expect(page.getByRole('status').filter({ hasText: 'Marked 2 folders done' })).toBeVisible()
			expect(writes).toEqual(['PUT 9102,9103'])
			await expect(trip.getByRole('button', { name: 'Mark all done: Trip' })).toBeHidden()
		})
	})
}
