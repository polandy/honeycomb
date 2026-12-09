// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { DownloadCheck } from '../../src/api/index.ts'
import type { LoupeSnapshot } from '../../src/trash/delete-flow.ts'

import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { NothingToDownloadError } from '../../src/api/index.ts'
import { useDownloadFlow } from '../../src/download/download-flow.ts'
import { logger } from '../../src/shared/logger.ts'
import { listingEntry, picturesOf } from './logic/listing-entries.ts'

afterEach(() => vi.restoreAllMocks())

const [PAIR, SINGLE, SUNSET] = picturesOf([
	listingEntry(1, '/A/IMG_1.JPG'),
	listingEntry(2, '/A/IMG_1.NEF'),
	listingEntry(3, '/A/IMG_1.NEF.xmp'),
	listingEntry(4, '/B/IMG_2.JPG'),
	listingEntry(5, '/B/SUNSET.JPG'),
])
const COUNTS: DownloadCheck = { pictures: 2, files: 3, skipped: 0, bytes: 3 * 1024 * 1024 }

/** The flow over a view of three pictures, with a check that answers what the test says. */
function downloadFlow(check: () => Promise<DownloadCheck> = async () => COUNTS) {
	const loupe = ref<LoupeSnapshot | null>(null)
	const checked: number[][][] = []
	const started: number[][][] = []
	const toasts: string[] = []
	const errors: string[] = []
	const flow = useDownloadFlow({
		loupe,
		view: () => [PAIR!, SINGLE!, SUNSET!],
		toast: (message) => toasts.push(message),
		error: (message) => errors.push(message),
		check: async (pictures) => {
			checked.push(pictures)
			return check()
		},
		start: (pictures) => started.push(pictures),
	})
	return { flow, loupe, checked, started, toasts, errors }
}

describe('useDownloadFlow', () => {
	// spec: DOWNLOAD-001.15
	it('is busy from the first frame, then starts the download and says what started', async () => {
		const { flow, started, toasts, errors } = downloadFlow()

		const done = flow.download([PAIR!, SINGLE!], false)
		expect(flow.busy.value).toBe(true)
		await done

		expect(flow.busy.value).toBe(false)
		expect(started).toEqual([[[2, 1], [4]]])
		expect(toasts).toEqual(['Downloading 2 photos · 3 MB'])
		expect(errors).toEqual([])
	})

	// spec: DOWNLOAD-001.15
	it('names the files left out', async () => {
		const { flow, toasts } = downloadFlow(async () => ({ ...COUNTS, skipped: 2 }))

		await flow.download([PAIR!], false)

		expect(toasts).toEqual(['Downloading 2 photos · 3 MB · 2 files left out: not readable'])
	})

	// spec: DOWNLOAD-001.15
	it('takes no second press while the check runs', async () => {
		let answer: (counts: DownloadCheck) => void = () => undefined
		const { flow, checked, started } = downloadFlow(() => new Promise((resolve) => (answer = resolve)))

		const first = flow.download([PAIR!], false)
		await flow.download([SINGLE!], false)
		answer(COUNTS)
		await first

		expect(checked).toEqual([[[2, 1]]])
		expect(started).toEqual([[[2, 1]]])
	})

	// spec: DOWNLOAD-001.15
	it('starts nothing when nothing is readable, and says so', async () => {
		const { flow, started, toasts, errors } = downloadFlow(async () => Promise.reject(new NothingToDownloadError('none')))

		await flow.download([PAIR!], false)

		expect(started).toEqual([])
		expect(toasts).toEqual([])
		expect(errors).toEqual(['None of these photos can be read. Nothing was downloaded.'])
		expect(flow.busy.value).toBe(false)
	})

	// spec: DOWNLOAD-001.15
	it('logs a failed check and says nothing was downloaded', async () => {
		const failure = new Error('offline')
		const logged = vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		const { flow, started, errors } = downloadFlow(async () => Promise.reject(failure))

		await flow.download([PAIR!], false)

		expect(started).toEqual([])
		expect(errors).toEqual(['Could not start the download. Nothing was downloaded. Try again.'])
		expect(logged).toHaveBeenCalledWith('Could not check the download', { error: failure })
		expect(flow.busy.value).toBe(false)
	})

	it('downloads nothing for no pictures', async () => {
		const { flow, checked } = downloadFlow()

		await flow.download([], false)

		expect(checked).toEqual([])
		expect(flow.busy.value).toBe(false)
	})

	// spec: DOWNLOAD-001.14
	it('downloads the loupe\'s photo, else the chosen pictures, else the focused tile, with sidecars when asked', async () => {
		const { flow, loupe, checked } = downloadFlow()

		flow.downloadShown([], () => 0, true)
		await flushPromises()
		flow.downloadShown([SUNSET!, SINGLE!], () => 0, false)
		await flushPromises()
		loupe.value = { pictures: [SUNSET!], index: 0 }
		flow.downloadShown([PAIR!], () => 0, false)
		await flushPromises()
		loupe.value = null
		flow.downloadShown([], () => 7, false)
		await flushPromises()

		expect(checked).toEqual([[[2, 1, 3]], [[5], [4]], [[5]]])
	})
})
