// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { expectAccessible, SCHEMES } from './a11y.ts'
import { E2E_SETTINGS, putSettings } from './cull.ts'
import { expectTouchTargets } from './touch-targets.ts'

// The *Mark done* toast's lifetime (src/folders/folder-done.ts), a little under and a little over.
const BEFORE_UNDO_MS = 7500
const PAST_UNDO_MS = 1000
const PAUSE_AHEAD_MS = 1000
const ROOT = '/Library'
const DONE = { by: 'e2e', at: 1_800_000_000, photos: 3 }

/** A rateable row of the stubbed list. */
function folder(fileId: number, name: string, fields: object) {
	return { fileId, root: ROOT, path: `${ROOT}/${name}`, photos: 3, bytes: 3_000_000, rawBytes: 0, picked: 3, rejected: 0, undecided: 0, unflagged: 0, bursts: 0, oldest: 1_600_000_000, newest: 1_600_000_100, lastActivity: null, previews: [], shotDays: [], permissions: 31, done: null, ...fields }
}

const FOLDERS = [
	folder(9001, 'Complete', {}),
	folder(9002, 'Grown', { photos: 12, picked: 10, undecided: 2, unflagged: 2, done: { ...DONE, photos: 10 } }),
	folder(9003, 'Open', { picked: 1, undecided: 2, unflagged: 2 }),
]

/** Stubs the list and the done endpoints; records the done writes as `METHOD fileId`, a `PUT` answered once `answer` resolves, with 500 when `fail`. */
async function stubLibrary(page: Page, answer: Promise<void> = Promise.resolve(), fail = false): Promise<string[]> {
	const writes: string[] = []
	await page.route('**/apps/honeycomb/api/v1/library/folders?**', (route) => route.fulfill({ json: { folders: FOLDERS, nextCursor: null, withoutPhotos: 0, scanning: null } }))
	await page.route('**/apps/honeycomb/api/v1/library/folders/*/done', async (route) => {
		const fileId = Number(route.request().url().split('/').at(-2))
		writes.push(`${route.request().method()} ${fileId}`)
		if (route.request().method() !== 'PUT') {
			return route.fulfill({ status: 204 })
		}
		await answer
		return fail ? route.fulfill({ status: 500 }) : route.fulfill({ json: { fileId, done: DONE } })
	})
	return writes
}

/** Opens the app on the stubbed list below `ROOT`, its clock installed. */
async function openList(page: Page) {
	await page.clock.install()
	await page.goto('/index.php/apps/honeycomb/')
	// The settings write needs the page's request token; the reload reads the roots.
	await putSettings(page, { libraryRoots: [ROOT] })
	await page.reload()
	const list = page.locator('.folders-screen')
	await expect(list.getByRole('article', { name: 'Complete' })).toBeVisible()
	return list
}

// A phone has a coarse pointer, which gives the controls their touch size.
test.use({ hasTouch: true })

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

// spec: FOLDERS-008.1, FOLDERS-008.3, FOLDERS-008.7
test('marks a complete folder done with a toast that offers Undo for 8 s', async ({ page }, testInfo) => {
	const writes = await stubLibrary(page)
	const list = await openList(page)
	// A running clock lets a loaded host spend the toast's 8 s before Undo is clicked; paused, only runFor moves it.
	const pageNow = await page.evaluate(() => performance.timeOrigin + performance.now())
	await page.clock.pauseAt(pageNow + PAUSE_AHEAD_MS)
	const grown = list.getByRole('article', { name: 'Grown' })
	await expect(grown).toContainText('2 new')
	await expect(grown.getByRole('button', { name: 'Cull new in Grown' })).toBeVisible()
	await grown.screenshot({ path: testInfo.outputPath('folders-new-badge.png') })

	await list.getByRole('button', { name: 'Mark done: Complete' }).click()
	const toast = page.getByRole('status').filter({ hasText: 'Marked Complete done' })
	await expect(toast).toBeVisible()
	expect(writes).toEqual(['PUT 9001'])
	await toast.screenshot({ path: testInfo.outputPath('folders-done-toast.png') })
	await page.clock.runFor(BEFORE_UNDO_MS)
	await expect(toast).toBeVisible()
	const undone = page.waitForResponse((response) => response.url().endsWith('/9001/done') && response.request().method() === 'DELETE')
	await toast.getByRole('button', { name: 'Undo' }).click()

	await undone
	expect(writes).toEqual(['PUT 9001', 'DELETE 9001'])
	await expect(list.getByRole('button', { name: 'More for Complete' })).toBeFocused()
	await list.getByRole('button', { name: 'Mark done: Complete' }).click()
	await expect(toast).toBeVisible()
	await page.clock.runFor(BEFORE_UNDO_MS + PAST_UNDO_MS)
	await expect(toast).toBeHidden()
})

// spec: FOLDERS-008.10
test('opens the row\'s menu with Mark done as an accessible, touch-sized bottom sheet on a phone', async ({ page }, testInfo) => {
	await stubLibrary(page)
	await page.setViewportSize({ width: 390, height: 844 })
	const list = await openList(page)
	expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true)

	await list.getByRole('button', { name: 'More for Open' }).click()

	const menu = page.getByRole('dialog', { name: 'Open' })
	await expect(menu.getByRole('button', { name: 'Mark done' })).toBeVisible()
	for (const scheme of SCHEMES) {
		await page.emulateMedia({ colorScheme: scheme })
		await expectAccessible(page, `folder menu on a phone, ${scheme}`)
	}
	await expectTouchTargets(menu, 'folder menu on a phone')
	await page.screenshot({ path: testInfo.outputPath('folders-menu-phone.png') })
})

// spec: FOLDERS-008.2, FOLDERS-008.3
test('marks an open folder done from its row with the undecided photos in the toast, and Undo opens it again', async ({ page }, testInfo) => {
	const writes = await stubLibrary(page)
	const list = await openList(page)
	const open = list.getByRole('article', { name: 'Open' })
	await open.screenshot({ path: testInfo.outputPath('folders-mark-done-row-desktop.png') })

	await open.getByRole('button', { name: 'Mark done: Open' }).click()
	const toast = page.getByRole('status').filter({ hasText: 'Marked Open done with 2 photos undecided' })
	await expect(toast).toBeVisible()
	await expect(open.getByRole('button', { name: 'Mark done: Open' })).toBeHidden()
	await expect(open.getByRole('button', { name: 'Cull Open' })).toBeHidden()
	await toast.screenshot({ path: testInfo.outputPath('folders-mark-done-row-toast.png') })
	const undone = page.waitForResponse((response) => response.url().endsWith('/9003/done') && response.request().method() === 'DELETE')
	await toast.getByRole('button', { name: 'Undo' }).click()

	await undone
	expect(writes).toEqual(['PUT 9003', 'DELETE 9003'])
	await expect(open.getByRole('button', { name: 'Mark done: Open' })).toBeVisible()
	await expect(open.getByRole('button', { name: 'Cull Open' })).toBeVisible()
})

// spec: FOLDERS-008.23
test('shows the row\'s Mark done busy while a slow server writes, Cull still there', async ({ page }, testInfo) => {
	let release: () => void = () => undefined
	const writes = await stubLibrary(page, new Promise((resolve) => {
		release = resolve
	}))
	const list = await openList(page)
	const open = list.getByRole('article', { name: 'Open' })
	const mark = open.getByRole('button', { name: 'Mark done: Open' })

	await mark.click()
	await expect(mark).toHaveAttribute('aria-busy', 'true')
	await expect(mark).toHaveText('Marking…')
	// aria-disabled fails Playwright's enabled check, so the second press is dispatched.
	await mark.dispatchEvent('click')
	await expect(open.getByRole('button', { name: 'Cull Open' })).toBeEnabled()
	await open.screenshot({ path: testInfo.outputPath('folders-mark-done-row-busy.png') })
	release()

	await expect(page.getByRole('status').filter({ hasText: 'Marked Open done with 2 photos undecided' })).toBeVisible()
	expect(writes).toEqual(['PUT 9003'])
})

// spec: FOLDERS-008.6
test('keeps the row open and shows the error toast when marking it done from the row fails', async ({ page }) => {
	await stubLibrary(page, Promise.resolve(), true)
	const list = await openList(page)
	const open = list.getByRole('article', { name: 'Open' })

	await open.getByRole('button', { name: 'Mark done: Open' }).click()

	await expect(page.getByText('Could not mark Open done.')).toBeVisible()
	await expect(open.getByRole('button', { name: 'Mark done: Open' })).not.toHaveAttribute('aria-busy')
	await expect(open.getByRole('button', { name: 'Cull Open' })).toBeVisible()
})

// spec: FOLDERS-008.2
test('shows Mark done · Cull · More in an open row on a phone, touch-sized and accessible', async ({ page }, testInfo) => {
	await stubLibrary(page)
	await page.setViewportSize({ width: 390, height: 844 })
	const list = await openList(page)
	const open = list.getByRole('article', { name: 'Open' })

	const names = await open.locator('.folder-row__actions button').evaluateAll((each) => each.map((button) => button.getAttribute('aria-label')))
	expect(names).toEqual(['Mark done: Open', 'Cull Open', 'More for Open'])
	await expectTouchTargets(open.locator('.folder-row__actions'), 'open folder row on a phone')
	for (const scheme of SCHEMES) {
		await page.emulateMedia({ colorScheme: scheme })
		await expectAccessible(page, `folder rows with Mark done on a phone, ${scheme}`)
		await page.screenshot({ path: testInfo.outputPath(`folders-mark-done-row-phone-${scheme}.png`) })
	}
})
