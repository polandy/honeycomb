// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { expectAccessible, SCHEMES } from './a11y.ts'
import { BAR_SETTINGS, E2E_SETTINGS, openLoupe, putSettings } from './cull.ts'
import { JPEG } from './files.ts'
import { openFive, shows } from './loupe-open.ts'

const LOOKUP = '**/apps/honeycomb/api/v1/photos/*/lookalikes*'
const RUNS = '**/apps/honeycomb/api/v1/visual-hashes/runs'
/** One poll of the server runs, in ms (SERIES-011.14). */
const POLL_MS = 10_000
/** The file ids of the invented answer start here; their previews, and only theirs, are answered with a fixture photo. */
const FAKE_ID = 1_900_000_000
const FILE = { fileId: FAKE_ID, name: 'IMG_48212.JPG', size: 10, etag: 'e1', role: 'rendered' }
const COPY = { lead: FAKE_ID, folder: 'Photos/2026/Italy/Day 3', files: [FILE], width: 6000, height: 4000, captureTime: null, camera: null, export: false, flag: null, keepRaw: false, rating: 3, colourLabel: null, tags: ['Italy'], locked: false, kept: null, kind: 'trip' }
/** A long path, so the middle shortening shows on every device. */
const LONG_FOLDER = 'Photos/Backup/Phone import from the old phone/2026-08 holiday in Italy and Switzerland'
const COPIES = {
	id: 'g',
	tier: 'exact',
	status: 'clear',
	reason: null,
	keeper: 0,
	rule: 'pair',
	savedBytes: 4_000_000,
	copies: [
		COPY,
		{ ...COPY, lead: FAKE_ID + 1, folder: LONG_FOLDER, files: [{ ...FILE, fileId: FAKE_ID + 1 }], kind: 'backup' },
		{ ...COPY, lead: FAKE_ID + 2, folder: 'Photos/Selection folders/Best of Italy', files: [{ ...FILE, fileId: FAKE_ID + 2 }], kind: 'selection', locked: true },
	],
}
const PARTS = ['own', 'siblings', 'parent'] as const
/** `count` similar photos, closest first, spread over the three scope parts. */
function similar(count: number) {
	return Array.from({ length: count }, (_, at) => ({
		fileId: FAKE_ID + 10 + at,
		name: `IMG_${48213 + at}.JPG`,
		folder: ['Photos/2026/Italy/Day 3', 'Photos/2026/Italy/Day 2 with a long sibling folder name', 'Photos/2026/Italy'][at % 3],
		bits: Math.min(10, at),
		offset: at === 0 ? 3 : at * 400,
		series: at === 0,
		kind: 'trip',
		locked: false,
		done: at === 2,
		part: PARTS[at % 3],
		etag: `s${at}`,
		members: [FAKE_ID + 10 + at],
	}))
}
function answer(count: number) {
	return {
		fileId: 1,
		lead: FAKE_ID,
		copies: COPIES,
		notChecked: 0,
		similar: similar(count),
		notCompared: 145,
		unhashedFolders: ['/Photos/2026/Italy/Day 3', '/Photos/2026/Italy'],
		unreadable: 1,
		scope: { own: { folders: 1, photos: 1208 }, siblings: { folders: 11, photos: 9412 }, parent: { folders: 1, photos: 37 } },
	}
}
const SHOTS_DIR = process.env.HONEYCOMB_LOOKALIKE_SHOTS
const DEVICES = [
	{ name: 'desktop', width: 1440, height: 900, touch: false },
	{ name: 'ipad', width: 1194, height: 834, touch: true },
	{ name: 'phone-390', width: 390, height: 844, touch: true },
	{ name: 'phone-360', width: 360, height: 800, touch: true },
]
/** The smallest target under a coarse pointer, in CSS pixels. */
const TOUCH_TARGET = 44

/** Answers the look-up with `count` similar photos and the invented previews with a fixture photo. */
async function answerWith(page: Page, count: number) {
	await page.route(LOOKUP, (route) => route.fulfill({ json: answer(count) }))
	const fake = new Set([...COPIES.copies.map((copy) => copy.lead), ...similar(count).map((photo) => photo.fileId)])
	await page.route((url) => url.pathname.endsWith('/api/v1/image') && fake.has(Number(url.searchParams.get('fileId'))), (route) => route.fulfill({ body: JPEG, contentType: 'image/jpeg' }))
}

/** Opens the group by `S` once the chip has its answer. */
async function openGroup(page: Page, loupe: Locator): Promise<Locator> {
	await expect(loupe.locator('.loupe-title-row__lookalikes')).not.toHaveAttribute('aria-busy', 'true')
	await expect(loupe.locator('.loupe-title-row__lookalikes')).toHaveAccessibleName(/^Copies and similar: 2 copies/)
	await page.keyboard.press('s')
	const group = page.getByRole('dialog', { name: 'Copies and similar · IMG_0001.jpg' })
	await expect(group).toBeVisible()
	return group
}

/** The page does not scroll sideways and no element of the group reaches past the viewport. */
async function expectNoSidewaysScroll(page: Page, group: Locator) {
	const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
	expect(overflow, 'page').toBeLessThanOrEqual(0)
	const past = await group.evaluate((root) => [...root.querySelectorAll('*')]
		.filter((element) => element.getClientRects().length > 0 && element.getBoundingClientRect().right > window.innerWidth + 0.5)
		.map((element) => `${element.tagName}.${element.className}`))
	expect(past, 'elements past the viewport').toEqual([])
}

test.beforeEach(async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	await putSettings(page, BAR_SETTINGS)
})

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

for (const device of DEVICES) {
	test.describe(device.name, () => {
		test.use({ viewport: { width: device.width, height: device.height }, hasTouch: device.touch })

		// spec: LOUPE-005.6, LOUPE-005.8, LOUPE-005.9, LOUPE-005.12
		test('shows copies and similar photos with no sideways scroll, middle-shortened paths and big enough targets', async ({ page }) => {
			await answerWith(page, 6)
			const loupe = await openFive(page)
			const group = await openGroup(page, loupe)

			await expect(group.getByRole('heading', { name: 'Copies (2)' })).toBeVisible()
			await expect(group.getByRole('heading', { name: 'Similar (6)' })).toBeVisible()
			await expect(group.locator('[data-similar-card]')).toHaveCount(7)
			const path = group.locator('[data-duplicate-copy="1"] .path-text')
			const full = `${LONG_FOLDER}/IMG_48212.JPG`
			await expect(path).toHaveAttribute('title', full)
			await expect(path.locator('[data-path-full]')).toHaveText(full)
			await expect(path.locator('[data-path-shown]')).toContainText('…')
			await expect(group.locator('[data-duplicate-copy="1"]')).toHaveAccessibleName(new RegExp(full.replaceAll('/', '\\/')))
			await expect(group.locator('[data-similar-card]').nth(1)).toContainText('Almost the same · +3 s')
			await expectNoSidewaysScroll(page, group)
			const coarse = await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches)
			expect(coarse).toBe(device.touch)
			if (coarse) {
				const small = await group.locator('.lookalike-group button').evaluateAll((buttons) => buttons.filter((button) => button.getBoundingClientRect().height < 44).map((button) => button.textContent))
				expect(small, `buttons under ${TOUCH_TARGET} px`).toEqual([])
			}
			if (SHOTS_DIR !== undefined) {
				await page.screenshot({ path: `${SHOTS_DIR}/loupe-lookalike-group-${device.name}.png` })
				await group.locator('[data-lookalike-similar] h3').scrollIntoViewIfNeeded()
				await page.screenshot({ path: `${SHOTS_DIR}/loupe-lookalike-group-similar-${device.name}.png` })
			}
		})

		// spec: LOUPE-005.11
		test('renders the 24 closest of a large group, then more', async ({ page }) => {
			await answerWith(page, 60)
			const loupe = await openFive(page)
			const group = await openGroup(page, loupe)
			const cards = group.locator('[data-similar-card]')

			await expect(cards).toHaveCount(25)
			await group.getByRole('button', { name: 'Show 24 more' }).click()
			await expect(cards).toHaveCount(49)
			await group.getByRole('button', { name: 'Show 12 more' }).click()
			await expect(cards).toHaveCount(61)
			await expect(group.getByRole('button', { name: /^Show \d+ more$/ })).toHaveCount(0)
			await expectNoSidewaysScroll(page, group)
		})
	})
}

test.describe('on the desktop', () => {
	test.use({ viewport: { width: 1440, height: 900 } })

	// spec: LOUPE-005.6, LOUPE-005.12
	test('moves the focus card by card with the arrow keys and goes back to the photo on Esc and by its button', async ({ page }) => {
		await answerWith(page, 6)
		const loupe = await openFive(page)
		let group = await openGroup(page, loupe)
		const cards = group.locator('[data-similar-card]')

		await cards.first().focus()
		await page.keyboard.press('ArrowRight')
		await expect(cards.nth(1)).toBeFocused()
		await page.keyboard.press('End')
		await expect(cards.nth(6)).toBeFocused()
		await page.keyboard.press('ArrowLeft')
		await expect(cards.nth(5)).toBeFocused()
		await expect(cards.nth(5)).toHaveAttribute('tabindex', '0')
		await expect(cards.first()).toHaveAttribute('tabindex', '-1')
		await page.keyboard.press('Escape')

		await expect(group).toBeHidden()
		await shows(loupe, 'IMG_0001')
		group = await openGroup(page, loupe)
		await group.getByRole('button', { name: 'Back to the photo' }).click()
		await expect(group).toBeHidden()
		await shows(loupe, 'IMG_0001')
	})

	// spec: LOUPE-005.10
	test('narrows the cards by a scope chip with no new request and keeps it for the next group', async ({ page }) => {
		await answerWith(page, 6)
		let asked = 0
		page.on('request', (request) => {
			if (request.url().includes('/lookalikes')) {
				asked += 1
			}
		})
		const loupe = await openFive(page)
		let group = await openGroup(page, loupe)
		const before = asked
		const siblings = group.getByRole('button', { name: 'Sibling folders (11 · 9,412)' })

		await expect(siblings).toHaveAttribute('aria-pressed', 'true')
		await siblings.click()
		await expect(siblings).toHaveAttribute('aria-pressed', 'false')
		await expect(group.getByRole('heading', { name: 'Similar (4)' })).toBeVisible()
		await expect(group.locator('[data-similar-card]')).toHaveCount(5)
		expect(asked).toBe(before)
		expect(await page.evaluate(() => localStorage.getItem('honeycomb.lookalikeScope'))).toBe('own,parent')
		await page.keyboard.press('Escape')
		await expect(group).toBeHidden()
		group = await openGroup(page, loupe)

		await expect(group.getByRole('button', { name: 'Sibling folders (11 · 9,412)' })).toHaveAttribute('aria-pressed', 'false')
	})

	// spec: LOUPE-005.26, SERIES-011.20
	test('queues the server hash run from Compare them and the count drops once it is done', async ({ page }) => {
		await page.clock.install()
		await answerWith(page, 2)
		let queued: unknown = null
		await page.route(LOOKUP, (route) => route.fulfill({ json: { ...answer(2), notCompared: queued === null ? 145 : 0 } }))
		await page.route(RUNS, async (route) => {
			const paths: string[] = route.request().method() === 'POST' ? route.request().postDataJSON().paths : []
			queued = paths.length > 0 ? paths : queued
			const run = (path: string, status: string) => ({ path, status, found: 1, hashed: 1, failed: 0, listed: true, reason: null, failedPaths: [], updatedAt: 1 })
			await route.fulfill({ json: { runs: (queued as string[] | null ?? []).map((path) => run(path, route.request().method() === 'POST' ? 'pending' : 'done')) } })
		})
		const loupe = await openFive(page)
		const group = await openGroup(page, loupe)
		await expect(group.locator('[data-lookalike-compare]')).toContainText('145 photos not compared yet.')

		if (SHOTS_DIR !== undefined) {
			await page.screenshot({ path: `${SHOTS_DIR}/loupe-lookalike-compare-button.png` })
		}
		await group.getByRole('button', { name: 'Compare them' }).click()

		await expect(group.locator('[data-lookalike-compare]')).toContainText('Comparing 145 photos on the server.')
		if (SHOTS_DIR !== undefined) {
			await page.screenshot({ path: `${SHOTS_DIR}/loupe-lookalike-compare-running.png` })
		}
		expect(queued).toEqual(['/Photos/2026/Italy/Day 3', '/Photos/2026/Italy'])
		await page.clock.fastForward(POLL_MS)
		await expect(group.locator('[data-lookalike-compare]')).toHaveCount(0)
	})

	// spec: LOUPE-005.27
	test('says so when the run cannot be queued and keeps Compare them', async ({ page }) => {
		await answerWith(page, 2)
		await page.route(RUNS, (route) => route.fulfill({ status: 500, json: { message: 'no' } }))
		const loupe = await openFive(page)
		const group = await openGroup(page, loupe)

		await group.getByRole('button', { name: 'Compare them' }).click()

		await expect(group.getByRole('alert')).toHaveText('Could not start the comparison. Try again.')
		await expect(group.getByRole('button', { name: 'Compare them' })).toBeEnabled()
	})

	for (const scheme of SCHEMES) {
		// spec: LOUPE-005.8, LOUPE-005.9
		test(`finds no accessibility fault in the group, in the ${scheme} theme`, async ({ page }) => {
			await page.emulateMedia({ colorScheme: scheme })
			await answerWith(page, 6)
			await putSettings(page, E2E_SETTINGS)
			const loupe = await openLoupe(page)
			await expect(loupe.locator('.loupe-title-row__lookalikes')).toHaveText('2 copies · 6 similar')
			await page.keyboard.press('s')
			const group = page.getByRole('dialog', { name: /^Copies and similar · / })
			await expect(group.getByRole('heading', { name: 'Similar (6)' })).toBeVisible()

			await expectAccessible(page, `copies and similar group, ${scheme}`)
		})
	}
})
