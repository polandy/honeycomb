// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { appSettled, putSettings, resetViewState, writesSettled } from './cull.ts'
import { createFolder, JPEG, RAW, upload, withCaptureTime } from './files.ts'
import { answerLookalikes } from './loupe-open.ts'
import { NARROW_FOR_WORDS } from './search.ts'
import { addUser, deleteUser, logIn, withoutSampleFiles } from './server.ts'
import { switchView } from './view-switch.ts'

const ROOT = 'Photos'
const FOLDER = '2026-07-18_Dolomiten-Hochtour-Tag-3-Rifugio-Lavaredo'
const PHOTO = 'IMG_0001'
/** The header's words in German, longer than most of the English ones; the repository ships no catalogue (ADR 0007). */
const GERMAN = {
	Open: 'Offen',
	'Show in folder': 'Im Ordner anzeigen',
	Series: 'Serie',
	'{position} of {count}': '{position} von {count}',
	'{rejected} rejected · {picked} picked': '{rejected} abgelehnt · {picked} ausgewählt',
}
/** The place in a long search, which three photos cannot reach. */
const LONG_PLACE = { English: '1,234 / 5,678 results', German: '1.234 / 5.678 Ergebnisse' }
/** Rounding of a fractional box, in pixels. */
const ROUNDING = 0.5
const DEVICES = [
	{ name: 'with a mouse', touch: false, sizes: [[1440, 900], [1280, 800]] },
	{ name: 'on touch', touch: true, sizes: [[820, 1180], [744, 1133], [412, 915], [1180, 820]] },
] as const

test.use({ storageState: { cookies: [], origins: [] } })
withoutSampleFiles()

let user = { username: '', password: '' }
test.beforeEach(async ({ page }) => {
	user = { username: `header-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	await addUser(user)
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page, true, { gesture_guide_seen: true })
	await createFolder(page, ROOT, user.username)
	await createFolder(page, `${ROOT}/${FOLDER}`, user.username)
	for (const second of [1, 2, 3]) {
		await upload(page, `${ROOT}/${FOLDER}/IMG_000${second}.jpg`, withCaptureTime(JPEG, `2026:07:18 10:00:0${second}`), user.username)
		await upload(page, `${ROOT}/${FOLDER}/IMG_000${second}.CR3`, RAW, user.username)
	}
	await putSettings(page, { libraryRoots: [`/${ROOT}`] })
	await answerLookalikes(page)
})
test.afterEach(async ({ page }) => {
	await deleteUser(user.username, page)
})

/** The buttons every width shows, and those a row of `NARROW_ROW` px or less folds into More. */
const BUTTONS = ['Toggle fit and 100 percent', 'Toggle info panel', 'More']
const NARROW_ROW = 800
/** What the loupe over search results has otherwise: no chips, and its own words to close. */
const FOLDER_BUTTONS = ['Close loupe', 'Copies and similar: 51 similar photos', 'Series 1/3: compare']
const WIDE_BUTTONS = ['Enter fullscreen', 'Toggle Nextcloud navigation']
const SHOW_IN_FOLDER = { English: 'Show in folder', German: GERMAN['Show in folder'] }

/** Every button of the row shows, over search results its *Show in folder*, named `results`, too, and the path does too: its last level, or the opener of the sheet that holds it. */
async function expectAllThere(loupe: Locator, results: string | null): Promise<void> {
	const row = loupe.locator('header.loupe-title-row')
	const { width } = (await row.boundingBox())!
	for (const name of results === null ? [...BUTTONS, ...FOLDER_BUTTONS] : [...BUTTONS, 'Back to the results']) {
		await expect(row.getByRole('button', { name, exact: true })).toBeVisible()
	}
	for (const name of WIDE_BUTTONS) {
		await expect(row.getByRole('button', { name, exact: true })).toHaveCount(width > NARROW_ROW ? 1 : 0)
	}
	if (results !== null) {
		await expect(row.getByRole('button', { name: results, exact: true })).toHaveCount(width > NARROW_FOR_WORDS ? 1 : 0)
	}
	await expect(row.locator('.loupe-title-row__kind')).toBeVisible()
	await expect(row.locator('.loupe-context__segment--last, .loupe-context__more, .loupe-title-row__name button').first()).toBeVisible()
}

/** What of the title row is cut, covered, outside the row or on a second line; empty when every part is whole. */
function faults(loupe: Locator): Promise<string[]> {
	return loupe.locator('header.loupe-title-row').evaluate(async (row, rounding) => {
		// The size observers that fit the row report within a frame of a change.
		await new Promise((painted) => requestAnimationFrame(() => requestAnimationFrame(painted)))
		const found: string[] = []
		const nameOf = (element: Element) => element.getAttribute('aria-label') ?? (element.textContent.trim() || element.className.toString())
		const shown = (element: Element) => element.getBoundingClientRect().width > 0
		const inside = (box: DOMRect, outer: DOMRect) => box.left >= outer.left - rounding && box.right <= outer.right + rounding && box.top >= outer.top - rounding && box.bottom <= outer.bottom + rounding
		const parts = [...row.querySelectorAll('button, .loupe-context__state, .loupe-context__tail, .loupe-title-row__place')].filter(shown)
		for (const part of parts) {
			const box = part.getBoundingClientRect()
			for (let outer = part.parentElement; outer !== null && row.contains(outer); outer = outer.parentElement) {
				if (getComputedStyle(outer).display !== 'contents' && !inside(box, outer.getBoundingClientRect())) {
					found.push(`${nameOf(part)} is cut by ${outer.className}`)
				}
			}
			for (const other of parts.slice(parts.indexOf(part) + 1).filter((candidate) => !part.contains(candidate))) {
				const next = other.getBoundingClientRect()
				if (Math.min(box.right, next.right) - Math.max(box.left, next.left) > rounding && Math.min(box.bottom, next.bottom) - Math.max(box.top, next.top) > rounding) {
					found.push(`${nameOf(part)} overlaps ${nameOf(other)}`)
				}
			}
		}
		if (row.querySelector('nav.loupe-context:not([data-fitted])') !== null) {
			found.push('the path is not fitted yet')
		}
		const [first, last] = [row.firstElementChild!, row.lastElementChild!].map((element) => element.getBoundingClientRect())
		if (Math.abs(first!.top - last!.top) > rounding) {
			found.push('the last button is on a second line')
		}
		if (document.documentElement.scrollWidth > document.documentElement.clientWidth) {
			found.push('the page scrolls sideways')
		}
		return found
	}, ROUNDING)
}

/** Searches the photos, by the field a phone has behind its magnifier. */
async function searchPhotos(page: Page): Promise<void> {
	const field = page.getByRole('searchbox', { name: 'Search folders and photos' })
	if (!await field.isVisible()) {
		await page.locator('.grid-toolbar').getByRole('button', { name: 'Search', exact: true }).click()
	}
	await field.fill('img')
	await field.press('Enter')
	await expect(page.locator('.search-strip')).toHaveAttribute('data-state', 'done')
}

/** Opens or closes the info panel. */
async function setInfo(loupe: Locator, open: boolean): Promise<void> {
	const info = loupe.getByRole('button', { name: 'Toggle info panel' })
	if (await info.getAttribute('aria-pressed') !== String(open)) {
		await info.click()
	}
	await expect(info).toHaveAttribute('aria-pressed', String(open))
}

for (const device of DEVICES) {
	for (const language of ['English', 'German'] as const) {
		test.describe(`${device.name} in ${language}`, () => {
			test.use({ viewport: { width: device.sizes[0][0], height: device.sizes[0][1] }, hasTouch: device.touch })

			// spec: LOUPE-001.51
			test('keeps every button of the title row whole on a photo of a series, with the info panel open and closed', async ({ page }) => {
				await page.addInitScript((translations) => {
					Object.assign(window, { _oc_l10n_registry_translations: { honeycomb: translations }, _oc_l10n_registry_plural_functions: { honeycomb: (count: number) => (count === 1 ? 0 : 1) } })
				}, { ...(language === 'German' && GERMAN), '{position} / {count} results': LONG_PLACE[language] })
				await page.goto('/index.php/apps/honeycomb/')
				await appSettled(page)
				for (const view of ['Browse', 'Cull', 'Results'] as const) {
					await switchView(page, view === 'Results' ? 'Browse' : view)
					const toggle = page.locator('.app-navigation-toggle')
					if (device.touch && await toggle.getAttribute('aria-expanded') === 'true') {
						await toggle.click()
					}
					if (view === 'Results') {
						await searchPhotos(page)
					}
					await page.getByRole('gridcell', { name: new RegExp(`^${PHOTO}`) }).click()
					const loupe = page.getByRole('dialog', { name: 'Loupe' })
					await expect(loupe.locator('.loupe-title-row__series')).toHaveCount(view === 'Results' ? 0 : 1)
					await expect(loupe.locator('button.loupe-title-row__lookalikes:not([aria-busy])')).toHaveCount(view === 'Results' ? 0 : 1)
					await expect(loupe.locator('.loupe-title-row__count')).toHaveText(view === 'Results' ? LONG_PLACE[language] : language === 'German' ? '1 von 3' : '1 of 3')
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
							await expectAllThere(loupe, view === 'Results' ? SHOW_IN_FOLDER[language] : null)
							expect(await faults(loupe), `${view}, ${width} x ${height}, info panel ${open ? 'open' : 'closed'}`).toEqual([])
						}
						// Closed, as a resize that turns the sheet into the side panel brings back the remembered state a frame later (LOUPE-001.50).
						await setInfo(loupe, false)
					}
					await page.keyboard.press('Escape')
					await expect(loupe).toBeHidden()
				}
				await writesSettled(page)
			})
		})
	}
}
