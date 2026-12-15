// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { DownloadState, DownloadTicket } from '../../src/api/index.ts'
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
const COUNTS: DownloadTicket = { pictures: 2, files: 3, skipped: 0, bytes: 3 * 1024 * 1024, ticket: 'Ab12' }
const FAILED = 'Could not start the download. Nothing was downloaded. Try again.'
const UNREADABLE = 'None of these photos can be read. Nothing was downloaded.'

/** The flow over a view of three pictures, with a check and a wait that answer what the test says; `calls` logs their order. */
function downloadFlow(check: () => Promise<DownloadTicket> = async () => COUNTS, wait: () => Promise<DownloadState> = async () => 'started', start: () => void = () => undefined) {
	const loupe = ref<LoupeSnapshot | null>(null)
	const checked: number[][][] = []
	const started: string[] = []
	const calls: string[] = []
	const toasts: string[] = []
	const errors: string[] = []
	const flow = useDownloadFlow({
		loupe,
		view: () => [PAIR!, SINGLE!, SUNSET!],
		toast: (message) => toasts.push(message),
		error: (message) => errors.push(message),
		check: async (pictures) => {
			checked.push(pictures)
			calls.push('check')
			return check()
		},
		start: (ticket) => {
			calls.push('start')
			start()
			started.push(ticket)
		},
		wait: async (ticket) => {
			calls.push(`wait ${ticket}`)
			return wait()
		},
	})
	return { flow, loupe, checked, started, toasts, errors, calls }
}

describe('useDownloadFlow', () => {
	// spec: DOWNLOAD-001.15
	it('is busy from the first frame, then starts the download and says what started', async () => {
		const { flow, started, toasts, errors } = downloadFlow()

		const done = flow.download([PAIR!, SINGLE!])
		expect(flow.busy.value).toBe(true)
		await done

		expect(flow.busy.value).toBe(false)
		expect(started).toEqual(['Ab12'])
		expect(toasts).toEqual(['Downloading 2 photos · 3 MB'])
		expect(errors).toEqual([])
	})

	// spec: DOWNLOAD-001.15
	it('names the files left out', async () => {
		const { flow, toasts } = downloadFlow(async () => ({ ...COUNTS, skipped: 2 }))

		await flow.download([PAIR!])

		expect(toasts).toEqual(['Downloading 2 photos · 3 MB · 2 files left out: not readable'])
	})

	// spec: DOWNLOAD-001.15
	it('takes no second press while the check runs', async () => {
		let answer: (counts: DownloadTicket) => void = () => undefined
		const { flow, checked, started } = downloadFlow(() => new Promise((resolve) => (answer = resolve)))

		const first = flow.download([PAIR!])
		await flow.download([SINGLE!])
		answer(COUNTS)
		await first

		expect(checked).toEqual([[[2, 1]]])
		expect(started).toEqual(['Ab12'])
	})

	// spec: DOWNLOAD-001.18
	it('opens the ticket as soon as the check answers, then waits, and stays busy while it waits', async () => {
		let answer: (counts: DownloadTicket) => void = () => undefined
		let sent: (state: DownloadState) => void = () => undefined
		const { flow, calls, toasts } = downloadFlow(() => new Promise((resolve) => (answer = resolve)), () => new Promise((resolve) => (sent = resolve)))

		const done = flow.download([PAIR!])
		await flushPromises()
		expect(calls).toEqual(['check'])
		answer(COUNTS)
		await flushPromises()
		expect(calls).toEqual(['check', 'start', 'wait Ab12'])
		expect(toasts).toEqual([])
		expect(flow.busy.value).toBe(true)

		sent('started')
		await done
		expect(toasts).toEqual(['Downloading 2 photos · 3 MB'])
		expect(flow.busy.value).toBe(false)
	})

	// spec: DOWNLOAD-001.18
	it('never says started when the server did not send the download', async () => {
		for (const [state, text] of [['unreadable', UNREADABLE], ['failed', FAILED], ['expired', FAILED], ['waiting', FAILED]] as const) {
			const { flow, toasts, errors } = downloadFlow(async () => COUNTS, async () => state)

			await flow.download([PAIR!])

			expect(toasts).toEqual([])
			expect(errors).toEqual([text])
			expect(flow.busy.value).toBe(false)
		}
	})

	// spec: DOWNLOAD-001.18
	it('logs a page that cannot open the download, waits for nothing and says nothing was downloaded', async () => {
		const failure = new Error('blocked')
		const logged = vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		const { flow, calls, toasts, errors } = downloadFlow(async () => COUNTS, async () => 'started', () => {
			throw failure
		})

		await flow.download([PAIR!])

		expect(calls).toEqual(['check', 'start'])
		expect(toasts).toEqual([])
		expect(errors).toEqual([FAILED])
		expect(logged).toHaveBeenCalledWith('Could not start the download', { error: failure })
	})

	// spec: DOWNLOAD-001.18
	it('logs a failed wait and says nothing was downloaded', async () => {
		const failure = new Error('offline')
		const logged = vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		const { flow, toasts, errors } = downloadFlow(async () => COUNTS, async () => Promise.reject(failure))

		await flow.download([PAIR!])

		expect(toasts).toEqual([])
		expect(errors).toEqual([FAILED])
		expect(logged).toHaveBeenCalledWith('Could not start the download', { error: failure })
	})

	// spec: DOWNLOAD-001.15
	it('starts nothing when nothing is readable, and says so', async () => {
		const { flow, started, toasts, errors } = downloadFlow(async () => Promise.reject(new NothingToDownloadError('none')))

		await flow.download([PAIR!])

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

		await flow.download([PAIR!])

		expect(started).toEqual([])
		expect(errors).toEqual([FAILED])
		expect(logged).toHaveBeenCalledWith('Could not check the download', { error: failure })
		expect(flow.busy.value).toBe(false)
	})

	it('downloads nothing for no pictures', async () => {
		const { flow, checked } = downloadFlow()

		await flow.download([])

		expect(checked).toEqual([])
		expect(flow.busy.value).toBe(false)
	})

	// spec: DOWNLOAD-001.14
	it('downloads the loupe\'s photo, else the chosen pictures, else the focused tile, never with sidecars', async () => {
		const { flow, loupe, checked } = downloadFlow()

		flow.downloadShown([], () => 0)
		await flushPromises()
		flow.downloadShown([SUNSET!, SINGLE!], () => 0)
		await flushPromises()
		loupe.value = { pictures: [SUNSET!], index: 0 }
		flow.downloadShown([PAIR!], () => 0)
		await flushPromises()
		loupe.value = null
		flow.downloadShown([], () => 7)
		await flushPromises()

		expect(checked).toEqual([[[2, 1]], [[5], [4]], [[5]]])
	})
})
