// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, E2E_SETTINGS, putSettings } from './cull.ts'
import { createFolder, exists, JPEG, RAW, upload, withSmallTrashBin } from './files.ts'
import { toConfirm } from './move-steps.ts'

const MOVE = '**/apps/honeycomb/api/v1/move'

/** The screens the move dialog is laid out for: two columns, the tablet's edge of them, and the phone's bottom sheet. */
const SCREENS = {
	desktop: { width: 1440, height: 900 },
	tablet: { width: 1000, height: 800 },
	phone: { width: 390, height: 844 },
}

/** Whether the element's text has the Nextcloud primary colour. */
async function inPrimary(element: Locator): Promise<boolean> {
	return element.evaluate((node) => {
		const probe = document.createElement('span')
		probe.style.color = 'var(--color-primary-element)'
		node.parentElement!.append(probe)
		const primary = getComputedStyle(probe).color
		probe.remove()
		return getComputedStyle(node).color === primary
	})
}

/** Whether the row's chips sit on one line that scrolls sideways, each at least `height` tall. */
async function oneScrollingRow(row: Locator, chips: Locator, height: number): Promise<void> {
	const boxes = await chips.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect()))
	expect(new Set(boxes.map((box) => box.top)).size).toBe(1)
	expect(Math.min(...boxes.map((box) => box.height))).toBeGreaterThanOrEqual(height)
	expect(await row.evaluate((node) => getComputedStyle(node).overflowX === 'auto' && node.scrollWidth > node.clientWidth)).toBe(true)
}

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

const JOB_CODES = ['Wedding', 'Conference-Keynote', 'Product-Launch', 'Birthday-Party', 'Annual-Report']

/** A source folder with a pair and a single and a target whose `Wedding` folder holds the single's new name. */
async function moveFixture(page: Page) {
	const id = randomUUID().slice(0, 8)
	const folder = `Dialog ${id}`
	const target = `Dialog out ${id}`
	const other = `Dialog other ${id}`
	for (const each of [folder, target, other, `${target}/Wedding`]) {
		await createFolder(page, each)
	}
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0001.NEF`, RAW)
	await upload(page, `${folder}/IMG_0002.jpg`, JPEG)
	await upload(page, `${target}/Wedding/Wedding_002_0002.jpg`, JPEG)
	await putSettings(page, { moveTemplate: '{job}/{job}_{seq:3}_{number}.{ext}', moveRecent: [`/${other}`, `/${target}`], moveJobCodes: JOB_CODES })
	return { folder, target, other }
}

/** Culls the folder and opens Move all on its two photos. */
async function openMoveAll(page: Page, folder: string): Promise<Locator> {
	await cullFolder(page, folder)
	await page.getByRole('button', { name: 'More', exact: true }).click()
	await page.getByRole('button', { name: /^Move all…/ }).click()
	return page.getByRole('dialog', { name: 'Move 2 photos' })
}

for (const [screen, viewport] of Object.entries(SCREENS)) {
	test.describe(`on a ${screen}`, () => {
		test.use({ viewport })

		// spec: MOVE-004.3, MOVE-004.4, MOVE-004.7, MOVE-004.24, MOVE-004.27, MOVE-004.30, MOVE-004.34, MOVE-004.35, MOVE-004.36, MOVE-005.5
		test('picks the target by key, enters the job code, skips a conflict and moves', async ({ page }) => {
			await page.goto('/index.php/apps/honeycomb/')
			const { folder, target, other } = await moveFixture(page)
			const dialog = await openMoveAll(page, folder)
			const current = dialog.locator('.move-steps [aria-current="step"]')
			await expect(current).toHaveText('1Destination')
			const landing = dialog.getByRole('group', { name: 'The photos will land in' })
			await expect(landing.locator('.move-landing__segment--chosen')).toHaveText([`${other}chosen`])

			await dialog.locator('.move-steps__step').first().focus()
			await page.keyboard.press('2')
			await expect(landing.locator('.move-landing__segment--chosen')).toHaveText([`${target}chosen`])
			await expect(landing.locator('.move-landing__segment--exists')).toHaveText(['Weddingexists'])
			await expect(landing.locator('.move-landing__file')).toHaveText('Wedding_001_0001.jpg')
			expect(await inPrimary(landing.locator('.move-landing__job').first())).toBe(true)
			await expect(dialog.getByRole('treeitem', { name: target })).toContainText('Target')

			const field = dialog.getByRole('textbox', { name: 'Job code' })
			await expect(field).toHaveValue('Wedding')
			const recent = dialog.getByRole('group', { name: 'Recent job codes' })
			if (screen === 'phone') {
				await oneScrollingRow(recent, recent.getByRole('button'), 44)
				const sheet = (await dialog.locator('.modal-container').boundingBox())!.height
				expect(sheet).toBeGreaterThan(viewport.height * 0.9)
				for (const button of await dialog.locator('.move-steps__step, .move-dialog__chip').all()) {
					expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44)
				}
			}
			await field.fill('')
			await field.blur()
			await expect(dialog.getByText('Enter a job code', { exact: true })).toBeVisible()
			await expect(landing.locator('.move-landing__job--missing').first()).toHaveText('{job}')
			await dialog.getByRole('button', { name: 'Next: new names' }).click()
			await expect(dialog.locator('.move-dialog__missing')).toHaveText('Enter a job code first.')
			await expect(current).toHaveText('1Destination')
			await recent.getByRole('button', { name: 'Wedding' }).click()
			await expect(field).toHaveValue('Wedding')

			await dialog.getByRole('button', { name: 'Next: new names' }).click()
			await expect(current).toHaveText('2New names')
			const presets = dialog.getByRole('radiogroup', { name: 'File names' })
			await expect(presets.getByRole('radio', { name: 'Job and sequence' })).toHaveAttribute('aria-checked', 'true')
			if (screen === 'phone') {
				await oneScrollingRow(presets, presets.getByRole('radio'), 44)
			}
			await expect(dialog.locator('.new-names__header')).toHaveText([`/${target}/Wedding2 photos · 3 files`])
			await expect(dialog.locator('.new-names__filter')).toHaveText(['All2', 'Conflicts1', 'Not moved0'])
			const clash = dialog.locator('.new-name--conflict')
			await expect(clash.getByText('a file with this name is already in Wedding')).toBeVisible()
			await clash.getByRole('radiogroup', { name: 'On conflict' }).getByRole('radio', { name: 'Skip' }).click()
			await expect(dialog.locator('.new-names__filter')).toHaveText(['All2', 'Conflicts1', 'Not moved1'])

			await dialog.getByRole('button', { name: 'Next: confirm' }).click()
			await expect(current).toHaveText('3Confirm')
			await expect(dialog.locator('.move-confirm__row').filter({ hasText: 'Conflicts' })).toContainText('1 skipped')
			await dialog.getByRole('button', { name: 'Move 2 files' }).click()

			await expect(page.getByRole('status').filter({ hasText: `Moved IMG_0001 to ${target}` })).toBeVisible()
			expect(await exists(page, `${target}/Wedding/Wedding_001_0001.jpg`)).toBe(true)
			expect(await exists(page, `${target}/Wedding/Wedding_001_0001.NEF`)).toBe(true)
			await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(1)
		})

		// spec: MOVE-004.21, MOVE-004.23
		test('asks before replacing a file for good with Cancel focused, then reports what failed', async ({ page }) => {
			await page.goto('/index.php/apps/honeycomb/')
			const { folder, target } = await moveFixture(page)
			const dialog = await openMoveAll(page, folder)
			await dialog.locator('.move-steps__step').first().focus()
			await page.keyboard.press('2')
			await dialog.getByRole('button', { name: 'Next: new names' }).click()
			await dialog.locator('.new-name--conflict').getByRole('radiogroup', { name: 'On conflict' }).getByRole('radio', { name: 'Replace' }).click()
			await dialog.getByRole('button', { name: 'Next: confirm' }).click()
			await expect(dialog.locator('.move-confirm__note')).toContainText('Replaced files stay in the Nextcloud trash bin.')

			await withSmallTrashBin(async () => {
				await dialog.getByRole('button', { name: 'Move 3 files' }).click()
				const warning = page.getByRole('dialog', { name: '1 file will be replaced permanently' })
				await expect(warning).toBeVisible()
				await expect(warning.getByRole('button', { name: 'Cancel' })).toBeFocused()
				await expect(warning.getByText(`/${target}/Wedding/Wedding_002_0002.jpg`)).toBeVisible()
				await warning.getByRole('button', { name: 'Cancel' }).click()
				const report = page.getByRole('dialog', { name: 'Move finished with errors' })
				await expect(report).toBeVisible()
				await expect(report).toContainText('IMG_0002')
				// The error toast of the partial move stays and covers the footer on a phone.
				await page.getByRole('alert').filter({ hasText: '1 failed' }).getByRole('button', { name: 'Close' }).click()
				await report.getByRole('button', { name: 'Close' }).click()
				await expect(report).toBeHidden()
			})
			expect(await exists(page, `${target}/Wedding/Wedding_002_0002.jpg`)).toBe(true)
			expect(await exists(page, `${folder}/IMG_0002.jpg`)).toBe(true)
		})

		// spec: MOVE-004.29, MOVE-004.37
		test('shows the sending view without Cancel and asks before the window closes while the move runs', async ({ page }) => {
			await page.goto('/index.php/apps/honeycomb/')
			const { folder } = await moveFixture(page)
			const dialog = await openMoveAll(page, folder)
			await dialog.locator('.move-steps__step').first().focus()
			await page.keyboard.press('2')
			let release = () => {}
			const held = new Promise<void>((resolve) => (release = resolve))
			await page.route(MOVE, async (route) => {
				await held
				await route.continue()
			})
			const dialogs: string[] = []
			page.on('dialog', (asked) => {
				dialogs.push(asked.type())
				void asked.dismiss()
			})
			await toConfirm(dialog)
			await dialog.getByRole('button', { name: 'Move 3 files' }).click()

			await expect(dialog.locator('.move-sending')).toContainText('Closing or reloading the window asks first while the move runs.')
			await expect(dialog.locator('.move-steps')).toHaveCount(0)
			await expect(dialog.getByRole('button', { name: 'Cancel' })).toHaveCount(0)
			const asked = page.waitForEvent('dialog')
			await page.close({ runBeforeUnload: true })
			await asked
			expect(dialogs).toEqual(['beforeunload'])
			release()
		})
	})
}
