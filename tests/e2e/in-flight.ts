// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

const IMAGES = '/api/v1/images/'

/** Watches the image requests of `page` by the browser's own clock; `peak()` is the most that were in flight at once, `requested()` the distinct URLs. */
export async function watchInFlight(page: Page) {
	const session = await page.context().newCDPSession(page)
	await session.send('Network.enable')
	const urls = new Map<string, string>()
	const seen = new Set<string>()
	const events: { time: number, change: 1 | -1 }[] = []
	session.on('Network.requestWillBeSent', ({ requestId, request, timestamp }) => {
		if (request.url.includes(IMAGES)) {
			urls.set(requestId, request.url)
			seen.add(request.url)
			events.push({ time: timestamp, change: 1 })
		}
	})
	const end = ({ requestId, timestamp }: { requestId: string, timestamp: number }) => {
		if (urls.delete(requestId)) {
			events.push({ time: timestamp, change: -1 })
		}
	}
	session.on('Network.loadingFinished', end)
	session.on('Network.loadingFailed', end)
	return {
		requested: () => seen.size,
		peak: () => {
			let open = 0
			let peak = 0
			// An end before a start at the same instant frees its slot first.
			for (const { change } of [...events].sort((a, b) => a.time - b.time || a.change - b.change)) {
				open += change
				peak = Math.max(peak, open)
			}
			return peak
		},
	}
}
