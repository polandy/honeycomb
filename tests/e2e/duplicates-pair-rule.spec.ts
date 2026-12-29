// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { E2E_SETTINGS, putSettings, resetViewState } from './cull.ts'
import { scanAndHash } from './duplicates.ts'
import { createFolder, JPEG, upload, withCaptureTime } from './files.ts'
import { addUser, deleteUser, logIn, occ, requestsAnswered, withoutSampleFiles } from './server.ts'
import { expectTouchTargets } from './touch-targets.ts'

const APP = '/index.php/apps/honeycomb/'
const PAGE = '/index.php/apps/honeycomb/duplicates'
const PAIRS = /\/apps\/honeycomb\/api\/v1\/duplicates\/folders\?/
const RULE = /\/apps\/honeycomb\/api\/v1\/duplicates\/folders\/rule/
const PREVIEW = /\/apps\/honeycomb\/api\/v1\/duplicates\/folders\/preview\?/
const VIEWPORTS = { 'desktop-1280x800': { width: 1280, height: 800 }, 'tablet-1194x834': { width: 1194, height: 834 }, 'tablet-768x1024': { width: 768, height: 1024 }, 'phone-390x844': { width: 390, height: 844 }, 'phone-360x800': { width: 360, height: 800 } }
const TRIP = 'Photos/2020/2020-08 Gardasee'
const BACKUP = 'Photos/Backup'

const side = (folderId: number, path: string, kind: string) => ({ folderId, path, kind, overridden: false, pictures: 420, copies: 412, bytes: 4100, coverage: 98 })
const PAIR = { id: '501-502', groups: 412, copies: 824, bytes: 8_000_000_000, savedBytes: 3_900_000_000, tiers: { exact: 400, same: 12 }, decide: 10, check: 4, moreFolders: 0, state: 'no-rule', keep: null, a: side(501, TRIP, 'trip'), b: side(502, 'Photos/Handy-Backup 2020/DCIM/Camera', 'backup') }
const PREVIEW_ANSWER = { groups: 412, follow: 398, decide: 10, check: 4, reasons: { 'flags-disagree': 10, 'other-larger': 4 }, merge: { ratings: 37, tagSets: 12, flags: 5, labels: 0, keepRaw: 0 } }

const fieldset = (page: Page) => page.getByRole('group', { name: 'Rule for this pair' })
const preview = (page: Page) => page.locator('[data-pair-rule-preview]')
const noSidewaysScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)

/** Answers the pair list with one pair, the rule with `ruleStatus` and the preview, and opens the pair. */
async function openMockedPair(page: Page, ruleStatus = 200): Promise<string[]> {
	const saved: string[] = []
	await page.route(PAIRS, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ pairs: [PAIR], total: 1 }) }))
	await page.route(RULE, async (route) => {
		saved.push(route.request().postData() ?? '')
		await route.fulfill({ status: ruleStatus, contentType: 'application/json', body: ruleStatus === 200 ? route.request().postData() ?? '{}' : '{"error":"internal"}' })
	})
	await page.route(PREVIEW, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PREVIEW_ANSWER) }))
	await page.goto(APP)
	await putSettings(page, { libraryRoots: ['/Photos'] })
	await page.goto(PAGE)
	await page.locator('[data-folder-pair]').click()
	await expect(fieldset(page)).toBeVisible()
	return saved
}

withoutSampleFiles()

test.describe('with a mocked pair', () => {
	test.afterEach(async ({ page }) => {
		await putSettings(page, E2E_SETTINGS)
	})

	for (const [device, viewport] of Object.entries(VIEWPORTS)) {
		test.describe(device, () => {
			test.use({ viewport, hasTouch: true })

			// spec: DUPLICATES-007.10, DUPLICATES-007.11
			test('picks a rule by keyboard and shows its preview numbers', async ({ page }, testInfo) => {
				const saved = await openMockedPair(page)
				await expect(preview(page)).toHaveText('Pick a rule to see what it would do. Nothing changes until you review.')

				await fieldset(page).getByRole('radio', { name: 'Decide per group' }).focus()
				await page.keyboard.press('ArrowUp')
				await expect(fieldset(page).getByRole('radio', { name: 'Keep the copies in Camera' })).toBeChecked()
				await expect(preview(page)).toContainText('398 follow the rule · 10 decide · 4 check')
				await expect(preview(page)).toContainText('The merge writes into the keepers: 37 ratings, 12 tag sets, 5 flags.')
				await expect(preview(page)).toContainText('These counts can be incomplete or wrong: they hold only what honeycomb has read so far.')
				await expect(preview(page)).toHaveAttribute('aria-live', 'polite')
				expect(JSON.parse(saved[0]!)).toEqual({ a: TRIP, b: PAIR.b.path, keep: PAIR.b.path })
				await expect(page.getByRole('tooltip')).toHaveText('Keep the copies in Camera')

				const second = page.waitForRequest((request) => RULE.test(request.url()) && request.method() === 'PUT')
				await page.keyboard.press('ArrowUp')
				await expect(fieldset(page).getByRole('radio', { name: /^Keep the copies in 2020-08 Gardasee/ })).toBeChecked()
				expect(JSON.parse((await second).postData() ?? '{}')).toEqual({ a: TRIP, b: PAIR.b.path, keep: TRIP })
				expect(await noSidewaysScroll(page)).toBe(true)
				expect(await fieldset(page).evaluate((rule) => [rule, ...rule.querySelectorAll('*')].filter((element) => element.getBoundingClientRect().right > window.innerWidth).length)).toBe(0)
				await expectTouchTargets(fieldset(page), device)
				await fieldset(page).scrollIntoViewIfNeeded()
				await page.screenshot({ path: testInfo.outputPath(`duplicates-pair-rule-${device}.png`), animations: 'disabled' })
			})
		})
	}

	// spec: DUPLICATES-007.11
	test('names the choice under the pointer in its tooltip', async ({ page }) => {
		await openMockedPair(page)

		await fieldset(page).getByText('Decide per group', { exact: true }).hover()
		await expect(page.getByRole('tooltip')).toHaveText('Decide per group')
		await fieldset(page).getByText('Keep the copies in Camera', { exact: true }).hover()
		await expect(page.getByRole('tooltip')).toHaveText('Keep the copies in Camera')
	})

	// spec: DUPLICATES-007.12
	test('keeps the stored rule and says a save failed', async ({ page }) => {
		await openMockedPair(page, 500)

		await fieldset(page).getByRole('radio', { name: 'Keep the copies in Camera' }).click()
		await expect(page.getByText('Could not save the rule. Try again.')).toBeVisible()
		await expect(fieldset(page).getByRole('radio', { name: 'Decide per group' })).toBeChecked()
		await expect(fieldset(page).getByRole('radio', { name: 'Keep the copies in Camera' })).not.toBeChecked()
		await page.getByRole('tab', { name: 'By folder' }).click()
		await expect(page.locator('[data-folder-pair]')).toContainText('No rule yet')
	})
})

test.describe('against the server', () => {
	test.use({ storageState: { cookies: [], origins: [] } })

	let user = { username: '', password: '' }
	test.beforeEach(async ({ page }) => {
		user = { username: `rule-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
		await addUser(user)
		await logIn(page, user)
		await page.goto(APP)
		await resetViewState(page)
		for (const folder of ['Photos', 'Photos/2020', TRIP, BACKUP]) {
			await createFolder(page, folder, user.username)
		}
		for (const [name, time] of [['IMG_0001.jpg', '2026:11:10 10:00:00'], ['IMG_0002.jpg', '2026:11:11 10:00:00']] as const) {
			for (const folder of [TRIP, BACKUP]) {
				await upload(page, `${folder}/${name}`, withCaptureTime(JPEG, time), user.username)
			}
		}
		await putSettings(page, { libraryRoots: ['/Photos'] })
		await page.goto(PAGE)
		await scanAndHash(page, 'Scan library')
	})

	test.afterEach(async ({ page }) => {
		await requestsAnswered(page)
		await occ(['config:app:delete', 'honeycomb', 'protect_originals'])
		await deleteUser(user.username, page)
	})

	// spec: DUPLICATES-007.7, DUPLICATES-007.10, DUPLICATES-007.11
	test('saves a rule, previews it from the server and keeps the copies of its folder', async ({ page }) => {
		await page.goto(PAGE)
		await page.locator('[data-folder-pair]').click()

		await fieldset(page).getByRole('radio', { name: 'Decide per group' }).focus()
		await page.keyboard.press('ArrowUp')
		await expect(preview(page)).toContainText('2 follow the rule · 0 decide · 0 check')
		await expect(page.locator('[data-duplicate-group]').filter({ hasText: 'is in the folder your rule keeps' })).toHaveCount(2)
		await page.getByRole('tab', { name: 'By folder' }).click()
		await expect(page.locator('[data-folder-pair]')).toContainText('Rule: keep Backup')

		await page.goto(PAGE)
		await page.locator('[data-folder-pair]').click()
		await expect(fieldset(page).getByRole('radio', { name: 'Keep the copies in Backup' })).toBeChecked()
		await fieldset(page).getByRole('radio', { name: 'Keep the copies in Backup' }).focus()
		await page.keyboard.press('ArrowDown')
		await expect(preview(page)).toHaveText('Pick a rule to see what it would do. Nothing changes until you review.')
	})

	// spec: DUPLICATES-007.13
	test('saves a rule while the admin protects the originals', async ({ page }) => {
		await occ(['config:app:set', 'honeycomb', 'protect_originals', '--value=yes'])
		await page.goto(PAGE)
		await page.locator('[data-folder-pair]').click()

		await expect(page.getByText('Removing is switched off by your admin')).toBeVisible()
		await fieldset(page).getByRole('radio', { name: /^Keep the copies in 2020-08 Gardasee/ }).check()
		await expect(preview(page)).toContainText('2 follow the rule')
		await page.getByRole('tab', { name: 'By folder' }).click()
		await expect(page.locator('[data-folder-pair]')).toContainText('Rule: keep 2020-08 Gardasee')
	})
})
