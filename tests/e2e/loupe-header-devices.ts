// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { writesSettled } from './cull.ts'
import { faults, FOLDER, openLast, PHONE_MAX, PICKED, setInfo } from './loupe-header.ts'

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
export const EVERY = { views: VIEWS, languages: LANGUAGES, overPanel: 0, wideFont: false } as const
/** Landscape windows with too little room beside the info panel. */
export const SMALL = { views: ['Browse', 'Cull'], languages: ['German'], wideFont: false } as const

/**
 * A kind of device the row is tried on, at most three sizes a test, for a slow runner. `overPanel` is
 * the widest window whose title row runs over the open panel, as it does not fit beside it.
 */
interface Device {
	name: string
	touch: boolean
	views: readonly (typeof VIEWS)[number][]
	languages: readonly (typeof LANGUAGES)[number][]
	overPanel: number
	wideFont: boolean
	sizes: readonly [readonly [number, number], ...(readonly [number, number])[]]
}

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
export async function useWideFont(page: Page): Promise<void> {
	await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
		const style = document.createElement('style')
		style.textContent = '* { font-family: "DejaVu Sans", Verdana, sans-serif !important }'
		document.head.append(style)
	}))
}

/** Adds the tests that every button of the row stays whole on the devices, one a view and language; a spec per group of devices, so no CI shard runs them all. */
export function keepsRowWhole(devices: readonly Device[]): void {
	for (const device of devices) {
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
}
