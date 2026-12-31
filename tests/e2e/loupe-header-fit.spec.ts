// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { appSettled, putSettings, resetViewState, writesSettled } from './cull.ts'
import { apiHeaders, createFolder, JPEG, RAW, upload, withCaptureTime } from './files.ts'
import { answerLookalikes } from './loupe-open.ts'
import { SEARCH_ENDPOINT } from './search.ts'
import { addUser, deleteUser, logIn, withoutSampleFiles } from './server.ts'
import { switchView } from './view-switch.ts'

/** A sidecar with an edit honeycomb shows and one it does not, so the photo carries both edit chips. */
const SIDECAR = `<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/">
   <crs:HasSettings>True</crs:HasSettings>
   <crs:Exposure2012>+0.50</crs:Exposure2012>
   <crs:ToneCurvePV2012><rdf:Seq><rdf:li>0, 0</rdf:li><rdf:li>128, 140</rdf:li><rdf:li>255, 255</rdf:li></rdf:Seq></crs:ToneCurvePV2012>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>`

const ROOT = 'Photos'
const FOLDER = '2026-07-18_Dolomiten-Hochtour-Tag-3-Rifugio-Lavaredo'
/** The last of the folder's photos, a RAW+JPEG pair of a series of three. */
const PHOTO = 'IMG_0003'
/** The photos listed before the uploaded ones, a minute apart, so the place and the flag counts have four digits. */
const LISTED = 1497
const REJECTED = 300
const PICKED = '1,197'
const FIRST_ID = 9_000_000
const ENTRIES = '**/apps/honeycomb/api/v1/entries**'
const LOOKUPS = '**/apps/honeycomb/api/v1/photos/*/lookalikes*'
const IMAGES = '**/api/v1/image?*'
const SIDECARS = '**/apps/honeycomb/api/v1/sidecars'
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
/** Rounding of a fractional box, in pixels. */
const ROUNDING = 0.5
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

/** Lists `LISTED` more photos before the uploaded ones, in the folder and in a search. */
async function listMany(page: Page): Promise<void> {
	await page.route(IMAGES, (route) => route.fulfill({ body: JPEG, contentType: 'image/jpeg' }))
	await page.route(ENTRIES, async (route) => {
		const body = await (await route.fetch()).json() as { entries: { path: string, captureTime: number }[] }
		const first = body.entries.find((entry) => entry.path.endsWith('/IMG_0001.jpg'))
		if (first === undefined) {
			throw new Error('The listing lacks the uploaded photos')
		}
		const more = Array.from({ length: LISTED }, (_, at) => ({ ...first, fileId: FIRST_ID + at, path: first.path.replace('IMG_0001', `IMG_0000_${at}`), captureTime: first.captureTime - (LISTED - at + 1) * 60, visualHash: null, flag: at < REJECTED ? 'rejected' : 'picked', keepRaw: false, flagUpdated: first.captureTime }))
		await route.fulfill({ json: { ...body, entries: [...more, ...body.entries] } })
	})
	await page.route(`**${SEARCH_ENDPOINT}?**`, async (route) => {
		const body = await (await route.fetch()).json() as { matches: { name: string, files: { fileId: number, name: string }[] }[] }
		const first = body.matches[0]!
		const more = Array.from({ length: LISTED }, (_, at) => ({ ...first, name: `IMG_0000_${at}`, files: [{ ...first.files.find((file) => file.name.endsWith('.jpg'))!, fileId: FIRST_ID + at, name: `IMG_0000_${at}.jpg` }] }))
		await route.fulfill({ json: { ...body, matches: [...more, ...body.matches] } })
	})
}

/** The buttons every width shows, and what the loupe over search results has otherwise: no chips, and its own words to close. */
const BUTTONS = ['Toggle fit and 100 percent', 'Toggle info panel', 'More']
const FOLDER_BUTTONS = ['Close loupe', 'Series 3/3: compare']
const COPIES = 'Copies and similar: 51 similar photos'
/** The buttons that leave the row for More, by what `data-fit` says gave way. */
const LEAVING = { buttons: ['Enter fullscreen', 'Toggle Nextcloud navigation'], folder: ['Show in folder', GERMAN['Show in folder']] }
/** The order the row gives way in (LOUPE-001.51). */
const ORDER = 'embedded-word icons save-word edit-words copies series show-in-folder buttons edit-buttons place copies-chip file-kind edit-chips name'
const PHONE_MAX = 520
const SECOND_LINE = 'the last button is on a second line'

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

/** What of the title row is cut, covered, outside the row or on a second line; empty when every part is whole. */
function faults(loupe: Locator): Promise<string[]> {
	return loupe.locator('header.loupe-title-row').evaluate(async (row, [rounding, secondLine]) => {
		// The size observers that fit the row report within a frame of a change.
		await new Promise((painted) => requestAnimationFrame(() => requestAnimationFrame(painted)))
		const found: string[] = []
		const nameOf = (element: Element) => element.getAttribute('aria-label') ?? (element.textContent.trim() || element.className.toString())
		const shown = (element: Element) => element.getBoundingClientRect().width > 0
		const inside = (box: DOMRect, outer: DOMRect) => box.left >= outer.left - rounding && box.right <= outer.right + rounding && box.top >= outer.top - rounding && box.bottom <= outer.bottom + rounding
		const parts = [...row.querySelectorAll('button, .loupe-context__state, .loupe-context__tail, .edit-chip, .loupe-title-row__embedded, .loupe-title-row__name, .loupe-title-row__kind, .loupe-title-row__place')].filter(shown)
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
			found.push(secondLine)
		}
		const panel = row.closest('.photo-loupe')!.querySelector('.loupe-info')?.getBoundingClientRect()
		const own = row.getBoundingClientRect()
		if (panel !== undefined && panel.top < own.bottom - rounding && panel.left < own.right - rounding) {
			found.push('the row covers the info panel')
		}
		if (document.documentElement.scrollWidth > document.documentElement.clientWidth) {
			found.push('the page scrolls sideways')
		}
		return found
	}, [ROUNDING, SECOND_LINE] as const)
}

/** Searches the photos, by the field a phone has behind its magnifier. */
async function searchPhotos(page: Page): Promise<void> {
	const field = page.getByRole('searchbox', { name: 'Search folders and photos' })
	if (!await field.isVisible()) {
		await page.locator('.grid-toolbar').getByRole('button', { name: 'Search', exact: true }).click()
	}
	await field.fill('img')
	await field.press('Enter')
	await expect(page.getByRole('heading', { name: 'Photos (1,500)' })).toBeVisible()
}

/** Opens or closes the info panel by key: the loupe fades its idle controls, which then take no click (LOUPE-001.11). */
async function setInfo(loupe: Locator, open: boolean): Promise<void> {
	const info = loupe.getByRole('button', { name: 'Toggle info panel' })
	if (await info.getAttribute('aria-pressed') !== String(open)) {
		await info.press('Enter')
	}
	await expect(info).toHaveAttribute('aria-pressed', String(open))
}

/** The place of each button after the name and the path. */
function buttonPlaces(row: Locator): Promise<string[]> {
	return row.locator(':scope > :not(.loupe-title-row__source)').evaluateAll((parts) => parts
		.flatMap((part) => [...(part.matches('button') ? [part] : part.querySelectorAll('button'))])
		.map((button) => ({ button, box: button.getBoundingClientRect() }))
		.filter(({ box }) => box.width > 0)
		.map(({ button, box }) => `${button.getAttribute('aria-label') ?? button.textContent.trim()} ${[box.x, box.y, box.width, box.height].map(Math.round).join(' ')}`))
}

/** Draws every text in a wide font, as some systems do. */
async function useWideFont(page: Page): Promise<void> {
	await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
		const style = document.createElement('style')
		style.textContent = '* { font-family: "DejaVu Sans", Verdana, sans-serif !important }'
		document.head.append(style)
	}))
}

/** Waits until the navigation has slid out and the grid took its room: the new layout replaces a tile focused before, and the focus goes with it. */
async function navigationClosed(page: Page): Promise<void> {
	await expect(page.locator('.app-navigation-toggle')).toHaveAttribute('aria-expanded', 'false')
	await page.locator('.app-navigation').evaluate(async (navigation) => {
		await Promise.all(navigation.getAnimations().map((slide) => slide.finished))
		// The size observer reports within a frame.
		await new Promise((painted) => requestAnimationFrame(() => requestAnimationFrame(painted)))
	})
}

/** Opens the last of the 1,500 photos in a view, with both edit chips in *Cull*. */
async function openLast(page: Page, view: 'Browse' | 'Cull' | 'Results', touch = false): Promise<Locator> {
	if (view === 'Cull') {
		for (const sidecar of ['IMG_0003.jpg.xmp', 'IMG_0003.xmp']) {
			await upload(page, `${ROOT}/${FOLDER}/${sidecar}`, Buffer.from(SIDECAR), user.username)
		}
	}
	await listMany(page)
	await page.goto('/index.php/apps/honeycomb/')
	await appSettled(page)
	// Browse opens the folder the cull then takes over.
	await switchView(page, 'Browse')
	await expect(page.locator('.grid-toolbar .mode-label')).toContainText('Browse')
	await expect(page.getByRole('gridcell').first()).toBeVisible()
	if (view === 'Cull') {
		await switchView(page, view)
		await expect(page.locator('.grid-toolbar .mode-label')).toContainText('Cull')
		await expect(page.getByRole('gridcell').first()).toBeVisible()
	}
	const toggle = page.locator('.app-navigation-toggle')
	if (touch && await toggle.getAttribute('aria-expanded') === 'true') {
		await toggle.click()
		await navigationClosed(page)
	}
	if (view === 'Results') {
		await searchPhotos(page)
	}
	await page.getByRole('gridcell').first().focus()
	await page.keyboard.press('End')
	// By key: the focus opens a tooltip, which can lie over the photo and close under a click.
	const photo = page.getByRole('gridcell', { name: new RegExp(`^${PHOTO}`) })
	await expect(photo).toBeFocused()
	await photo.press('Enter')
	return page.getByRole('dialog', { name: 'Loupe' })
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
				const deleted = await page.request.delete(`/remote.php/dav/files/${user.username}/${ROOT}/${FOLDER}/${PHOTO}.jpg`, { headers: await apiHeaders(page) })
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

function widthOf(part: Locator): Promise<number> {
	return part.evaluate((element) => element.getBoundingClientRect().width)
}

/** What a decision must leave where it is: every button of the row, the row's place against the panel, and the panel's scroll. */
async function layoutOf(loupe: Locator): Promise<unknown> {
	await faults(loupe)
	return {
		buttons: await buttonPlaces(loupe.locator('header.loupe-title-row')),
		overPanel: await loupe.page().locator('.photo-loupe[data-row-over-panel]').count(),
		scroll: await loupe.getByRole('complementary', { name: 'Photo info' }).evaluate((panel) => panel.scrollTop),
	}
}

/** Windows whose row is close to giving way, beside the info panel and over it, and a phone; two a test, as each saves four decisions. */
const SAVING = [
	{ touch: true, sizes: [[1440, 900], [915, 800]] },
	{ touch: true, sizes: [[907, 800], [600, 350]] },
	{ touch: true, sizes: [[844, 390], [667, 375]] },
	{ touch: true, sizes: [[1180, 820], [412, 915]] },
	{ touch: false, sizes: [[880, 800], [1440, 900]] },
	{ touch: false, sizes: [[1200, 800], [600, 350]] },
] as const
const DECISIONS = ['p', 'u', '3', '0']

for (const { touch, sizes } of SAVING) {
	test.describe(`while a decision is saved ${touch ? 'on touch' : 'with a mouse'} from ${sizes[0][0]} x ${sizes[0][1]}`, () => {
		test.use({ viewport: { width: sizes[0][0], height: sizes[0][1] }, hasTouch: touch })

		// spec: LOUPE-001.51
		test('moves no button and leaves the info panel scrolled to its end', async ({ page }) => {
			let release = () => {}
			let held = Promise.resolve()
			await page.route(SIDECARS, async (route) => {
				if (route.request().method() === 'PUT') {
					await held
				}
				await route.continue()
			})
			const loupe = await openLast(page, 'Cull', touch)
			const row = loupe.locator('header.loupe-title-row')
			const ring = row.getByRole('img', { name: 'Not saved yet' })
			const state = row.locator('.save-state')
			await expect(loupe.locator('button.loupe-title-row__lookalikes:not([aria-busy])')).toHaveCount(1)
			for (const [width, height] of sizes) {
				await page.setViewportSize({ width, height })
				await setInfo(loupe, true)
				await faults(loupe)
				await loupe.getByRole('complementary', { name: 'Photo info' }).evaluate((panel) => panel.scrollTo(0, panel.scrollHeight))
				const before = await layoutOf(loupe)
				const room = width > PHONE_MAX ? await widthOf(row.locator('.loupe-title-row__unsaved-room')) : null
				for (const key of DECISIONS) {
					const step = `${key} at ${width} x ${height}`
					held = new Promise<void>((resolve) => (release = resolve))
					const sent = page.waitForRequest((request) => request.url().endsWith(SIDECARS.slice(2)) && request.method() === 'PUT')
					await page.keyboard.press(key)
					await expect(ring).toBeVisible()
					if (room !== null) {
						expect.soft(await widthOf(ring), step).toBe(room)
					}
					expect.soft(await layoutOf(loupe), `${step}, waiting`).toEqual(before)
					await sent
					await expect(ring).toBeHidden()
					await expect(state).not.toHaveAttribute('data-settled', 'true')
					expect.soft(await layoutOf(loupe), `${step}, saving`).toEqual(before)
					release()
					await expect(state).toHaveAttribute('data-settled', 'true')
					expect.soft(await layoutOf(loupe), `${step}, saved`).toEqual(before)
				}
				await setInfo(loupe, false)
			}
		})
	})
}
