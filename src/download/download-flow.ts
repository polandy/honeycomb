// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'
import type { DownloadState, DownloadTicket } from '../api/index.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { LoupeSnapshot } from '../trash/delete-flow.ts'

import { ref, toRaw } from 'vue'
import { DOWNLOAD_STATE, NothingToDownloadError } from '../api/index.ts'
import { downloadIds } from '../logic/download.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'
import { downloadFailedText, downloadStartedText, nothingReadableText } from './download-text.ts'

type Pictures = readonly Picture<ListingEntry>[]

/** What a download reads in the cull and how it reaches the server. */
export interface DownloadFlowContext {
	readonly loupe: Ref<LoupeSnapshot | null>
	readonly view: () => Pictures
	readonly toast: (message: string) => void
	readonly error: (message: string) => void
	readonly check: (pictures: PictureId[][]) => Promise<DownloadTicket>
	readonly start: (ticket: string) => void
	readonly wait: (ticket: string) => Promise<DownloadState>
}

/** The server calls of a download; a test passes fakes. */
export type DownloadApi = Pick<DownloadFlowContext, 'check' | 'start' | 'wait'>

/** Checks the pictures, opens their ticket's download and says it started only once the server sends it, else why nothing did (DOWNLOAD-001.15, .18). */
export function useDownloadFlow(context: DownloadFlowContext) {
	const busy = ref(false)

	/** Downloads `pictures`, busy until the server sends them or nothing started. */
	async function download(pictures: Pictures): Promise<void> {
		if (busy.value || pictures.length === 0) {
			return
		}
		busy.value = true
		try {
			await checkAndStart(downloadIds(pictures))
		} finally {
			busy.value = false
		}
	}

	/** Checks the pictures, then opens the ticket at once and waits for the server's word. */
	async function checkAndStart(ids: PictureId[][]): Promise<void> {
		let ticket: DownloadTicket
		try {
			ticket = await context.check(ids)
		} catch (error) {
			if (error instanceof NothingToDownloadError) {
				context.error(nothingReadableText())
			} else {
				logger.error('Could not check the download', { error })
				context.error(downloadFailedText())
			}
			return
		}
		let state: DownloadState
		try {
			context.start(ticket.ticket)
			state = await context.wait(ticket.ticket)
		} catch (error) {
			logger.error('Could not start the download', { error })
			context.error(downloadFailedText())
			return
		}
		if (state === DOWNLOAD_STATE.started) {
			context.toast(downloadStartedText(ticket))
		} else {
			context.error(state === DOWNLOAD_STATE.unreadable ? nothingReadableText() : downloadFailedText())
		}
	}

	/** Downloads the loupe's photo, else the chosen pictures, else the focused tile (DOWNLOAD-001.14). */
	function downloadShown(chosen: Pictures, focused: () => number): void {
		const loupe = context.loupe.value
		const shown = loupe === null ? context.view()[focused()] : toRaw(loupe.pictures[loupe.index])
		fireAndLog(download(loupe === null && chosen.length > 0 ? chosen : [shown].filter((each) => each !== undefined)), 'The download failed')
	}

	return { busy, download, downloadShown }
}

/** The download flow the cull screens share. */
export type DownloadFlow = ReturnType<typeof useDownloadFlow>
