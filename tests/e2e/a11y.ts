// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import AxeBuilder from '@axe-core/playwright'
import { expect } from '@playwright/test'

/** The light and the dark theme, as the browser reports them to Nextcloud. */
export const SCHEMES = ['light', 'dark'] as const

/** The rule sets the scan runs (ADR 0073). */
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa']
const GATED_IMPACTS = new Set(['moderate', 'serious', 'critical'])
/** Nextcloud's own header is not honeycomb's to fix. */
const OUTSIDE_THE_APP = '#header'
/** Faults known and on `TODO.md`, by rule and element; the scan skips them until the item is done. */
const KNOWN: readonly { rule: string, selector: string }[] = []

/** Waits until the transitions running on the page have ended, as a dialog fading in has the contrast of its opacity. */
export async function settled(page: Page): Promise<void> {
	await page.evaluate(async () => {
		// Vue starts an enter transition two frames after it mounts the element.
		await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
		// An endless animation (a spinner) never ends, so only finite ones are awaited; a cancelled one has ended too.
		await Promise.allSettled(document.getAnimations().filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime)).map((animation) => animation.finished))
	})
}

/** The smallest text a user reads, in CSS pixels. */
const MIN_FONT_PX = 12

/** The visible text of the open screen set below the minimum size, one line each; Nextcloud's own header is left out. */
async function smallTextFaults(page: Page, screen: string): Promise<string[]> {
	return page.evaluate(({ minimum, outside, name }) => {
		const faults = new Set<string>()
		const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
		for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
			const element = node.parentElement
			if (element === null || !node.textContent?.trim() || element.closest(outside) || element.closest('script, style')) {
				continue
			}
			const style = getComputedStyle(element)
			if (style.visibility !== 'hidden' && style.display !== 'none' && parseFloat(style.fontSize) < minimum) {
				faults.add(`${name}: text of ${style.fontSize} (under ${minimum}px) at ${element.tagName.toLowerCase()}.${[...element.classList].join('.')}`)
			}
		}
		return [...faults]
	}, { minimum: MIN_FONT_PX, outside: OUTSIDE_THE_APP, name: screen })
}

/** The moderate, serious or critical faults axe-core finds on the open screen, one line each. */
export async function accessibilityFaults(page: Page, screen: string): Promise<string[]> {
	await settled(page)
	const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).exclude(OUTSIDE_THE_APP).analyze()
	const small = await smallTextFaults(page, screen)
	return [...small, ...results.violations
		.filter((violation) => GATED_IMPACTS.has(violation.impact ?? ''))
		.flatMap((violation) => violation.nodes
			.filter((node) => !KNOWN.some((known) => known.rule === violation.id && node.target.join(' ') === known.selector))
			.map((node) => `${screen}: ${violation.id} (${violation.impact}) at ${node.target.join(' ')} ${node.html}: ${node.failureSummary ?? violation.help}`))]
}

/** Fails the test, but goes on to the next screen, with every moderate, serious or critical fault on the open screen. */
export async function expectAccessible(page: Page, screen: string): Promise<void> {
	expect.soft(await accessibilityFaults(page, screen), `accessibility faults on ${screen}`).toEqual([])
}
