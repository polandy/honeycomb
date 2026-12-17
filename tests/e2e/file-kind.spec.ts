// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { SCHEMES } from './a11y.ts'
import { contrast, style } from './contrast.ts'
import { cullFolder, resetViewState } from './cull.ts'
import { createFolder, JPEG, RAW, upload } from './files.ts'

// WCAG 1.4.3: text needs 4.5:1 against what it stands on.
const MIN_TEXT_CONTRAST = 4.5
const PHONE = { width: 412, height: 915 }
/** Where a run keeps screenshots for the PR, when asked. */
const SHOTS_DIR = process.env.HONEYCOMB_FILE_KIND_SHOTS
/** Each tile's chip as its slot texts and states, by the tile's name. */
const CHIPS = [
	['IMG_0001, JPG+CR3 pair', [['RAW', 'raw'], ['JPG', 'rendered']]],
	['IMG_0002, NEF only', [['RAW', 'raw'], ['JPG', 'missing']]],
	['IMG_0003, JPG only', [['RAW', 'missing'], ['JPG', 'rendered']]],
] as const
/** The slots' colours, fixed in every theme (GRID-001.33). */
const SLOT_COLOURS = { raw: 'rgb(27, 27, 27)', rendered: 'rgb(255, 255, 255)', missing: 'rgb(240, 240, 240)' }

/** Culls a folder with a pair, a RAW only and a JPEG only. */
async function cullKinds(page: Page): Promise<Locator> {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Kinds ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0001.CR3`, RAW)
	await upload(page, `${folder}/IMG_0002.NEF`, RAW)
	await upload(page, `${folder}/IMG_0003.jpg`, JPEG)
	await cullFolder(page, folder)
	return page.getByRole('grid', { name: 'Photos' })
}

/** Each slot of the chip as its text and state. */
function slotsOf(chip: Locator): Promise<string[][]> {
	return chip.locator('.file-kind-chip__slot').evaluateAll((slots) => slots.map((slot) => [slot.getAttribute('data-slot')!, [...slot.classList].find((name) => name.startsWith('file-kind-chip__slot--'))!.replace('file-kind-chip__slot--', '')]))
}

/** Saves a screenshot for the PR description when `HONEYCOMB_FILE_KIND_SHOTS` names a folder. */
async function shoot(page: Page, name: string): Promise<void> {
	if (SHOTS_DIR !== undefined) {
		await page.screenshot({ path: `${SHOTS_DIR}/${name}.png` })
	}
}

for (const scheme of SCHEMES) {
	test.describe(`in the ${scheme} theme`, () => {
		test.use({ colorScheme: scheme })

		// spec: GRID-001.4
		// spec: GRID-001.33
		test('shows each tile\'s file kind chip in fixed colours that read', async ({ page }) => {
			const grid = await cullKinds(page)

			for (const [name, slots] of CHIPS) {
				const chip = grid.getByRole('gridcell', { name }).locator('.photo-tile__kind')
				await expect(chip).toBeVisible()
				expect(await slotsOf(chip), name).toEqual(slots)
				for (const [at, [, state]] of slots.entries()) {
					const slot = chip.locator('.file-kind-chip__slot').nth(at)
					const background = await style(slot, 'backgroundColor')
					expect(background, `${name}: ${state}`).toBe(SLOT_COLOURS[state])
					expect(contrast(await style(slot, 'color'), background), `${name}: ${state}`).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST)
				}
			}
			await shoot(page, `grid-${scheme}`)
		})

		for (const phone of [false, true]) {
			// spec: LOUPE-001.36
			test(`shows the file kind in the loupe's title row and filmstrip on a ${phone ? 'phone' : 'desktop'}`, async ({ page }) => {
				if (phone) {
					await page.setViewportSize(PHONE)
				}
				const grid = await cullKinds(page)
				await grid.getByRole('gridcell', { name: /^IMG_0002/ }).click()
				const loupe = page.getByRole('dialog', { name: 'Loupe' })
				await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()

				const row = loupe.locator('.loupe-title-row')
				const chip = row.getByRole('img', { name: 'NEF only' })
				await expect(chip).toBeVisible()
				expect(await slotsOf(chip)).toEqual([['RAW', 'raw'], ['JPG', 'missing']])
				const name = (await row.getByRole('heading', { name: 'IMG_0002' }).boundingBox())!
				const box = (await chip.boundingBox())!
				if (phone) {
					// The chip opens the status line under the name's row (LOUPE-001.35).
					expect(box.y).toBeGreaterThanOrEqual(name.y + name.height)
				} else {
					expect(box.x).toBeGreaterThanOrEqual(name.x + name.width)
					expect(Math.abs((box.y + box.height / 2) - (name.y + name.height / 2))).toBeLessThanOrEqual(2)
				}
				const frame = (await row.boundingBox())!
				const edges = await row.evaluate((header) => [...header.children].map((child) => child.getBoundingClientRect().right))
				for (const right of edges) {
					expect(right).toBeLessThanOrEqual(frame.x + frame.width + 0.5)
				}
				const squares = await loupe.locator('.loupe-filmstrip__photo .file-kind-chip--mini').evaluateAll((chips) => chips.map((each) => [...each.children].map((slot) => [...slot.classList].find((name) => name.startsWith('file-kind-chip__slot--'))!.replace('file-kind-chip__slot--', ''))))
				expect(squares).toEqual([['raw', 'rendered'], ['raw', 'missing'], ['missing', 'rendered']])
				await shoot(page, `loupe-${phone ? 'phone' : 'desktop'}-${scheme}`)
			})
		}
	})
}
