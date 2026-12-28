// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Schedule } from '../logic/long-press.ts'

import { browserSchedule } from '../shared/browser-schedule.ts'

/** How long the browser gets to take the bytes over before their URL is freed. */
const HAND_OVER_MS = 60_000

/** Hands a file the page made to the browser as a download. */
export function startBlobDownload(bytes: Uint8Array, name: string, type: string, schedule: Schedule = browserSchedule): void {
	const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type }))
	const link = Object.assign(document.createElement('a'), { href: url, download: name })
	document.body.append(link)
	link.click()
	link.remove()
	schedule(() => URL.revokeObjectURL(url), HAND_OVER_MS)
}
