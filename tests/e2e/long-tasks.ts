// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

/** Records the duration of every long task from now on in `window.longTasks`. */
export async function watchLongTasks(page: Page) {
	await page.evaluate(() => {
		const durations: number[] = []
		const observer = new PerformanceObserver((list) => durations.push(...list.getEntries().map((entry) => entry.duration)))
		observer.observe({ type: 'longtask' })
		Object.assign(window, { longTasks: { durations, observer } })
	})
}

/** The longest task since `watchLongTasks`, read after the next two frames, undelivered entries taken too. */
export async function longestTask(page: Page): Promise<number> {
	return page.evaluate(() => new Promise<number>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => {
		const { durations, observer } = Reflect.get(window, 'longTasks') as { durations: number[], observer: PerformanceObserver }
		resolve(Math.max(0, ...durations, ...observer.takeRecords().map((entry) => entry.duration)))
	}))))
}
