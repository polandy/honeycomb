import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { BAR_SETTINGS, cullFolder, E2E_SETTINGS, putSettings, resetViewState } from './cull.ts'
import { createFolder, JPEG, RAW, upload, withCaptureTime } from './files.ts'
import { answerLookalikes } from './loupe-open.ts'

const WIDTHS = [360, 389, 390, 412, 520, 521, 760, 761, 900, 901, 1000, 1099, 1100, 1280]
const found: Record<string, Set<string>> = {}

/** Defects of the header or toolbar `root` as it stands. */
const measure = (page: Page, root: string) => page.evaluate(async (selector) => {
	const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
	await frame()
	await new Promise((r) => setTimeout(r, 120))
	const out: string[] = []
	const top = [...document.querySelectorAll<HTMLElement>(selector)].find((e) => e.offsetParent !== null)
	if (!top) {
		return { out: ['no root'], height: 0 }
	}
	const shown = (e: Element) => { const b = e.getBoundingClientRect(); return b.width > 1 && b.height > 1 && getComputedStyle(e).visibility !== 'hidden' }
	const name = (e: Element) => (e.getAttribute('aria-label') || e.textContent?.trim().slice(0, 18) || e.className.toString()).replace(/[0-9a-f]{8}/, 'X')
	const items = [...top.querySelectorAll<HTMLElement>('button, .mode-label, h2, .file-kind-chip, .loupe-title-row__count, .loupe-title-row__flags, .save-state, .cull-progress__count, .cull-progress__count-short, .grid-toolbar__count, .loupe-context__level, .series-hint, .search-field input')]
		.filter(shown)
	const vw = document.documentElement.clientWidth
	if (document.documentElement.scrollWidth > vw) {
		out.push('page scrolls sideways')
	}
	const sheet = top.querySelector('.loupe-context__sheet, .series-hint')
	const min = matchMedia('(pointer: coarse)').matches ? 44 : 32
	for (const item of items) {
		const b = item.getBoundingClientRect()
		if (b.left < -0.5 || b.right > vw + 0.5) {
			out.push(`past viewport: ${name(item)}`)
		}
		if (item.tagName === 'BUTTON' && !item.matches('.loupe-context__segment, .loupe-title-row__name-button, .grid-toolbar__set, .loupe-context__more, [role=radio], .flag-filter__chip') && b.width < min - 0.5) {
			out.push(`narrow button: ${name(item)} ${Math.round(b.width)}px`)
		}
		let left = b.left, right = b.right
		for (let up = item.parentElement; up && up !== document.body; up = up.parentElement) {
			if (getComputedStyle(up).overflowX !== 'visible') {
				const c = up.getBoundingClientRect()
				left = Math.max(left, c.left)
				right = Math.min(right, c.right)
			}
		}
		if (right - left < b.width - 1.5) {
			out.push(`clipped: ${name(item)} ${Math.round(b.width - (right - left))}px`)
		}
		const behindSheet = sheet !== null && !sheet.contains(item) && item !== sheet
		if (!behindSheet) {
			const hit = document.elementFromPoint((left + right) / 2, b.top + b.height / 2)
			if (hit && !item.contains(hit) && !hit.contains(item)) {
				out.push(`covered: ${name(item)} by ${name(hit)}`)
			}
		}
	}
	for (const label of [...document.querySelectorAll('.mode-label')].filter(shown)) {
		const a = label.getBoundingClientRect()
		for (const other of items.filter((i) => i !== label && !label.contains(i) && !i.contains(label))) {
			const b = other.getBoundingClientRect()
			if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) {
				out.push(`label overlaps: ${name(other)}`)
			}
		}
	}
	for (const e of [...top.querySelectorAll<HTMLElement>('.grid-toolbar__leaf, .cull-progress__count, .grid-toolbar__count, .loupe-title-row__count, .mode-label')].filter(shown)) {
		if (e.scrollWidth - e.clientWidth > 1 && e.clientWidth > 0) {
			out.push(`cut text: ${name(e)}`)
		}
	}
	return { out, height: Math.round(top.getBoundingClientRect().height) }
}, root)

/** Measures with the label and again without it, and records what only the label causes. */
async function check(page: Page, key: string, root: string) {
	const with_ = await measure(page, root)
	const style = await page.addStyleTag({ content: '.mode-label { display: none !important }' })
	const without = await measure(page, root)
	await style.evaluate((e) => (e as HTMLElement).remove())
	const loose = (s: string) => s.replace(/ \d+px$/, '')
	const before = new Set(without.out.map(loose))
	const defects = with_.out.map((d) => (before.has(loose(d)) ? `[also without label] ${d}` : d))
	if (with_.height > without.height) {
		defects.push(`taller: ${without.height} -> ${with_.height}`)
	}
	for (const d of defects) {
		(found[`${key.replace(/ \d+$/, '')} :: ${d}`] ??= new Set()).add(key.match(/\d+$/)![0])
	}
}

for (const touch of [true, false]) {
	test(`PROBE ${touch ? 'touch' : 'mouse'}`, async ({ browser }) => {
		test.setTimeout(900_000)
		const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, hasTouch: touch, storageState: test.info().project.use.storageState as string, baseURL: test.info().project.use.baseURL, reducedMotion: 'reduce' })
		const page = await context.newPage()
		await answerLookalikes(page)
		await page.goto('/index.php/apps/honeycomb/')
		await putSettings(page, BAR_SETTINGS)
		await resetViewState(page, false)
		const levels = [`Probe ${randomUUID().slice(0, 8)}`, 'Sommer 2026', 'Dolomiten', 'Tag drei']
		for (const [at] of levels.entries()) {
			await createFolder(page, levels.slice(0, at + 1).join('/'))
		}
		const folder = levels.join('/')
		for (const [at, n] of ['IMG_0001', 'IMG_0002', 'IMG_0003'].entries()) {
			await upload(page, `${folder}/${n}.jpg`, withCaptureTime(JPEG, `2026:11:10 10:05:0${at}`))
		}
		await upload(page, `${folder}/IMG_0001.CR3`, RAW)
		await cullFolder(page, folder)
		const grid = page.getByRole('grid', { name: 'Photos' })
		await expect(grid.getByRole('gridcell')).not.toHaveCount(0)
		const toggle = page.locator('.app-navigation-toggle')
		const setNav = async (open: boolean) => {
			if ((await toggle.getAttribute('aria-expanded') === 'true') !== open) {
				await toggle.click()
				await expect(toggle).toHaveAttribute('aria-expanded', String(open))
				await page.waitForTimeout(400)
			}
		}
		const size = async (width: number) => {
			await page.setViewportSize({ width, height: width < 600 ? 800 : 900 })
			await page.waitForTimeout(400)
		}
		const toolbar = async (view: string) => {
			for (const width of WIDTHS) {
				await size(width)
				for (const nav of width >= 1100 ? [true, false] : [false]) {
					if (await toggle.isVisible()) {
						await setNav(nav)
					}
					await check(page, `${touch ? 'touch' : 'mouse'} toolbar ${view}${nav ? ' nav' : ''} ${width}`, '.grid-toolbar')
				}
			}
		}
		await toolbar('cull')
		await page.keyboard.press('v')
		await expect(page.locator('.grid-toolbar .mode-label')).toContainText('Browse')
		await toolbar('browse')
		await page.keyboard.press('v')
		await size(1280)
		await grid.getByRole('gridcell', { name: /^IMG_0001,/ }).click()
		const loupe = page.getByRole('dialog', { name: 'Loupe' })
		const guide = loupe.getByRole('dialog', { name: 'How to cull' })
		if (await guide.count() > 0) {
			await guide.getByRole('button', { name: 'Got it' }).click()
		}
		const header = '.photo-loupe__top header.loupe-title-row'
		const hint = loupe.getByRole('dialog', { name: 'Series hint' })
		await expect(hint).toBeVisible()
		for (const width of WIDTHS) {
			await size(width)
			await check(page, `${touch ? 'touch' : 'mouse'} loupe hint ${width}`, header)
		}
		await hint.getByRole('button', { name: 'Got it' }).click()
		for (const view of ['cull', 'browse']) {
			for (const width of WIDTHS) {
				await size(width)
				await check(page, `${touch ? 'touch' : 'mouse'} loupe ${view} ${width}`, header)
				const opener = loupe.locator('.loupe-context__more, .loupe-title-row__name-button').filter({ visible: true })
				if (await opener.count() > 0) {
					await opener.first().click()
					await expect(loupe.locator('.loupe-context__sheet')).toBeVisible()
					await check(page, `${touch ? 'touch' : 'mouse'} loupe sheet ${view} ${width}`, header)
					await opener.first().click()
				}
			}
			await page.keyboard.press('v')
		}
		await context.close()
		await putSettings(page, E2E_SETTINGS).catch(() => {})
	})
}

test.afterAll(() => {
	console.log('FOUND')
	for (const [key, widths] of Object.entries(found)) {
		console.log(`${key}  @ ${[...widths].join(',')}`)
	}
	console.log('END')
})
