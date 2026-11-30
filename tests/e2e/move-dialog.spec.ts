// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, E2E_SETTINGS, putSettings } from './cull.ts'
import { createFolder, exists, JPEG, RAW, upload } from './files.ts'

/** The screens the move dialog is laid out for: two columns, the tablet's edge of them, and the phone's bottom sheet. */
const SCREENS = {
	desktop: { width: 1440, height: 900 },
	tablet: { width: 1000, height: 800 },
	phone: { width: 390, height: 844 },
}

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

for (const [screen, viewport] of Object.entries(SCREENS)) {
	test.describe(`on a ${screen}`, () => {
		test.use({ viewport })

		// spec: MOVE-004.4, MOVE-004.24, MOVE-004.25, MOVE-004.26, MOVE-004.27, MOVE-005.5
		test('moves by a preset with the job code and the original number, skipping a conflict', async ({ page }) => {
			await page.goto('/index.php/apps/honeycomb/')
			const id = randomUUID().slice(0, 8)
			const folder = `Dialog ${id}`
			const target = `Dialog out ${id}`
			await createFolder(page, folder)
			await createFolder(page, target)
			await createFolder(page, `${target}/Wedding`)
			await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
			await upload(page, `${folder}/IMG_0001.NEF`, RAW)
			await upload(page, `${folder}/IMG_0002.jpg`, JPEG)
			await upload(page, `${target}/Wedding/Wedding_002_0002.jpg`, JPEG)
			await putSettings(page, { moveJobCodes: ['Wedding'] })

			await cullFolder(page, folder)
			await page.getByRole('button', { name: 'More', exact: true }).click()
			await page.getByRole('button', { name: /^Move all…/ }).click()
			const dialog = page.getByRole('dialog', { name: 'Move 2 photos' })
			const field = dialog.getByRole('textbox', { name: 'Job code' })
			await expect(field).toHaveValue('Wedding')
			const presets = dialog.getByRole('radiogroup', { name: 'Name template' })
			await expect(presets.getByRole('radio', { name: 'By day and job' })).toHaveAttribute('aria-checked', 'true')
			const job = dialog.locator('.move-template__job').first()
			await expect(job).toHaveText('Wedding')
			expect(await job.evaluate((node) => {
				const probe = document.createElement('span')
				probe.style.color = 'var(--color-primary-element)'
				node.parentElement!.append(probe)
				const primary = getComputedStyle(probe).color
				probe.remove()
				return getComputedStyle(node).color === primary
			})).toBe(true)
			if (screen === 'phone') {
				const chips = await presets.getByRole('radio').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect()))
				expect(new Set(chips.map((chip) => chip.top)).size).toBe(1)
				expect(Math.min(...chips.map((chip) => chip.height))).toBeGreaterThanOrEqual(44)
				expect(await presets.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true)
			}

			await field.fill('')
			await expect(dialog.getByText('Enter a job code', { exact: true })).toBeVisible()
			await expect(dialog.locator('.move-template__job--missing').first()).toHaveText('{job}')
			await expect(dialog.getByRole('button', { name: /^Move/ }).last()).toBeDisabled()
			await dialog.getByRole('group', { name: 'Recent job codes' }).getByRole('button', { name: 'Wedding' }).click()
			await expect(field).toHaveValue('Wedding')

			await presets.getByRole('radio', { name: 'Job and number' }).click()
			await expect(dialog.locator('.move-template__example')).toHaveText('Wedding/Wedding_001_0001.jpg')
			await presets.getByRole('radio', { name: 'Custom' }).click()
			await expect(dialog.getByRole('textbox', { name: 'Custom name template' })).toHaveValue('{job}/{job}_{seq:3}_{number}.{ext}')
			const preview = dialog.locator('.move-template__preview li')
			await expect(preview).toHaveCount(2)
			await expect(preview.first()).toContainText('Wedding/Wedding_001_0001.NEF')
			await presets.getByRole('radio', { name: 'Job and number' }).click()

			await dialog.getByRole('button', { name: 'Browse…' }).click()
			const browse = page.getByRole('dialog', { name: 'Choose the target folder' })
			await browse.getByRole('treeitem', { name: target }).click()
			await expect(browse.getByText('Target', { exact: true })).toBeVisible()
			await expect(browse.getByText(/inside/)).toHaveCount(0)
			await expect(browse.locator('.move-picker__lands')).toHaveText(`First photo lands in /${target}/Wedding/Wedding_001_0001.jpg`)
			await expect(browse.getByRole('button', { name: 'New folder' })).toHaveCount(0)
			await browse.getByRole('button', { name: `Choose ${target}` }).click()

			await expect(dialog.locator('.new-names__header')).toHaveText([`/${target}/Wedding2 photos · 3 files`])
			await expect(dialog.locator('.new-names__filter')).toHaveText(['All2', 'Conflicts1', 'Not moved0'])
			const clash = dialog.locator('.new-name--conflict')
			await expect(clash.getByText('a file with this name is already in Wedding')).toBeVisible()
			await clash.getByRole('radiogroup', { name: 'On conflict' }).getByRole('radio', { name: 'Skip' }).click()
			await expect(dialog.locator('.new-names__filter')).toHaveText(['All2', 'Conflicts1', 'Not moved1'])
			await dialog.getByRole('button', { name: 'Move 2 files' }).click()

			await expect(page.getByRole('status').filter({ hasText: `Moved IMG_0001 to ${target}` })).toBeVisible()
			expect(await exists(page, `${target}/Wedding/Wedding_001_0001.jpg`)).toBe(true)
			expect(await exists(page, `${target}/Wedding/Wedding_001_0001.NEF`)).toBe(true)
			await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(1)
		})
	})
}
