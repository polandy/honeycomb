// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DownloadState } from '../api/index.ts'
import type { Schedule } from '../logic/long-press.ts'

import { DOWNLOAD_STATE } from '../api/index.ts'
import { logger } from '../shared/logger.ts'

/** How often the page asks whether the server sends the download. */
export const DOWNLOAD_POLL_MS = 500
/** How long the page waits for the browser to fetch the ticket: its server lifetime of 60 s and a margin. */
export const DOWNLOAD_WAIT_MS = 70_000

/** Asks `read` every poll interval until the ticket is no longer waiting; after the wait it counts as expired (DOWNLOAD-001.18). */
export async function waitForDownload(read: () => Promise<DownloadState>, schedule: Schedule): Promise<DownloadState> {
	for (let polls = 0; polls < DOWNLOAD_WAIT_MS / DOWNLOAD_POLL_MS; polls++) {
		await new Promise<void>((resolve) => schedule(resolve, DOWNLOAD_POLL_MS))
		const state = await read().catch((error: unknown) => {
			logger.warn('Could not read the download\'s state', { error })
			return DOWNLOAD_STATE.waiting
		})
		if (state !== DOWNLOAD_STATE.waiting) {
			return state
		}
	}
	return DOWNLOAD_STATE.expired
}
