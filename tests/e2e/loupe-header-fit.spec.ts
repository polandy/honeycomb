// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { writesSettled } from './cull.ts'
import { apiHeaders } from './files.ts'
import { buttonPlaces, faults, FOLDER, headerUser, LOOKUPS, openLast, PHONE_MAX, PHOTO, PICKED, ROOT, SECOND_LINE, setInfo, withHeaderPhotos } from './loupe-header.ts'

/** The header's words in German, longer than most of the English ones; the repository ships no catalogue (ADR 0007). */
const GERMAN = {
	Open: 'Offen',
	'Show in folder': 'Im Ordner anzeigen',
	Series: 'Serie',
	'All saved': 'Alles gespeichert',
	Edited: 'Bearbeitet',
	'Edited elsewhere': 'Anderswo bearbeitet',
	'{position} of {count}': '{position} von {count}',
	'{position} / {count} results': '{position} / {count} Ergebnisse',
	'{rejected} rejected · {picked} picked': '{rejected} abgelehnt · {picked} ausgewählt',
}
/** The place of the last photo; *Cull* leaves out the rejected ones. */
const PLACE = {
	English: { Browse: /^1,\d{3} of 1,\d{3}$/, Cull: /^1,\d{3} of 1,\d{3}$/, Results: /^1,500 \/ 1,500 results$/ },
	German: { Browse: /^1,\d{3} von 1,\d{3}$/, Cull: /^1,\d{3} von 1,\d{3}$/, Results: /^1,500 \/ 1,500 Ergebnisse$/ },
}
const VIEWS = ['Browse', 'Cull', 'Results'] as const
const LANGUAGES = ['English', 'German'] as const
const EVERY = { views: VIEWS, languages: LANGUAGES, overPanel: 0, wideFont: false } as const
/** Landscape windows with too little room beside the info panel. */
const SMALL = { views: ['Browse', 'Cull'], languages: ['German'], wideFont: false } as const
/**
 * At most three sizes a test, for a slow runner. `overPanel` is the widest window whose title row runs
 * over the open panel, as it does not fit beside it.
 */
const DEVICES = [
	{ ...EVERY, name: 'with a mouse', touch: false, sizes: [[1440, 900], [1280, 800], [521, 800]] },
	{ ...EVERY, name: 'on a tablet', touch: true, sizes: [[820, 1180], [744, 1133], [1180, 820]] },
	{ ...EVERY, name: 'on a small landscape tablet', touch: true, sizes: [[1080, 810], [1024, 768], [952, 427]] },
	{ ...EVERY, name: 'on a phone', touch: true, sizes: [[412, 915], [390, 844], [360, 740]] },
	{ ...EVERY, name: 'on a phone with a wide font', touch: true, views: ['Cull'], languages: ['German'], wideFont: true, sizes: [[412, 915], [360, 740]] },
	{ ...SMALL, name: 'with a mouse in a small window', touch: false, overPanel: 844, sizes: [[907, 800], [901, 700], [844, 390]] },
	{ ...SMALL, name: 'with a mouse in a smaller window', touch: false, overPanel: 844, sizes: [[812, 375], [740, 360], [667, 375]] },
	{ ...SMALL, name: 'on touch in a small window', touch: true, overPanel: 907, sizes: [[907, 800], [901, 700], [844, 390]] },
	{ ...SMALL, name: 'on touch in a smaller window', touch: true, overPanel: 907, sizes: [[812, 375], [740, 360], [667, 375]] },
] as const

withHeaderPhotos()

/** The buttons every width shows, and what the loupe over search results has otherwise: no chips, and its own words to close. */
const BUTTONS = ['Toggle fit and 100 percent', 'Toggle info panel', 'More']
const FOLDER_BUTTONS = ['Close loupe', 'Series 3/3: compare']
const COPIES = 'Copies and similar: 51 similar photos'
/** The buttons that leave the row for More, by what `data-fit` says gave way. */
const LEAVING = { buttons: ['Enter fullscreen', 'Toggle Nextcloud navigation'], folder: ['Show in folder', GERMAN['Show in folder']] }
/** The order the row gives way in (LOUPE-001.51). */
const ORDER = 'embedded-word icons save-word edit-words copies series show-in-folder buttons edit-buttons place copies-chip file-kind edit-chips name'

/** Every button of the row shows, or left it for More in the row's order, and the path does too: its last level, or the opener of the sheet that holds it. */
async function expectAllThere(loupe: Locator, results: boolean, phone: boolean): Promise<void> {
	const row = loupe.locator('header.loupe-title-row')
	const given = await row.getAttribute('data-fit') ?? ''
	expect((phone ? 'edit-chips' : ORDER).startsWith(given), given).toBe(true)
	for (const name of results ? [...BUTTONS, 'Back to the results'] : [...BUTTONS, ...FOLDER_BUTTONS]) {
		await expect(row.getByRole('button', { name, exact: true })).toBeVisible()
	}
	for (const name of LEAVING.buttons) {
		await expect(row.getByRole('button', { name, exact: true })).toHaveCount(phone || given.split(' ').includes('buttons') ? 0 : 1)
	}
	await expect(row.getByRole('button', { name: 'Photo info overlay', exact: true })).toHaveCount(phone || given.includes('edit-buttons') ? 0 : 1)
	await expect(row.getByRole('button', { name: new RegExp(`^(${LEAVING.folder.join('|')})$`) })).toHaveCount(!results || phone || given.includes('show-in-folder') ? 0 : 1)
	await expect(row.getByRole('button', { name: COPIES, exact: true })).toHaveCount(results || given.includes('copies-chip') ? 0 : 1)
	await expect(row.locator('.loupe-title-row__kind')).toBeVisible({ visible: !given.includes('file-kind') })
	await expect(row.locator('.loupe-context__segment--last, .loupe-context__more, .loupe-title-row__name button').first()).toBeVisible()
}

/** Draws every text in a wide font, as some systems do. */
async function useWideFont(page: Page): Promise<void> {
	await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
		const style = document.createElement('style')
		style.textContent = '* { font-family: "DejaVu Sans", Verdana, sans-serif !important }'
		document.head.append(style)
	}))
}

for (const device of DEVICES) {
	for (const language of device.languages) {
		test.describe(`${device.name} in ${language}`, () => {
			test.use({ viewport: { width: device.sizes[0][0], height: device.sizes[0][1] }, hasTouch: device.touch })

			for (const view of device.views) {
				// spec: LOUPE-001.51
				test(`keeps every button of the title row whole in ${view}, with the info panel open and closed`, async ({ page }) => {
					await page.addInitScript((translations) => {
						Object.assign(window, { _oc_l10n_registry_translations: { honeycomb: translations }, _oc_l10n_registry_plural_functions: { honeycomb: (count: number) => (count === 1 ? 0 : 1) } })
					}, language === 'German' ? GERMAN : {})
					if (device.wideFont) {
						await useWideFont(page)
					}
					const loupe = await openLast(page, view, device.touch)
					await expect(loupe.locator('.loupe-title-row__series')).toHaveCount(view === 'Results' ? 0 : 1)
					await expect(loupe.locator('button.loupe-title-row__lookalikes:not([aria-busy])')).toHaveCount(view === 'Results' ? 0 : 1)
					await expect(loupe.locator('.loupe-title-row__count')).toHaveText(PLACE[language][view])
					await expect(loupe.locator('.loupe-title-row__flags')).toHaveCount(view === 'Cull' ? 1 : 0)
					if (view === 'Cull') {
						await expect(loupe.locator('.loupe-title-row__flags')).toContainText(PICKED)
						await expect(loupe.locator('.edit-chip')).toHaveCount(2)
					}
					if (view === 'Browse' && !device.touch) {
						// Room for the whole path in any font.
						await page.setViewportSize({ width: 1920, height: 1080 })
						await expect(loupe.locator('.loupe-context__segment--last')).toHaveText(FOLDER)
						await expect(loupe.locator('.loupe-context__state')).toHaveText(language === 'German' ? 'Offen' : 'Open')
					}
					for (const [width, height] of device.sizes) {
						await page.setViewportSize({ width, height })
						for (const open of [false, true]) {
							await setInfo(loupe, open)
							await expectAllThere(loupe, view === 'Results', width <= PHONE_MAX)
							expect(await faults(loupe), `${view}, ${width} x ${height}, info panel ${open ? 'open' : 'closed'}`).toEqual([])
							if (open) {
								await expect(page.locator('.photo-loupe[data-row-over-panel]'), `${width} x ${height}`).toHaveCount(width <= device.overPanel ? 1 : 0)
							}
						}
						// Closed, as a resize that turns the sheet into the side panel brings back the remembered state a frame later (LOUPE-001.50).
						await setInfo(loupe, false)
					}
					await writesSettled(page)
				})
			}
		})
	}
}

test.describe('with the keyboard', () => {
	test.use({ viewport: { width: 1180, height: 820 } })

	// spec: LOUPE-001.51
	test('hands the focus of a button that leaves the row to More', async ({ page }) => {
		const row = (await openLast(page, 'Browse')).locator('header.loupe-title-row')
		const leaving = row.getByRole('button', { name: 'Toggle Nextcloud navigation' })
		await leaving.focus()
		await expect(leaving).toBeFocused()

		await page.keyboard.press('i')

		await expect(leaving).toBeHidden()
		await expect(row.getByRole('button', { name: 'More', exact: true })).toBeFocused()
		await writesSettled(page)
	})
})

for (const [width, height] of [[521, 800], [1024, 768]] as const) {
	test.describe(`with a failed look-up at ${width} px`, () => {
		test.use({ viewport: { width, height } })

		// spec: LOUPE-001.44, LOUPE-001.51
		test('keeps the warning of the copies chip in the full row, and a tap asks again', async ({ page }) => {
			await page.route(LOOKUPS, (route) => route.fulfill({ status: 500, json: {} }))
			const loupe = await openLast(page, 'Cull')
			await setInfo(loupe, true)
			const row = loupe.locator('header.loupe-title-row')
			await expect(row).toHaveAttribute('data-fit', /copies-chip/)
			const failed = row.getByRole('button', { name: 'Copies and similar: check failed, try again', exact: true })
			await expect(failed).toBeVisible()
			await expect(failed.locator('svg')).toBeVisible()
			await expect(failed.getByText('Check failed')).toBeHidden()
			expect(await faults(loupe)).toEqual([])

			const asked = page.waitForRequest(LOOKUPS)
			await failed.press('Enter')
			await asked
			await writesSettled(page)
		})
	})
}

/** Landscape windows, a wider one in each group, down to where even the last form of the row takes a second line; from `ONE_LINE_MIN` on it takes one. */
const VERY_SMALL = [[[640, 360], [667, 375], [1440, 900]], [[568, 320], [521, 330], [1280, 800]], [[560, 340], [600, 350], [1366, 1024]]] as const
const ONE_LINE_MIN = 640

for (const touch of [false, true]) {
	for (const sizes of VERY_SMALL) {
		test.describe(`${touch ? 'on touch' : 'with a mouse'} from ${sizes[0][0]} x ${sizes[0][1]}`, () => {
			test.use({ viewport: { width: sizes[0][0], height: sizes[0][1] }, hasTouch: touch })

			/** Checks the row at each size: whole parts, one line where there is room for it, and the panel below a row that runs over it. */
			async function expectPanelClear(page: Page, loupe: Locator) {
				for (const [width, height] of sizes) {
					await page.setViewportSize({ width, height })
					await setInfo(loupe, true)
					const found = await faults(loupe)
					expect(width < ONE_LINE_MIN ? found.filter((fault) => fault !== SECOND_LINE) : found, `${width} x ${height}`).toEqual([])
				}
			}

			// spec: LOUPE-001.51
			test('starts the info panel below the title row of a pair', async ({ page }) => {
				const loupe = await openLast(page, 'Cull', touch)
				await expect(loupe.locator('.edit-chip')).toHaveCount(2)
				await expect(loupe.locator('button.loupe-title-row__lookalikes:not([aria-busy])')).toHaveCount(1)
				await expectPanelClear(page, loupe)
			})

			// spec: LOUPE-001.28, LOUPE-001.51
			test('starts the info panel below the title row of a RAW-only photo at 100 %, and zooming moves neither, nor a button', async ({ page }) => {
				await useWideFont(page)
				const deleted = await page.request.delete(`/remote.php/dav/files/${headerUser()}/${ROOT}/${FOLDER}/${PHOTO}.jpg`, { headers: await apiHeaders(page) })
				expect(deleted.status()).toBe(204)
				const loupe = await openLast(page, 'Browse', touch)
				const panel = loupe.getByRole('complementary', { name: 'Photo info' })
				const row = loupe.locator('header.loupe-title-row')
				const note = row.getByRole('img', { name: 'Embedded preview' })
				const zoom = loupe.getByRole('button', { name: 'Toggle fit and 100 percent' })
				// Its answer changes the row.
				await expect(loupe.locator('button.loupe-title-row__lookalikes:not([aria-busy])')).toHaveCount(1)
				await setInfo(loupe, true)
				for (const [width, height] of sizes) {
					await page.setViewportSize({ width, height })
					expect(await faults(loupe)).not.toContain('the row covers the info panel')
					const fitted = [await panel.boundingBox(), await row.boundingBox(), await zoom.boundingBox(), await buttonPlaces(row)]
					await zoom.press('Enter')
					await expect(note).toBeVisible()
					expect(await faults(loupe)).not.toContain('the row covers the info panel')
					expect([await panel.boundingBox(), await row.boundingBox(), await zoom.boundingBox(), await buttonPlaces(row)], `${width} x ${height}`).toEqual(fitted)
					await zoom.press('Enter')
					await expect(note).toBeHidden()
				}
				await zoom.press('Enter')
				await expectPanelClear(page, loupe)

				await page.setViewportSize({ width: sizes[0][0], height: sizes[0][1] })
				await faults(loupe)
				const icon = (await row.getAttribute('data-fit') ?? '').includes('embedded-word')
				expect(icon).toBe(sizes[0][0] <= 667)
				// A tooltip opens on focus only where the keyboard moved it (APP-002.2).
				await note.focus()
				await page.keyboard.press('Shift+Tab')
				await page.keyboard.press('Tab')
				await expect(note).toBeFocused()
				await expect(page.locator('#honeycomb-tip')).toContainText('Embedded preview')

				await page.setViewportSize({ width: 1440, height: 900 })
				await setInfo(loupe, false)
				await expect(note.getByText('Embedded preview')).toBeVisible()
				await expect(note.locator('svg')).toBeHidden()
			})
		})
	}
}
