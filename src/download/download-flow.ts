// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'
import type { DownloadCheck } from '../api/index.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { LoupeSnapshot } from '../trash/delete-flow.ts'

import { ref, toRaw } from 'vue'
import { NothingToDownloadError } from '../api/index.ts'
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
	readonly check: (pictures: PictureId[][]) => Promise<DownloadCheck>
	readonly start: (pictures: PictureId[][]) => void
}

/** The server calls of a download; a test passes fakes. */
export type DownloadApi = Pick<DownloadFlowContext, 'check' | 'start'>

/** Checks the pictures, lets the browser save them and says what started or why nothing did (DOWNLOAD-001.15). */
export function useDownloadFlow(context: DownloadFlowContext) {
	const busy = ref(false)

	/**
	 *
	 */
	async function download(pictures: Pictures, withSidecars: boolean): Promise<void> {
		if (busy.value || pictures.length === 0) {
			return
		}
		busy.value = true
		const ids = downloadIds(pictures, withSidecars)
		try {
			const check = await context.check(ids)
			context.start(ids)
			context.toast(downloadStartedText(check))
		} catch (error) {
			if (error instanceof NothingToDownloadError) {
				context.error(nothingReadableText())
			} else {
				logger.error('Could not check the download', { error })
				context.error(downloadFailedText())
			}
		} finally {
			busy.value = false
		}
	}

	/** Downloads the loupe's photo, else the chosen pictures, else the focused tile (DOWNLOAD-001.14). */
	function downloadShown(chosen: Pictures, focused: () => number, withSidecars: boolean): void {
		const loupe = context.loupe.value
		const shown = loupe === null ? context.view()[focused()] : toRaw(loupe.pictures[loupe.index])
		fireAndLog(download(loupe === null && chosen.length > 0 ? chosen : [shown].filter((each) => each !== undefined), withSidecars), 'The download failed')
	}

	return { busy, download, downloadShown }
}

/** The download flow the cull screens share. */
export type DownloadFlow = ReturnType<typeof useDownloadFlow>
