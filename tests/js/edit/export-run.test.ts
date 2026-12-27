// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ManyResult } from '../../../src/edit/export-run.ts'
import type { SourceEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'
import type { RunFaults } from './export-run-fakes.ts'

import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shallowRef } from 'vue'
import { ExportError } from '../../../src/api/index.ts'
import { endsRun, manyFailureText } from '../../../src/edit/export-many-text.ts'
import { ExportRenderError } from '../../../src/edit/export-render.ts'
import { runMany } from '../../../src/edit/export-run.ts'
import { ExportLoadError } from '../../../src/edit/export-source.ts'
import { EditingUnavailableError } from '../../../src/edit/webgl-support.ts'
import { logger } from '../../../src/shared/logger.ts'
import { COORDINATE, fullJpeg } from '../../fixtures/edit/export/originals.ts'
import { listingEntry, pictureOf } from '../logic/listing-entries.ts'
import { deferred, exposed, fakeEditContext, photo, writeOf } from './edit-fakes.ts'
import { fakeRun, RUN_OPTIONS } from './export-run-fakes.ts'

beforeEach(() => void vi.spyOn(logger, 'warn').mockImplementation(() => undefined))
afterEach(() => vi.restoreAllMocks())

const OFFLINE = { isAxiosError: true }
const video = (id: number) => pictureOf(listingEntry(id, `/P/CLIP_${id}.MP4`, { mime: 'video/mp4' }))

/** A run over fakes. */
function setup(faults: RunFaults = {}, fake: Parameters<typeof fakeEditContext>[0] = {}) {
	const run = fakeRun(faults)
	const { context, calls } = fakeEditContext(fake)
	const stop = new AbortController()
	const answers: ManyResult[] = []
	const start = (pictures: Parameters<typeof runMany>[0], options: Partial<Parameters<typeof runMany>[1]> = {}, deps: Partial<Parameters<typeof runMany>[2]> = {}) => runMany(pictures, { ...RUN_OPTIONS, ...options }, { context, mayWrite: () => true, signal: stop.signal, onAnswer: (answer) => void answers.push(answer), ...run.seams, ...deps })
	return { ...run, context, calls, stop, answers, start }
}
const namesOf = ({ written }: Pick<ManyResult, 'written'>) => written.map(({ name }) => name)
const failuresOf = ({ failed }: ManyResult) => failed.map(({ picture, reason }) => `${picture.baseName}: ${reason}`)

describe('the export of several photos', () => {
	// spec: EDIT-008.16
	it('loads, renders and stores one photo after the other, and frees each before the next is loaded', async () => {
		const { start, order, sent, inMemory } = setup({}, { stored: new Map([[1, exposed(1)]]) })
		const result = await start([photo(1), photo(2), photo(3)])

		expect(order).toEqual([1, 2, 3].flatMap((id) => [`load IMG_${id}`, `render IMG_${id} 600x400 90`, `free IMG_${id}`, `store IMG_${id}-${id === 1 ? 'edited' : 'export'}.jpg`]))
		expect(inMemory()).toEqual({ open: 0, most: 1 })
		expect(sent.map(({ folder }) => folder)).toEqual(['/Prints', '/Prints', '/Prints'])
		expect(namesOf(result)).toEqual(['IMG_1-edited.jpg', 'IMG_2-export.jpg', 'IMG_3-export.jpg'])
		expect(result).toMatchObject({ failed: [], left: [], stopped: false, ended: false })
	})

	// spec: EDIT-008.4
	it('renders each photo as large as the device can, by edge and by area', async () => {
		const { start, order, context } = setup({ sizes: { IMG_1: { width: 7728, height: 5152 }, IMG_2: { width: 12000, height: 8000 }, IMG_3: { width: 16384, height: 1024 } } })
		await start([photo(1, { width: 7728, height: 5152 }), photo(2, { width: 12000, height: 8000 }), photo(3, { width: 16384, height: 1024 })], {}, { context: { ...context, canvasLimit: () => ({ edge: 8192, area: 24_000_000 }) } })

		expect(order.filter((step) => step.startsWith('render'))).toEqual(['render IMG_1 6000x4000 90', 'render IMG_2 6000x4000 90', 'render IMG_3 8192x512 90'])
	})

	// spec: EDIT-008.16
	it('gives names that clash inside the selection counters, and reports the names of the server', async () => {
		const same = (id: number, folder: string) => pictureOf(listingEntry(id, `/${folder}/IMG_1.JPG`, { width: 600, height: 400 }))
		const { start, sent } = setup({ rename: (name) => (name === 'IMG_1-export.jpg' ? 'IMG_1-export-2.jpg' : name) })
		const result = await start([same(1, 'A'), same(2, 'B'), same(3, 'C')])

		expect(sent.map(({ name }) => name)).toEqual(['IMG_1-export.jpg', 'IMG_1-export-3.jpg', 'IMG_1-export-4.jpg'])
		expect(namesOf(result)).toEqual(['IMG_1-export-2.jpg', 'IMG_1-export-3.jpg', 'IMG_1-export-4.jpg'])
	})

	/** A run into a folder whose listing is answered as told. */
	const intoFolder = (listEntries: () => Promise<unknown>, faults: RunFaults = {}) => {
		const all = setup(faults)
		const context = { ...all.context, app: { ...all.context.app, listEntries: listEntries as never } } // cast: only the paths are read
		return { ...all, start: () => all.start([photo(1), photo(2)], {}, { context }) }
	}

	// spec: EDIT-008.16, EDIT-008.18
	it('never gives a copy the name of a RAW in the folder', async () => {
		const { start } = intoFolder(async () => ({ entries: [{ path: '/Prints/img_1-EXPORT.nef' }, { path: '/Prints/IMG_2.NEF' }] }))

		expect(namesOf(await start())).toEqual(['IMG_1-export-2.jpg', 'IMG_2-export.jpg'])
	})

	// spec: EDIT-008.16, EDIT-008.18
	it('goes on when the folder cannot be listed, and names a photo the server refuses beside a RAW', async () => {
		const { start } = intoFolder(() => Promise.reject(new Error('down')), { store: { 'IMG_1-export.jpg': () => new ExportError('pairs-with-raw') } })
		const result = await start()

		expect(failuresOf(result)).toEqual(['IMG_1: The copy would pair with a RAW of the same name'])
		expect([namesOf(result), result.ended]).toEqual([['IMG_2-export.jpg'], false])
	})

	// spec: EDIT-008.16
	it('ends after the photo in flight once it is stopped', async () => {
		const gate = deferred<void>()
		const { start, stop, order } = setup({ hold: ({ name }) => (name.startsWith('IMG_2') ? gate.promise : Promise.resolve()) })
		const running = start([photo(1), photo(2), photo(3)])
		await flushPromises()
		stop.abort()
		await flushPromises()
		expect(order.at(-1)).toBe('store IMG_2-export.jpg')
		gate.resolve()
		const result = await running

		expect(namesOf(result)).toEqual(['IMG_1-export.jpg', 'IMG_2-export.jpg'])
		expect(result).toMatchObject({ stopped: true, failed: [], left: [{ baseName: 'IMG_3' }] })
		expect(order).not.toContain('load IMG_3')
	})

	it('is not stopped when the stop comes with the last photo', async () => {
		const gate = deferred<void>()
		const { start, stop } = setup({ hold: () => gate.promise })
		const running = start([photo(1)])
		await flushPromises()
		stop.abort()
		gate.resolve()

		expect(await running).toMatchObject({ stopped: false, written: [{ name: 'IMG_1-export.jpg' }], left: [] })
	})

	// spec: EDIT-008.16
	it('reports a photo that fails by name and goes on with the rest', async () => {
		const { start, inMemory } = setup({
			load: { IMG_1: () => new ExportLoadError('not-loaded'), IMG_2: () => new ExportLoadError('not-decoded') },
			originals: { IMG_3: fullJpeg(true).slice(0, 40) },
			render: { IMG_4: () => new ExportRenderError('no pixels') },
			store: { 'IMG_5-export.jpg': () => new ExportError('too-large') },
		}, { read: async ({ baseName }) => (baseName === 'IMG_6' ? { failed: 'locked' } : { edit: writeOf(null) }) })
		const result = await start([1, 2, 3, 4, 5, 6, 7].map((id) => photo(id)))

		expect(failuresOf(result)).toEqual([
			'IMG_1: The photo could not be loaded',
			'IMG_2: This browser cannot open the photo',
			'IMG_3: The photo\'s file is damaged',
			'IMG_4: This device could not create the copy',
			'IMG_5: The copy is too large for your server',
			expect.stringMatching(/^IMG_6: .+/),
		])
		expect(namesOf(result)).toEqual(['IMG_7-export.jpg'])
		expect(result.ended).toBe(false)
		expect(inMemory()).toEqual({ open: 0, most: 1 })
	})

	// spec: EDIT-008.16
	it.each([
		['a full quota', { store: { 'IMG_2-export.jpg': () => new ExportError('quota') } }, 'Your storage is full'],
		['a folder that is gone', { store: { 'IMG_2-export.jpg': () => new ExportError('folder-not-found') } }, 'The folder is gone'],
		['a folder that is read only', { store: { 'IMG_2-export.jpg': () => new ExportError('folder-not-writable') } }, 'You may not save files in this folder'],
		['a connection lost at the upload', { store: { 'IMG_2-export.jpg': () => new ExportError('offline') } }, 'No connection'],
		['an answer that never came', { store: { 'IMG_2-export.jpg': () => new ExportError('unconfirmed') } }, 'The server did not answer. The copy may be in the folder already'],
		['a connection lost at the load', { load: { IMG_2: () => new ExportLoadError('offline') } }, 'No connection'],
		['a device without WebGL', { load: { IMG_2: () => new EditingUnavailableError('gone') } }, 'Export is not available in this browser'],
	] as [string, RunFaults, string][])('ends with %s, as every further photo would fail', async (_what, faults, reason) => {
		const { start, order } = setup(faults)
		const result = await start([photo(1), photo(2), photo(3), photo(4)])

		expect(namesOf(result)).toEqual(['IMG_1-export.jpg'])
		expect(failuresOf(result)).toEqual([`IMG_2: ${reason}`])
		expect(result).toMatchObject({ ended: true, stopped: false, left: [{ baseName: 'IMG_3' }, { baseName: 'IMG_4' }] })
		expect(order).not.toContain('load IMG_3')
	})

	// spec: EDIT-008.19
	it('names a photo of a share without download and exports the rest', async () => {
		const { start } = setup({ load: { IMG_1: () => new ExportLoadError('no-download') } })
		const result = await start([photo(1), photo(2)])

		expect(failuresOf(result)).toEqual(['IMG_1: The photo is in a share without download, or it is gone'])
		expect(namesOf(result)).toEqual(['IMG_2-export.jpg'])
		expect(result.ended).toBe(false)
	})

	// spec: EDIT-008.16
	it('ends when the edit cannot be read without a connection', async () => {
		const { start } = setup({}, { read: async () => ({ failed: 'unreachable' }) })
		const result = await start([photo(1), photo(2)])

		expect(failuresOf(result)).toEqual(['IMG_1: No connection'])
		expect(result).toMatchObject({ ended: true, left: [{ baseName: 'IMG_2' }] })
	})

	// spec: EDIT-008.16
	it('leaves out videos, photos in Immich and read-only photos, each with its reason', async () => {
		const { etag: _etag, ...asset } = photo(8).rendered!
		const inImmich: Picture<SourceEntry> = { ...photo(8), rendered: asset, sidecars: [] }
		const { start, order } = setup()
		const result = await start([video(1), photo(2), inImmich, photo(3)], {}, { mayWrite: ({ baseName }) => baseName !== 'IMG_3' })

		expect(result.skipped.map(({ picture, reason }) => `${picture.baseName} ${reason}`)).toEqual(['CLIP_1 video', 'IMG_8 noSidecar', 'IMG_3 readOnly'])
		expect(namesOf(result)).toEqual(['IMG_2-export.jpg'])
		expect(order.filter((step) => step.startsWith('load'))).toEqual(['load IMG_2'])
	})

	// spec: EDIT-008.16
	it('exports a photo smaller than the size at its own', async () => {
		const { start, order } = setup({ sizes: { IMG_1: { width: 4000, height: 3000 } } }, { read: async () => ({ edit: { ...writeOf(null), size: { width: 4000, height: 3000 } } }) })
		const result = await start([photo(1), photo(2)], { size: '2560', quality: 'small' })

		expect(order.filter((step) => step.startsWith('render'))).toEqual(['render IMG_1 2560x1920 80', 'render IMG_2 600x400 80'])
		expect(result.failed).toEqual([])
	})

	// spec: EDIT-008.16
	it('waits for an edit that is still being saved before it loads the photo', async () => {
		const saved = deferred<void>()
		const { context, order, start } = setup()
		const pending = shallowRef(1)
		const running = start([photo(1)], {}, { context: { ...context, pending, flush: async () => {
			order.push('flush')
			await saved.promise
			pending.value = 0
		} } })
		await flushPromises()
		expect(order).toEqual(['flush'])
		saved.resolve()
		await running

		expect(order.slice(0, 2)).toEqual(['flush', 'load IMG_1'])
	})

	it('writes the location only where it is kept', async () => {
		const latitude = COORDINATE[5]
		const kept = async (removeLocation: boolean) => {
			const { start, sent } = setup()
			await start([photo(1)], { removeLocation })
			return Buffer.from(sent[0]!.bytes).includes(Buffer.from(Uint32Array.of(latitude).buffer))
		}

		expect([await kept(false), await kept(true)]).toEqual([true, false])
	})

	it('tells its start with everything left, then every answer', async () => {
		const { start, answers } = setup()
		await start([photo(1), photo(2)])

		expect(answers.map(({ written, left }) => [written.length, left.length])).toEqual([[0, 2], [1, 1], [2, 0]])
	})

	it('answers a selection without a photo at once', async () => {
		const { start, order } = setup()

		expect(await start([video(1)])).toMatchObject({ written: [], failed: [], left: [], skipped: [{ reason: 'video' }] })
		expect(order).toEqual([])
	})
})

describe('a failure of a photo', () => {
	it.each([
		['a refused name', new ExportError('name'), 'The server does not allow this name', false],
		['a storage failure', new ExportError('storage'), 'The server could not save the copy', false],
		['an unknown error', new Error('odd'), 'The photo could not be loaded', false],
		['a request without an answer', OFFLINE, 'No connection', true],
	])('is told in the user\'s words: %s', (_what, error, text, isEnd) => {
		expect([manyFailureText(error), endsRun(error)]).toEqual([text, isEnd])
	})
})
