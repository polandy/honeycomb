// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { BAR_SETTINGS, cullFolder, E2E_SETTINGS, putSettings } from './cull.ts'
import { createFolder, flagsOf, JPEG, upload } from './files.ts'
import { openFive } from './loupe-open.ts'

const LOOKUP = '**/apps/honeycomb/api/v1/photos/*/lookalikes*'
const FLAGS = '**/apps/honeycomb/api/v1/flags'
/** The file ids of invented photos start here; their previews are answered with a fixture photo. */
const FAKE_ID = 1_900_000_000
const SHOTS_DIR = process.env.HONEYCOMB_LOOKALIKE_SHOTS
const DEVICES = [
	{ name: 'desktop', width: 1440, height: 900, touch: false },
	{ name: 'ipad', width: 1194, height: 834, touch: true },
	{ name: 'phone-390', width: 390, height: 844, touch: true },
	{ name: 'phone-360', width: 360, height: 800, touch: true },
]
/** The smallest target under a coarse pointer, in CSS pixels. */
const TOUCH_TARGET = 44

interface Similar { fileId: number, name: string, folder: string, locked?: boolean, part?: 'own' | 'siblings' | 'parent' }

/** The look-up answer with `photos` as its similar photos, no copies. */
function answer(photos: readonly Similar[]) {
	return {
		fileId: 1,
		lead: 1,
		copies: null,
		notChecked: 0,
		similar: photos.map((photo, at) => ({ bits: 3 + at, offset: 4, series: false, kind: photo.locked === true ? 'selection' : 'trip', locked: photo.locked ?? false, done: false, part: photo.part ?? 'siblings', etag: `e${at}`, members: [photo.fileId], ...photo })),
		notCompared: 0,
		unreadable: 0,
		scope: { own: { folders: 1, photos: 5 }, siblings: { folders: 1, photos: 1 }, parent: { folders: 1, photos: 0 } },
	}
}

/** Answers the look-up with `photos` and the invented previews with a fixture photo. */
async function answerWith(page: Page, photos: readonly Similar[]) {
	await page.route(LOOKUP, (route) => route.fulfill({ json: answer(photos) }))
	await page.route((url) => url.pathname.endsWith('/api/v1/image') && Number(url.searchParams.get('fileId')) >= FAKE_ID, (route) => route.fulfill({ body: JPEG, contentType: 'image/jpeg' }))
}

/** Opens the group by `S` once the chip has its answer, and waits for the flags to be read. */
async function openGroup(page: Page, loupe: Locator): Promise<Locator> {
	await expect(loupe.locator('.loupe-title-row__lookalikes')).not.toHaveAttribute('aria-busy', 'true')
	await expect(loupe.locator('.loupe-title-row__lookalikes')).toHaveAccessibleName(/similar photo/)
	await page.keyboard.press('s')
	const group = page.getByRole('dialog', { name: 'Copies and similar · IMG_0001.jpg' })
	await expect(group).toBeVisible()
	await expect(group.locator('.lookalike-card__flags button').first()).toBeEnabled()
	return group
}

const card = (group: Locator, fileId: number) => group.locator(`[data-similar-card="${fileId}"]`)

/** A sibling folder of the cull's with one photo; its name and the photo's file id. */
async function siblingPhoto(page: Page): Promise<{ folder: string, fileId: number }> {
	const folder = `Sibling ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	return { folder, fileId: await upload(page, `${folder}/IMG_9001.jpg`, JPEG) }
}

test.beforeEach(async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	await putSettings(page, BAR_SETTINGS)
})

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

// spec: LOUPE-005.13, LOUPE-005.15
test('rejects a photo in a sibling folder, undoes it, and the folder shows the reject once opened', async ({ page }) => {
	const sibling = await siblingPhoto(page)
	await answerWith(page, [{ fileId: sibling.fileId, name: 'IMG_9001.jpg', folder: sibling.folder }])
	const loupe = await openFive(page)
	const group = await openGroup(page, loupe)
	const photo = card(group, sibling.fileId)

	let saved = page.waitForResponse((response) => response.url().endsWith('/api/v1/flags') && response.request().method() === 'PUT')
	await photo.getByRole('button', { name: 'Reject' }).click()
	await expect(photo).toContainText('Rejected')
	await expect(photo.getByRole('button', { name: 'Reject' })).toHaveAttribute('aria-pressed', 'true')
	await saved
	await expect(page.locator('.undo-toast').getByText('Rejected IMG_9001.jpg')).toBeVisible()
	expect(await flagsOf(page, sibling.folder)).toEqual({ IMG_9001: 'rejected' })

	saved = page.waitForResponse((response) => response.url().endsWith('/api/v1/flags') && response.request().method() === 'PUT')
	await page.keyboard.press('Control+z')
	await saved
	await expect(photo).not.toContainText('Rejected')
	expect(await flagsOf(page, sibling.folder)).toEqual({ IMG_9001: 'unflagged' })

	saved = page.waitForResponse((response) => response.url().endsWith('/api/v1/flags') && response.request().method() === 'PUT')
	await photo.getByRole('button', { name: 'Reject' }).click()
	await saved
	await cullFolder(page, sibling.folder)

	await expect(page.getByRole('group', { name: 'Flag' }).getByRole('button', { name: 'Rejected 1' })).toBeVisible()
	await page.getByRole('group', { name: 'Flag' }).getByRole('button', { name: 'Rejected 1' }).click()
	await expect(page.getByRole('gridcell', { name: /^IMG_9001.*Rejected/ })).toBeVisible()
})

// spec: LOUPE-005.14, LOUPE-005.16
test('picks one and rejects the rest in one step, leaving a locked selection photo out', async ({ page }) => {
	const sibling = await siblingPhoto(page)
	const other = await upload(page, `${sibling.folder}/IMG_9002.jpg`, JPEG)
	const locked = FAKE_ID + 1
	await answerWith(page, [
		{ fileId: sibling.fileId, name: 'IMG_9001.jpg', folder: sibling.folder },
		{ fileId: other, name: 'IMG_9002.jpg', folder: sibling.folder },
		{ fileId: locked, name: 'IMG_9003.jpg', folder: 'Selection folders/Best of', locked: true, part: 'parent' },
	])
	const saves: string[] = []
	page.on('request', (request) => {
		if (request.url().endsWith('/api/v1/flags') && request.method() === 'PUT') {
			saves.push(request.postData() ?? '')
		}
	})
	const loupe = await openFive(page)
	const group = await openGroup(page, loupe)

	await expect(card(group, locked).getByRole('button')).toHaveCount(0)
	await card(group, locked).focus()
	await page.keyboard.press('x')
	await page.keyboard.press('Shift+P')
	await card(group, sibling.fileId).focus()
	const saved = page.waitForResponse((response) => response.url().endsWith('/api/v1/flags') && response.request().method() === 'PUT')
	await page.keyboard.press('Shift+P')
	await saved

	await expect(card(group, sibling.fileId)).toContainText('Picked')
	await expect(card(group, other)).toContainText('Rejected')
	await expect(card(group, locked)).not.toContainText(/Picked|Rejected/)
	expect(saves).toHaveLength(1)
	expect(saves[0]).not.toContain(String(locked))
	expect(await flagsOf(page, sibling.folder)).toEqual({ IMG_9001: 'picked', IMG_9002: 'rejected' })
})

// spec: LOUPE-005.17
test('puts the card back with an error toast when the flags cannot be saved', async ({ page }) => {
	const sibling = await siblingPhoto(page)
	await answerWith(page, [{ fileId: sibling.fileId, name: 'IMG_9001.jpg', folder: sibling.folder }])
	await page.route(FLAGS, (route) => (route.request().method() === 'PUT' ? route.fulfill({ status: 500, json: { message: 'Internal error' } }) : route.fallback()))
	const loupe = await openFive(page)
	const group = await openGroup(page, loupe)
	const photo = card(group, sibling.fileId)

	await photo.getByRole('button', { name: 'Reject' }).click()

	await expect(page.locator('.undo-toast').getByText('Could not save the flags. They were put back.')).toBeVisible()
	await expect(photo).not.toContainText('Rejected')
	await expect(photo.getByRole('button', { name: 'Reject' })).toHaveAttribute('aria-pressed', 'false')
	await page.unroute(FLAGS)
	expect(await flagsOf(page, sibling.folder)).toEqual({ IMG_9001: null })
})

for (const device of DEVICES) {
	test.describe(device.name, () => {
		test.use({ viewport: { width: device.width, height: device.height }, hasTouch: device.touch })

		// spec: LOUPE-005.13
		test('keeps the flag buttons on the cards with no sideways scroll, big enough targets and no shift after a flag', async ({ page }) => {
			await answerWith(page, Array.from({ length: 4 }, (_, at) => ({ fileId: FAKE_ID + 10 + at, name: `IMG_with_a_long_name_${at}.JPG`, folder: 'Photos/2026/Italy/Day 2 with a long sibling folder name' })))
			const loupe = await openFive(page)
			const group = await openGroup(page, loupe)

			await expect(group.locator('.lookalike-card__flags button')).toHaveCount(8)
			await expect(group.getByRole('button', { name: 'Reject the other 4' })).toBeVisible()
			const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
			expect(overflow, 'page').toBeLessThanOrEqual(0)
			const past = await group.evaluate((root) => [...root.querySelectorAll('*')]
				.filter((element) => element.getClientRects().length > 0 && element.getBoundingClientRect().right > window.innerWidth + 0.5)
				.map((element) => `${element.tagName}.${element.className}`))
			expect(past, 'elements past the viewport').toEqual([])
			if (device.touch) {
				const heights = await group.locator('.lookalike-card__flags button').evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().height))
				expect(Math.min(...heights)).toBeGreaterThanOrEqual(TOUCH_TARGET)
			}
			await page.route(FLAGS, (route) => route.fulfill({ json: { saved: [FAKE_ID + 11], skipped: [] } }))
			const reject = card(group, FAKE_ID + 11).getByRole('button', { name: 'Reject' })
			const rest = group.locator('.lookalike-group__rest button')
			const neighbour = card(group, FAKE_ID + 10).getByRole('button', { name: 'Reject' })
			/** Where the controls sit, scrolled to the flagged card first so the click scrolls nothing. */
			const places = async () => ({ reject: (await reject.boundingBox())!.y, rest: (await rest.boundingBox())!.y, neighbour: (await neighbour.boundingBox())!.y })
			await reject.scrollIntoViewIfNeeded()
			const before = await places()
			await reject.click()
			await expect(card(group, FAKE_ID + 11)).toContainText('Rejected')
			await expect(group.getByRole('button', { name: 'Reject the other 3' })).toBeVisible()
			expect(await places(), 'no control moves after a flag').toEqual(before)
			if (SHOTS_DIR !== undefined) {
				await card(group, FAKE_ID + 11).scrollIntoViewIfNeeded()
				await page.screenshot({ path: `${SHOTS_DIR}/loupe-lookalike-flags-${device.name}.png` })
			}
		})
	})
}
