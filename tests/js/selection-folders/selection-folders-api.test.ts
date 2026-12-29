// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import axios from '@nextcloud/axios'
import { afterEach, describe, expect, it } from 'vitest'
import { ApiResponseError } from '../../../src/api/core.ts'
import { currentScan, dismissScan, emptyFolders, folderCandidate, latestScan, listCandidates, pauseScan, readAheadPlace, resumeScan, runScan, saveFolder, pairPhotos, savePairFlags, startScan, stopScan, trashCopies, trashFolder } from '../../../src/selection-folders/selection-folders-api.ts'
import { currentTagRun, dismissTagRun, latestTagRun, pauseTagRun, removeTagRun, resumeTagRun, retryTagRun, runTagRun, startTagRun, stopTagRun } from '../../../src/selection-folders/tag-run-api.ts'
import { copyFacts, scanStatus, tagStatus } from './selection-folders-fixtures.ts'

const BASE = '//index.php/apps/honeycomb/api/v1/selection-folders'
const CANDIDATE = { folderId: 100, path: '/Photos/selektion-a', name: 'selektion-a', photos: 3, kind: 'selection' }

const realAdapter = axios.defaults.adapter

interface Sent { method: string | undefined, url: string | undefined, params: unknown, body: unknown }

/** Answers each request with the next of `answers` and keeps what was sent. */
function answer(...answers: unknown[]): Sent[] {
	const sent: Sent[] = []
	axios.defaults.adapter = async (config) => {
		sent.push({ method: config.method, url: config.url, params: config.params, body: typeof config.data === 'string' ? JSON.parse(config.data) : undefined })
		return { data: answers.length > 1 ? answers.shift() : answers[0], status: 200, statusText: 'OK', headers: {}, config }
	}
	return sent
}

afterEach(() => {
	Object.assign(axios.defaults, { adapter: realAdapter })
})

describe('the candidates', () => {
	// spec: SELFOLDERS-001.2
	it('lists the candidates and refuses a list of another shape', async () => {
		const sent = answer({ folders: [CANDIDATE] }, { folders: [{ ...CANDIDATE, kind: 'other' }] })
		await expect(listCandidates()).resolves.toEqual([CANDIDATE])
		answer({ folders: [{ ...CANDIDATE, kind: 'slideshow' }] })
		await expect(listCandidates()).resolves.toEqual([{ ...CANDIDATE, kind: 'slideshow' }])
		answer({ folders: [{ ...CANDIDATE, kind: 'other' }] })
		expect(sent[0]).toMatchObject({ method: 'get', url: `${BASE}/candidates` })

		await expect(listCandidates()).rejects.toThrow(ApiResponseError)
	})

	// spec: SELFOLDERS-002.34
	it('reads how far the reading ahead is and refuses another shape', async () => {
		const sent = answer({ readAhead: { done: 3, total: 9 } }, { readAhead: null }, { readAhead: { done: '3', total: 9 } }, {})
		await expect(readAheadPlace()).resolves.toEqual({ done: 3, total: 9 })
		expect(sent[0]).toMatchObject({ method: 'get', url: `${BASE}/read-ahead` })
		await expect(readAheadPlace()).resolves.toBeNull()
		await expect(readAheadPlace()).rejects.toThrow(ApiResponseError)
		await expect(readAheadPlace()).rejects.toThrow(ApiResponseError)
	})

	// spec: SELFOLDERS-001.3
	it('asks for an added folder by path', async () => {
		const sent = answer({ ...CANDIDATE, kind: null }, { folderId: 'x' })
		await expect(folderCandidate('/Trips/favourites')).resolves.toEqual({ ...CANDIDATE, kind: null })
		expect(sent[0]).toMatchObject({ method: 'get', url: `${BASE}/folder`, params: { path: '/Trips/favourites' } })

		await expect(folderCandidate('/x')).rejects.toThrow(ApiResponseError)
	})
})

describe('the scan', () => {
	// spec: SELFOLDERS-002.14
	it('starts, runs and stops a scan and checks each status', async () => {
		const sent = answer(scanStatus())

		await expect(startScan([100, 200])).resolves.toEqual(scanStatus())
		await expect(runScan('scan 1')).resolves.toEqual(scanStatus())
		await expect(stopScan('scan1')).resolves.toEqual(scanStatus())

		expect(sent.map(({ method, url, body }) => [method, url, body])).toEqual([['post', `${BASE}/scans`, { folders: [100, 200] }], ['post', `${BASE}/scans/scan%201/run`, undefined], ['post', `${BASE}/scans/scan1/stop`, undefined]])
	})

	// spec: SELFOLDERS-002.14, SELFOLDERS-002.25
	it('refuses a status without its places or level, or with an unknown state or pass', async () => {
		const { level: _level, ...noLevel } = scanStatus()
		answer({ ...scanStatus(), state: 'asleep' }, { ...scanStatus(), pass: 'other' }, { ...scanStatus(), passes: { library: { done: 1 } } }, noLevel)
		await expect(runScan('s')).rejects.toThrow(ApiResponseError)
		await expect(runScan('s')).rejects.toThrow(ApiResponseError)
		await expect(runScan('s')).rejects.toThrow(ApiResponseError)
		await expect(runScan('s')).rejects.toThrow(ApiResponseError)
	})

	// spec: SELFOLDERS-002.15, SELFOLDERS-002.42
	it('pauses, resumes, reads and dismisses the run', async () => {
		const paused = scanStatus({ done: false, state: 'paused' })
		const sent = answer(paused, scanStatus({ done: false }), { scan: paused }, { scan: null }, {}, [])

		await expect(pauseScan('scan 1')).resolves.toEqual(paused)
		await expect(resumeScan('scan1')).resolves.toEqual(scanStatus({ done: false }))
		await expect(currentScan()).resolves.toEqual(paused)
		await expect(currentScan()).resolves.toBeNull()
		await expect(currentScan()).rejects.toThrow(ApiResponseError)
		await dismissScan()

		expect(sent.map(({ method, url }) => [method, url])).toEqual([['post', `${BASE}/scans/scan%201/pause`], ['post', `${BASE}/scans/scan1/resume`], ['get', `${BASE}/scans/run`], ['get', `${BASE}/scans/run`], ['get', `${BASE}/scans/run`], ['delete', `${BASE}/scans/run`]])
	})

	// spec: SELFOLDERS-001.6
	it('reads the last scan with its folders and copies', async () => {
		const folder = { folderId: 100, path: '/s', name: 's', included: true, trip: null, kind: 'slideshow', scanned: true }
		const sent = answer({ scan: scanStatus(), folders: [folder], copies: [copyFacts()] }, { scan: null, folders: [], copies: [] }, { scan: null, folders: [], copies: [{ ...copyFacts(), rule: 'name' }] }, { scan: null, folders: [{ ...folder, kind: 'doubtful' }], copies: [] })
		await expect(latestScan()).resolves.toEqual({ scan: scanStatus(), folders: [folder], copies: [copyFacts()] })
		expect(sent[0]).toMatchObject({ method: 'get', url: `${BASE}/scans/latest` })

		await expect(latestScan()).resolves.toEqual({ scan: null, folders: [], copies: [] })
		await expect(latestScan()).rejects.toThrow(ApiResponseError)
		await expect(latestScan()).rejects.toThrow(ApiResponseError)
	})
})

describe('the choices', () => {
	// spec: SELFOLDERS-003.7, SELFOLDERS-003.10
	it('saves the pair flags and the folder changes', async () => {
		const sent = answer({})

		await savePairFlags(7, { excluded: true })
		await saveFolder(100, { trip: 'Asia 2009' })
		await saveFolder(100, { kind: 'slideshow' })

		expect(sent.map(({ method, url, body }) => [method, url, body])).toEqual([['put', `${BASE}/pairs/7`, { excluded: true }], ['put', `${BASE}/folders/100`, { trip: 'Asia 2009' }], ['put', `${BASE}/folders/100`, { kind: 'slideshow' }]])
	})
})

describe('the files of a pair', () => {
	// spec: SELFOLDERS-003.6, SELFOLDERS-003.14
	it('asks for the file ids and refuses an answer without entries', async () => {
		const entries = [{ fileId: 1, path: '/Photos/a.jpg', mime: 'image/jpeg', etag: 'e1' }]
		const sent: unknown[] = []
		answer((config) => {
			sent.push([config.method, config.url, JSON.parse(config.data as string)])
			return { entries }
		})
		expect(await pairPhotos([1, 10])).toEqual(entries)
		expect(sent).toEqual([['post', `${BASE}/photos`, { fileIds: [1, 10] }]])

		answer(() => ({ entries: [{ path: '/Photos/a.jpg' }] }))
		await expect(pairPhotos([1])).rejects.toThrow(ApiResponseError)
	})
})

describe('the tag run', () => {
	const run = { runId: 'run1', folders: [100], startedAt: 1, entries: [{ folderId: 100, fileId: 10, tags: ['Selektion/a'], action: 'tagged', recordedAt: 1, removedAt: null }] }

	// spec: SELFOLDERS-004.7
	it('reads the run log, refusing an answer of another shape', async () => {
		const sent = answer({ run }, { run: null }, { run: { ...run, entries: [{ fileId: 'x' }] } })

		await expect(latestTagRun()).resolves.toEqual(run)
		await expect(latestTagRun()).resolves.toBeNull()
		await expect(latestTagRun()).rejects.toThrow(ApiResponseError)

		expect(sent[0]).toMatchObject({ method: 'get', url: `${BASE}/tag-runs/latest` })
	})

	// spec: SELFOLDERS-004.17
	it('starts, removes and steers the run on the server, sending no path', async () => {
		const status = tagStatus({ failedCount: 1, failed: [{ fileId: 11, path: '/a/2.jpg', reason: 'unsafe' }], unreached: [{ folderId: 100, fileId: 12 }] })
		const sent = answer(status, status, status, status, status, status, status, { run: status }, { run: null }, {})

		await expect(startTagRun([100], [{ folderId: 100, fileId: 10, path: '/a/1.jpg', tags: ['Selektion/a'] }])).resolves.toEqual(status)
		await expect(removeTagRun([100])).resolves.toEqual(status)
		for (const ask of [runTagRun, pauseTagRun, resumeTagRun, stopTagRun, retryTagRun]) {
			await expect(ask('run 1')).resolves.toEqual(status)
		}
		await expect(currentTagRun()).resolves.toEqual(status)
		await expect(currentTagRun()).resolves.toBeNull()
		await dismissTagRun()

		expect(sent.map(({ method, url, body }) => [method, url, body])).toEqual([
			['post', `${BASE}/tag-runs`, { folders: [100], targets: [{ folderId: 100, fileId: 10, tags: ['Selektion/a'] }] }],
			['post', `${BASE}/tag-runs/removal`, { folders: [100] }],
			...['run', 'pause', 'resume', 'stop', 'retry'].map((ask) => ['post', `${BASE}/tag-runs/run%201/${ask}`, undefined]),
			['get', `${BASE}/tag-runs/run`, undefined],
			['get', `${BASE}/tag-runs/run`, undefined],
			['delete', `${BASE}/tag-runs/run`, undefined],
		])
	})

	// spec: SELFOLDERS-004.17
	it.each([
		['no run', {}],
		['an unknown state', tagStatus({ state: 'lost' as never })],
		['an unknown reason', tagStatus({ failed: [{ fileId: 1, path: '/a', reason: 'other' as never }] })],
		['a photo without its folder', tagStatus({ unreached: [{ fileId: 1 } as never] })],
	])('refuses a status with %s', async (_what, body) => {
		answer(body)
		await expect(runTagRun('run1')).rejects.toThrow(ApiResponseError)
	})
})

describe('the trash step', () => {
	const pair = { copy: [{ fileId: 1, etag: 'e1' }, { fileId: 2, etag: 'e2' }], original: { fileId: 10, etag: 'e10' } }

	// spec: SELFOLDERS-005.4, SELFOLDERS-005.12
	it('posts the pairs and reads each file\'s result and the bytes freed, refusing an answer of another shape', async () => {
		const result = { pairs: [[{ fileId: 1, result: 'trashed' }, { fileId: 2, result: 'trashed' }]], freed: 4200 }
		const sent = answer(result, { pairs: [[{ fileId: 1 }]], freed: 1 }, { pairs: [] })

		await expect(trashCopies([pair])).resolves.toEqual(result)
		expect(sent.map(({ method, url, body }) => [method, url, body])).toEqual([['post', `${BASE}/trash`, { pairs: [pair] }]])
		expect(Object.keys(sent[0]!.body as object)).toEqual(['pairs'])

		await expect(trashCopies([pair])).rejects.toThrow(ApiResponseError)
		await expect(trashCopies([pair])).rejects.toThrow(ApiResponseError)
	})

	// spec: SELFOLDERS-005.4
	it('reads the sidecars of a copy from the latest scan, none when the server lists none', async () => {
		const copy = { ...copyFacts(), sidecars: [{ fileId: 21, etag: 'e21' }] }
		answer({ scan: scanStatus(), folders: [], copies: [copy, copyFacts({ fileId: 2 })] }, { scan: scanStatus(), folders: [], copies: [{ ...copy, sidecars: [{ fileId: 'x' }] }] })

		await expect(latestScan()).resolves.toMatchObject({ copies: [{ fileId: 1, sidecars: [{ fileId: 21, etag: 'e21' }] }, { fileId: 2 }] })
		await expect(latestScan()).rejects.toThrow(ApiResponseError)
	})
})

describe('the folder states', () => {
	// spec: SELFOLDERS-006.7
	it('lists the folders that are really empty and refuses a list of another shape', async () => {
		const sent = answer({ folderIds: [200, 300] }, { folderIds: 'x' })

		await expect(emptyFolders()).resolves.toEqual([200, 300])
		await expect(emptyFolders()).rejects.toBeInstanceOf(ApiResponseError)
		expect(sent[0]).toMatchObject({ method: 'get', url: `${BASE}/folders/empty` })
	})

	// spec: SELFOLDERS-006.8
	it('moves a folder to the trash bin by its id', async () => {
		const sent = answer({ folderId: 200 })

		await expect(trashFolder(200)).resolves.toBeUndefined()

		expect(sent[0]).toMatchObject({ method: 'post', url: `${BASE}/folders/200/trash` })
	})

	// spec: SELFOLDERS-006.3
	it('reads the paths of the originals a folder was tagged with and the path of each sidecar', async () => {
		const folder = { folderId: 100, path: '/Photos/a', name: 'a', included: true, trip: null, kind: 'selection', scanned: true, originals: ['/Trips/x/IMG_1.jpg'] }
		answer({ scan: null, folders: [folder], copies: [{ ...copyFacts(), sidecars: [{ fileId: 9, etag: 'e9', path: '/Photos/a/x.jpg.xmp' }] }] })

		const read = await latestScan()

		expect(read.folders[0]?.originals).toEqual(['/Trips/x/IMG_1.jpg'])
		expect(read.copies[0]?.sidecars).toEqual([{ fileId: 9, etag: 'e9', path: '/Photos/a/x.jpg.xmp' }])
	})

	// spec: SELFOLDERS-006.3
	it('refuses originals that are no list of text', async () => {
		answer({ scan: null, folders: [{ folderId: 100, path: '/a', name: 'a', included: true, trip: null, kind: 'selection', scanned: true, originals: [4] }], copies: [] })

		await expect(latestScan()).rejects.toBeInstanceOf(ApiResponseError)
	})
})
