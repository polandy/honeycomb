// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { SelectionFoldersApi, TaggingSeams } from '../../../src/selection-folders/register.ts'
import type { LatestScan, TagRun } from '../../../src/selection-folders/selection-folders-api.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { RequestTimeoutError } from '../../../src/logic/timed-request.ts'
import { SelectionFoldersView, useSelectionFolders } from '../../../src/selection-folders/register.ts'
import { useJobs } from '../../../src/shared/jobs.ts'
import { copyFacts, latestWithEtags, member, noRunCalls, scanStatus } from './selection-folders-fixtures.ts'

const SEL = '/Photos/selektion-trip-a-2010'
const LONELY = '/Photos/Auswahl 2011'
const unused = async () => Promise.reject(new Error('unused'))
const row = (folderId: number, fileId: number, action = 'tagged') => ({ folderId, fileId, tags: action === 'tagged' ? ['Selektion/x'] : [], action, recordedAt: 2, removedAt: null })
const runOf = (...entries: TagRun['entries']): TagRun => ({ runId: 'run1', folders: [100, 200], startedAt: 1, entries })

/** The fixture scan with six more identical copies, so step 2 sends two requests. */
function manyCopies(): LatestScan {
	const scan = latestWithEtags()
	const more = Array.from({ length: 6 }, (_, at) => 20 + at).map((id) => copyFacts({
		fileId: id,
		members: [{ ...member(id, `${SEL}/IMG_${id}.jpg`, `same${id}`), etag: `e${id}` }],
		originals: [{ members: [{ ...member(id + 100, `/Photos/02-city-b/IMG_${id}.jpg`, `same${id}`), etag: `e${id + 100}` }] }],
	}))
	return { ...scan, copies: [...scan.copies, ...more] }
}
const TAGGED_MANY = runOf(...[10, 11, 12, 3, 13, 120, 121, 122, 123, 124, 125].map((id) => row(100, id)), row(200, 5))

/** The fixture scan with six more selection-only photos in folder 200, so step 3 sends two requests. */
function manyLonely(): LatestScan {
	const scan = latestWithEtags()
	const more = Array.from({ length: 5 }, (_, at) => 30 + at).map((id) => copyFacts({ fileId: id, folderId: 200, members: [{ ...member(id, `${LONELY}/IMG_${id}.jpg`), etag: `e${id}` }], rule: null, originals: [] }))
	return { ...scan, copies: [...scan.copies.filter((copy) => copy.folderId === 200), ...more], folders: scan.folders.filter((folder) => folder.folderId === 200).map((folder) => ({ ...folder, originals: ['/Trips/2009 Asia/IMG_1.jpg'] })) }
}
const TAGGED_LONELY = runOf(...[5, 30, 31, 32, 33, 34].map((id) => row(200, id)))

/** The page over a scan and a log, each server call replaceable; every other call is refused. */
async function page(scan: LatestScan, run: TagRun | null, calls: Partial<SelectionFoldersApi>) {
	const reads = { scan: 0 }
	const toasts: string[] = []
	const api: SelectionFoldersApi = {
		candidates: async () => [],
		folder: unused,
		readAhead: async () => null,
		latest: async () => {
			reads.scan += 1
			return scan
		},
		start: unused,
		run: unused,
		stop: unused,
		...noRunCalls(),
		savePair: unused,
		saveFolder: unused,
		startTagRun: unused,
		logTagRun: unused,
		removedTagRun: unused,
		latestTagRun: async () => run,
		places: unused,
		trash: unused,
		move: unused,
		trashFolder: unused,
		emptyFolders: async () => [],
		...calls,
	}
	const seams: TaggingSeams = {
		sidecars: { read: unused, writeTags: unused },
		list: unused,
		pairing: () => ({ rawExtensions: ['dng'], renderedExtensions: ['jpg'], folderMode: { kind: 'same-folder' } }),
		writable: () => true,
		toast: { show: (text) => toasts.push(text), showError: (text) => toasts.push(text) },
		originalsProtected: () => false,
	}
	const module = useSelectionFolders(useJobs(), async () => [], api, seams)
	module.open()
	const wrapper = mount(SelectionFoldersView, { props: { module, listFolders: async () => [] }, attachTo: document.body })
	await flushPromises()
	const footer = () => wrapper.find('[data-step-footer]')
	return { module, wrapper, reads, toasts, footer, text: () => footer().find('[data-step-text]').text() }
}

const buttonIn = (root: ParentNode, label: string) => [...root.querySelectorAll('button')].find((found) => found.textContent.trim() === label)

/** Presses the buttons one after the other, each once the page settled. */
async function press(...labels: string[]) {
	for (const label of labels) {
		buttonIn(document.body, label)!.click()
		await flushPromises()
	}
}

afterEach(() => {
	document.body.replaceChildren()
})

/** Holds each request until `answer` lets the oldest one go on. */
function held() {
	const waiting: (() => void)[] = []
	return {
		wait: () => new Promise<void>((resolve) => {
			waiting.push(resolve)
		}),
		answer: async () => {
			waiting.shift()!()
			await flushPromises()
		},
	}
}

describe('the ends of step 2 in the footer', () => {
	const trashSteps = ['2 · Trash 8 copies', 'Move 8 copies to trash'] as const
	const trashed: SelectionFoldersApi['trash'] = async (pairs) => ({ pairs: pairs.map((pair) => pair.copy.map((file) => ({ fileId: file.fileId, result: 'trashed' }))), freed: 1 })

	// spec: SELFOLDERS-005.11, SELFOLDERS-004.14
	it('counts the copies from the first frame while each request is pending', async () => {
		const requests = held()
		const { text, footer } = await page(manyCopies(), TAGGED_MANY, { trash: async (pairs) => {
			await requests.wait()
			return trashed(pairs)
		} })
		await press(...trashSteps)

		expect(text()).toBe('Moving 0 of 8 photos to trash…')
		expect(buttonIn(footer().element, 'Stop')).toBeDefined()
		await requests.answer()
		expect(text()).toBe('Moving 5 of 8 photos to trash…')
		await requests.answer()
		expect(footer().find('[data-running]').exists()).toBe(false)
	})

	// spec: SELFOLDERS-005.11, SELFOLDERS-004.14
	it('says how many copies moved before Stop', async () => {
		let stop = () => {}
		const { module, text } = await page(manyCopies(), TAGGED_MANY, { trash: async (pairs) => {
			stop()
			return trashed(pairs)
		} })
		stop = module.trashing.stop
		await press(...trashSteps)

		expect(text()).toBe('Stopped: moved 5 of 8 photos to trash')
	})

	// spec: SELFOLDERS-005.11, SELFOLDERS-004.14
	it('says that nothing moved after a failed request, with each copy under Details and Scan again', async () => {
		const { text, footer } = await page(manyCopies(), TAGGED_MANY, { trash: async () => Promise.reject(new Error('down')) })
		await press(...trashSteps)

		expect(text()).toBe('Could not move the copies to trash. Nothing was moved. Try again.')
		expect(buttonIn(footer().element, 'Reload folder')).toBeUndefined()
		await press('Details')
		expect(document.body.querySelector('[data-left-photos]')!.textContent).toContain('016-IMG_3107.jpg: it was not sent')
		expect(buttonIn(document.body.querySelector('[role="dialog"]')!, 'Scan again')).toBeDefined()
	})

	// spec: SELFOLDERS-005.11, SELFOLDERS-004.14
	it('offers only Reload folder without an answer in time, and it reads the scan again', async () => {
		const { text, footer, reads } = await page(manyCopies(), TAGGED_MANY, { trash: async () => Promise.reject(new RequestTimeoutError(90_000)) })
		await press(...trashSteps)

		expect(text()).toBe('No answer in time: it may have run on the server')
		expect(['Details', 'Scan again'].map((label) => buttonIn(footer().element, label))).toEqual([undefined, undefined])
		const before = reads.scan
		buttonIn(footer().element, 'Reload folder')!.click()
		await flushPromises()
		expect(reads.scan).toBe(before + 1)
	})
})

describe('the ends of step 3 in the footer', () => {
	const moveSteps = ['Move into trip folders…', 'Move 6 photos'] as const
	const moved: SelectionFoldersApi['move'] = async (pictures) => pictures.map((files) => files.map((file) => ({ fileId: file.fileId, result: 'moved', replaced: false, path: file.path, newFileId: file.fileId + 5000, etag: 'n' })))
	const start = async () => scanStatus({ finished: [200] })

	// spec: SELFOLDERS-004.14
	it('counts the photos from the first frame while each request is pending', async () => {
		const requests = held()
		const { text } = await page(manyLonely(), TAGGED_LONELY, { start, move: async (pictures) => {
			await requests.wait()
			return moved(pictures)
		} })
		await press(...moveSteps)

		expect(text()).toBe('Moving 0 of 6 photos…')
		await requests.answer()
		expect(text()).toBe('Moving 5 of 6 photos…')
		await requests.answer()
	})

	// spec: SELFOLDERS-004.14
	it('says how many photos moved before Stop', async () => {
		let stop = () => {}
		const { module, text } = await page(manyLonely(), TAGGED_LONELY, { start, move: async (pictures) => {
			stop()
			return moved(pictures)
		} })
		stop = module.moving.stop
		await press(...moveSteps)

		expect(text()).toBe('Stopped: moved 5 of 6 photos')
	})

	// spec: SELFOLDERS-004.14
	it('says that nothing moved after a failed request, and Try again under Details sends the photos again', async () => {
		const sent: number[] = []
		const { text } = await page(manyLonely(), TAGGED_LONELY, { start, move: async (pictures) => {
			sent.push(pictures.length)
			return sent.length === 1 ? Promise.reject(new Error('down')) : moved(pictures)
		} })
		await press(...moveSteps)
		expect(text()).toBe('Could not move the photos. Nothing was moved. Try again.')

		await press('Details')
		expect(document.body.querySelector('[data-left-photos]')!.textContent).toContain('IMG_9.jpg: it was not sent')
		await press('Try again')

		expect(sent).toEqual([5, 5, 1])
		expect(text()).toBe('Moved 6 photos into their trip folders')
	})

	// spec: SELFOLDERS-004.14
	it('offers only Scan again without an answer in time', async () => {
		const started: number[][] = []
		const { text, footer } = await page(manyLonely(), TAGGED_LONELY, { start: async (ids) => {
			started.push([...ids])
			return start()
		}, move: async () => Promise.reject(new RequestTimeoutError(90_000)) })
		await press(...moveSteps)

		expect(text()).toBe('No answer in time: it may have run on the server')
		expect(['Details', 'Reload folder'].map((label) => buttonIn(footer().element, label))).toEqual([undefined, undefined])
		buttonIn(footer().element, 'Scan again')!.click()
		await flushPromises()
		expect(started).toEqual([[200], [200]])
	})

	// spec: SELFOLDERS-006.11
	it('moves nothing when the scan before it is stopped, and shows the stopped scan', async () => {
		let stop = () => {}
		let stopped = false
		const sent: unknown[] = []
		const { module, footer, text, toasts } = await page(manyLonely(), TAGGED_LONELY, {
			start: async () => {
				stop()
				return scanStatus({ done: false, pass: 'copies', finished: [] })
			},
			run: async () => scanStatus({ stopped, finished: [] }),
			stop: async () => {
				stopped = true
				return scanStatus({ stopped, finished: [] })
			},
			move: async (pictures) => {
				sent.push(pictures)
				return moved(pictures)
			},
		})
		stop = module.scan.stop
		await press(...moveSteps)

		expect(sent).toEqual([])
		expect(toasts).toEqual([])
		expect(footer().find('[data-scan-run]').exists()).toBe(true)
		expect(text()).toBe('Scan stopped')
	})
})

describe('a step 1 that failed as a whole', () => {
	const tagSteps = ['1 · Tag 6 photos', 'Tag 6 photos'] as const
	const started = async (): Promise<TagRun> => runOf()

	// spec: SELFOLDERS-005.15
	it('leaves every folder waiting and step 2 locked when the places cannot be read', async () => {
		const { text, wrapper, footer } = await page(latestWithEtags(), null, { startTagRun: started, places: async () => Promise.reject(new Error('down')) })
		await press(...tagSteps)

		expect(text()).toBe('Could not tag the photos. Nothing was tagged. Try again.')
		expect(wrapper.find('[data-folder-state]').exists()).toBe(false)
		expect(wrapper.find('[data-result-card]').exists()).toBe(false)
		expect(footer().find('[data-step-trash]').attributes('aria-disabled')).toBe('true')
		expect(footer().find('[data-step-hint]').text()).toBe('Step 2 unlocks when the tags are written.')
	})
})

describe('the page while the scan is read again', () => {
	// spec: SELFOLDERS-004.14
	it('keeps the footer with its line in place instead of a skeleton', async () => {
		let answer = Promise.resolve(manyCopies())
		const { module, wrapper, text } = await page(manyCopies(), TAGGED_MANY, { latest: () => answer })
		answer = new Promise(() => {})
		module.scan.reload().catch(() => {})
		await flushPromises()

		expect(module.scan.load.value).toBe('loading')
		expect(wrapper.find('[data-skeleton]').exists()).toBe(false)
		expect(text()).toBe('Tagged 12 photos')
	})
})
