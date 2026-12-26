// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { storeExport } from '../../../src/api/index.ts'
import type { EditSource } from '../../../src/edit/edit-source.ts'
import type { RenderLimit } from '../../../src/logic/edit/export-size.ts'
import type { EditSettings } from '../../../src/logic/edit/schema.ts'
import type { Size } from '../../../src/logic/loupe-zoom.ts'

import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { ExportError } from '../../../src/api/index.ts'
import { ExportRenderError } from '../../../src/edit/export-render.ts'
import { ExportLoadError } from '../../../src/edit/export-source.ts'
import { useExport } from '../../../src/edit/use-export.ts'
import { EditingUnavailableError } from '../../../src/edit/webgl-support.ts'
import { neutral } from '../../../src/logic/edit/schema.ts'
import { DEFAULT_PAIRING_SETTINGS } from '../../../src/logic/pairing.ts'
import { logger } from '../../../src/shared/logger.ts'
import { buildJpeg, fullJpeg, JFIF } from '../../fixtures/edit/export/originals.ts'
import { fakeScheduler } from '../fake-scheduler.ts'
import { listingEntry, pictureOf } from '../logic/listing-entries.ts'
import { deferred, exposed, fakeEditContext, NO_CHANGE, photo, SIZE, squareLimit, writeOf } from './edit-fakes.ts'

const NEUTRAL = neutral({ kind: 'rendered' })
const SEPARATE = { ...DEFAULT_PAIRING_SETTINGS, folderMode: { kind: 'separate-subfolders', rawSubfolder: 'RAW', renderedSubfolder: 'JPG' } } as const
const LARGE: Size = { width: 6000, height: 4000 }
const scopes: { stop: () => void }[] = []
beforeEach(() => void vi.spyOn(logger, 'warn').mockImplementation(() => undefined))
afterEach(() => {
	scopes.splice(0).forEach((scope) => scope.stop())
	vi.restoreAllMocks()
})

/** A source of the size whose close is recorded. */
function sourceOf(size: Size, closed: string[] = [], full: Size = size): EditSource {
	return { kind: 'rendered', ...full, pixels: { ...size, close: () => void closed.push('closed') }, aux: { at: () => ({}) } as never }
}

interface Options {
	fake?: Parameters<typeof fakeEditContext>[0]
	/** The size of the loaded pixels and of the whole photo. */
	pixels?: Size
	full?: Size
	limit?: RenderLimit
	original?: Uint8Array
	load?: () => Promise<{ source: EditSource, original: Uint8Array }>
	render?: (size: Size, quality: number) => Promise<Uint8Array>
	download?: () => void
	/** The answer to an upload; stores under the asked name without it. */
	store?: (copy: Copy, request: { signal?: AbortSignal, onProgress?: (share: number) => void }) => Promise<Stored>
	/** The names each folder holds; a folder that is missing rejects as gone. */
	folders?: Record<string, string[]>
	/** Answers a listing in place of `folders`. */
	list?: (path: string) => Promise<{ entries: { path: string }[] }>
	/** Whether the exported file is in the shown folder. */
	isListed?: (folder: string) => boolean
	offersUndo?: boolean
	undone?: { isGone: boolean, text: string }
}

type Copy = Parameters<typeof storeExport>[0]
type Stored = Awaited<ReturnType<typeof storeExport>>
const GONE = { isAxiosError: true, response: { status: 404, data: { error: 'folder-not-found' } } }

/** An export over fakes that records each step in its order. */
function exporting({ fake = {}, pixels = SIZE, full = pixels, limit = squareLimit(16384), original = fullJpeg(true), load, render, download, store, folders = { '/P': ['IMG_1.JPG'] }, list, isListed = (folder) => folder === '/P', offersUndo = true, undone = { isGone: true, text: 'undone' } }: Options = {}) {
	const { context, calls } = fakeEditContext(fake)
	const order: string[] = []
	const closed: string[] = []
	const said: string[] = []
	const actions: ({ label: string, run: () => void } | null)[] = []
	const sent: Copy[] = []
	const listed: string[] = []
	const reloads: string[] = []
	const undid: Stored[] = []
	const saved: { bytes: Uint8Array, name: string }[] = []
	const signals: AbortSignal[] = []
	const guards: (() => boolean)[] = []
	const scheduler = fakeScheduler()
	let report: (loaded: number, total: number | null) => void = () => undefined
	const scope = effectScope()
	scopes.push(scope)
	const own = scope.run(() => useExport({
		context: {
			...context,
			canvasLimit: () => limit,
			app: {
				...context.app,
				flushWrites: async () => void order.push('flush'),
				reloadFolder: () => void reloads.push('reload'),
				listEntries: async (path) => {
					listed.push(path)
					if (list !== undefined) {
						return await list(path) as never // cast: only the paths are read
					}
					const names = folders[path]
					if (names === undefined) {
						throw GONE
					}
					return { entries: names.map((name) => ({ path: `${path === '/' ? '' : path}/${name}` })), truncated: false } as never // cast: only the paths are read
				},
			},
			read: async (picture) => {
				order.push('read')
				const answer = await context.read(picture)
				return 'edit' in answer ? { ...answer, edit: { ...answer.edit, size: full } } : answer
			},
		},
		say: (text, action = null) => {
			said.push(text)
			actions.push(action)
		},
		isListed,
		offersUndo: () => offersUndo,
		undo: async (stored) => {
			undid.push(stored)
			return undone
		},
		store: async (copy, request = {}) => {
			sent.push(copy)
			return store === undefined ? { fileId: 50, etag: 'e', path: `${copy.folder}/${copy.name}`, name: copy.name } : store(copy, request)
		},
		loadSource: async (_picture, options) => {
			order.push(`load ${options.limit?.edge}`)
			signals.push(options.signal!)
			report = options.onProgress!
			return load === undefined ? { source: sourceOf(pixels, closed, full), original } : load()
		},
		render: async (_source, _settings, size, quality) => {
			order.push(`render ${size.width}x${size.height} ${quality}`)
			return render === undefined ? buildJpeg(size.width, size.height, [JFIF]) : render(size, quality)
		},
		download: (bytes, name) => {
			download?.()
			saved.push({ bytes, name })
		},
		schedule: scheduler.schedule,
		guardLeaving: (isActive) => void guards.push(isActive),
	}))!
	const open = async (picture = photo(1, { ...full }), target: 'download' | 'folder' = 'download') => {
		own.open(picture)
		own.setTarget(target)
		await flushPromises()
	}
	return { own, isGuarded: () => guards.some((isActive) => isActive()), errors: calls.errors, open, order, closed, said, actions, sent, listed, reloads, undid, saved, signals, scheduler, calls, progress: (loaded: number, total: number | null) => report(loaded, total) }
}

describe('opening the export', () => {
	// spec: EDIT-008.1
	it.each([['A photo with an edit', new Map([[1, exposed(1)]]), 'IMG_1-edited'], ['one without', new Map<number, EditSettings>(), 'IMG_1-export'], ['one whose sidecar holds only neutral settings', new Map([[1, NEUTRAL]]), 'IMG_1-export']])('starts with the defaults: %s', async (_what, stored, name) => {
		const { own, open } = exporting({ fake: { stored } })
		await open()

		expect(own.state.value).toBe('ready')
		expect(own.options).toEqual({ name, size: 'original', quality: 'high', removeLocation: false })
	})

	// spec: EDIT-008.2
	it('waits for the writes on their way, then reads the edit, loads the photo and renders', async () => {
		const { open, order } = exporting({ limit: squareLimit(8192) })
		await open()

		expect(order).toEqual(['flush', 'read', 'load 8192', 'render 600x400 90'])
	})

	it('keeps a name typed before the edit was read', async () => {
		const read = deferred<{ edit: ReturnType<typeof writeOf> }>()
		const { own, open } = exporting({ fake: { read: () => read.promise } })
		await open()
		expect(own.options.name).toBe('IMG_1-export')
		own.set({ name: 'harbour' })
		read.resolve({ edit: writeOf(exposed(1)) })
		await flushPromises()

		expect(own.options.name).toBe('harbour')
	})

	it('starts afresh for the next photo', async () => {
		const { own, open } = exporting()
		await open()
		own.set({ name: 'mine', quality: 'small', removeLocation: true })
		own.close()
		await open(photo(2))

		expect(own.options).toEqual({ name: 'IMG_2-export', size: 'original', quality: 'high', removeLocation: false })
	})

	it('does nothing while it is open', async () => {
		const { own, open, order } = exporting()
		await open()
		const steps = order.length
		await open(photo(2))

		expect(own.picture.value?.baseName).toBe('IMG_1')
		expect(order).toHaveLength(steps)
	})
})

describe('the size of the copy', () => {
	const crop = { cx: 1500, cy: 1000, w: 3000, h: 2000, angle: 0 }

	// spec: EDIT-008.3
	it('shows as soon as the edit is read, and gets its bytes when the render is ready', async () => {
		const loaded = deferred<{ source: EditSource, original: Uint8Array }>()
		const { own, open, saved } = exporting({ full: LARGE, load: () => loaded.promise })
		await open()
		expect(own.summary.value).toEqual({ size: LARGE, bytes: null })
		own.set({ size: '2560' })
		expect(own.summary.value).toEqual({ size: { width: 2560, height: 1707 }, bytes: null })

		loaded.resolve({ source: sourceOf(LARGE), original: fullJpeg(true) })
		await flushPromises()
		const { bytes } = own.summary.value
		own.run()
		expect(saved.map((each) => each.bytes.length)).toEqual([bytes])
	})

	// spec: EDIT-008.3, EDIT-008.4
	it('follows the crop, and lists no size above the cropped photo', async () => {
		const { own, open } = exporting({ pixels: LARGE, fake: { stored: new Map([[1, { ...NO_CHANGE, crop }]]) } })
		await open()

		expect(own.summary.value.size).toEqual({ width: 3000, height: 2000 })
		expect(own.sizes.value.map(({ id }) => id)).toEqual(['original', '2560', '1600'])
		const small = exporting({ pixels: { width: 2400, height: 1600 }, full: LARGE, fake: { stored: new Map([[1, { ...NO_CHANGE, crop }]]) } })
		await small.open()
		expect(small.own.summary.value.size).toEqual({ width: 1200, height: 800 })
		expect(small.own.sizes.value.map(({ id }) => id)).toEqual(['original'])
	})

	// spec: EDIT-008.4
	it('is at most what the device renders', async () => {
		const { own, open, order } = exporting({ pixels: { width: 4096, height: 2731 }, full: LARGE, limit: squareLimit(4096) })
		await open()

		expect(own.summary.value.size).toEqual({ width: 4096, height: 2731 })
		expect(order.at(-1)).toBe('render 4096x2731 90')
	})

	// spec: EDIT-008.4
	it('shows and renders the largest size of a device that is short of area, not of edge', async () => {
		const { own, open, order } = exporting({ pixels: LARGE, limit: { edge: 16384, area: 6_000_000 } })
		await open()

		expect(own.summary.value.size).toEqual({ width: 3000, height: 2000 })
		expect(order.at(-1)).toBe('render 3000x2000 90')
	})

	it('falls back to Original when the loaded picture is smaller than the chosen size', async () => {
		const loaded = deferred<{ source: EditSource, original: Uint8Array }>()
		const { own, open, order } = exporting({ full: LARGE, load: () => loaded.promise })
		await open()
		own.set({ size: '2560' })
		loaded.resolve({ source: sourceOf({ width: 1620, height: 1080 }, [], LARGE), original: fullJpeg(true) })
		await flushPromises()

		expect(own.options.size).toBe('original')
		expect(order.at(-1)).toBe('render 1620x1080 90')
	})

	it('is not named for a RAW before its preview is there', async () => {
		const loaded = deferred<{ source: EditSource, original: Uint8Array }>()
		const { own, open } = exporting({ load: () => loaded.promise })
		await open(pictureOf(listingEntry(1, '/P/IMG_1.CR3', { mime: 'image/x-dcraw', ...LARGE })))
		expect(own.summary.value).toEqual({ size: null, bytes: null })
		loaded.resolve({ source: sourceOf({ width: 1620, height: 1080 }, [], LARGE), original: fullJpeg(true) })
		await flushPromises()

		expect(own.summary.value.size).toEqual({ width: 1620, height: 1080 })
	})
})

describe('an option changed while the copy renders', () => {
	it('drops the old result; the last one wins', async () => {
		const first = deferred<Uint8Array>()
		let isFirst = true
		const { own, open, order, saved } = exporting({ render: async (size) => {
			if (isFirst) {
				isFirst = false
				return first.promise
			}
			return buildJpeg(size.width, size.height, [JFIF])
		} })
		await open()
		own.set({ quality: 'best' })
		own.set({ quality: 'small' })
		await flushPromises()
		expect(own.state.value).toBe('rendering')
		first.resolve(Uint8Array.of(0))
		await flushPromises()

		expect(order.filter((step) => step.startsWith('render'))).toEqual(['render 600x400 90', 'render 600x400 80'])
		expect(own.state.value).toBe('ready')
		own.run()
		expect(saved[0]!.bytes.length).toBeGreaterThan(100)
	})

	it('drops the failure of the old one too', async () => {
		const first = deferred<Uint8Array>()
		let isFirst = true
		const { own, open } = exporting({ render: async (size) => {
			if (isFirst) {
				isFirst = false
				return first.promise
			}
			return buildJpeg(size.width, size.height, [JFIF])
		} })
		await open()
		own.set({ quality: 'best' })
		first.reject(new ExportRenderError('no file'))
		await flushPromises()

		expect(own.state.value).toBe('ready')
		expect(own.problem.value).toBeNull()
	})

	// spec: EDIT-008.8
	it('renders nothing again for the location, which only the metadata holds', async () => {
		const { own, open, order, saved } = exporting()
		await open()
		const before = own.summary.value.bytes!
		own.set({ removeLocation: true })
		await flushPromises()

		expect(own.state.value).toBe('ready')
		const { bytes } = own.summary.value
		expect(bytes).toBeLessThan(before)
		expect(order.filter((step) => step.startsWith('render'))).toHaveLength(1)
		own.run()
		expect(saved.map((each) => each.bytes.length)).toEqual([bytes])
	})
})

describe('the download', () => {
	// spec: EDIT-008.13
	it('starts under the name, says so without Undo and closes the dialog', async () => {
		const { own, open, saved, said, closed } = exporting()
		await open()
		own.set({ name: 'harbour 1' })
		own.run()

		expect(saved.map(({ name }) => name)).toEqual(['harbour 1.jpg'])
		expect(said).toEqual(['Download started: harbour 1.jpg'])
		expect(own.state.value).toBe('closed')
		expect(closed).toEqual(['closed'])
	})

	// spec: EDIT-008.6
	it.each([['', 'Enter a name'], ['a/b', 'cannot contain'], ['.a', 'start with a dot'], ['a ', 'end with'], ['a.', 'end with'], ['a\u0007', 'cannot contain'], ['ä'.repeat(124), 'too long']])('does not start under the name "%s" and says why', async (name, why) => {
		const { own, open, saved } = exporting()
		await open()
		own.set({ name })
		own.run()

		expect(own.nameProblem.value).toContain(why)
		expect(saved).toEqual([])
		own.set({ name: 'good' })
		expect(own.nameProblem.value).toBeNull()
	})

	it('does not start before the copy is ready', async () => {
		const { own, open, saved } = exporting({ render: () => new Promise(() => undefined) })
		await open()
		own.run()

		expect(saved).toEqual([])
		expect(own.state.value).toBe('rendering')
	})

	it('stays open with its choices when the browser does not take it', async () => {
		const { own, open, said } = exporting({ download: () => {
			throw new Error('blocked')
		} })
		await open()
		own.set({ name: 'mine' })
		own.run()

		expect(own.state.value).toBe('failed')
		expect(own.problem.value).toBe('Could not start the download. Nothing was downloaded. Try again.')
		expect(own.options.name).toBe('mine')
		expect(said).toEqual([])
	})
})

describe('closing', () => {
	it('stops the load, frees what still arrives and downloads nothing', async () => {
		const loaded = deferred<{ source: EditSource, original: Uint8Array }>()
		const closed: string[] = []
		const { own, open, signals, saved, order } = exporting({ load: () => loaded.promise })
		await open()
		own.close()
		expect(signals[0]!.aborted).toBe(true)
		loaded.resolve({ source: sourceOf(SIZE, closed), original: fullJpeg(true) })
		await flushPromises()

		expect(closed).toEqual(['closed'])
		expect(order.some((step) => step.startsWith('render'))).toBe(false)
		expect([own.state.value, own.picture.value, saved]).toEqual(['closed', null, []])
	})

	it('drops the render and its failure', async () => {
		const rendered = deferred<Uint8Array>()
		const { own, open, saved, closed } = exporting({ render: () => rendered.promise })
		await open()
		own.close()
		rendered.reject(new ExportRenderError('no file'))
		await flushPromises()

		expect([own.state.value, own.problem.value, saved, closed]).toEqual(['closed', null, [], ['closed']])
	})

	it('renders the next photo though the render before still runs', async () => {
		const stuck = deferred<Uint8Array>()
		let isFirst = true
		const { own, open } = exporting({ render: async (size) => {
			if (isFirst) {
				isFirst = false
				return stuck.promise
			}
			return buildJpeg(size.width, size.height, [JFIF])
		} })
		await open()
		own.close()
		await open(photo(2))
		expect(own.state.value).toBe('ready')
		const { bytes } = own.summary.value
		stuck.resolve(Uint8Array.of(1))
		await flushPromises()

		expect(own.summary.value.bytes).toBe(bytes)
	})
})

describe('a failure', () => {
	const broken = () => fullJpeg(true).slice(0, 60)

	// spec: EDIT-008.9
	it.each([
		['the photo is not reached', { load: () => Promise.reject(new ExportLoadError('offline')) }, 'No connection. Nothing was exported.'],
		['the photo does not load', { load: () => Promise.reject(new ExportLoadError('not-loaded')) }, 'This photo could not be loaded. Nothing was exported.'],
		['the share allows no download', { load: () => Promise.reject(new ExportLoadError('no-download')) }, 'This photo is in a share without download, or it is gone. Nothing was exported.'],
		['the photo does not decode', { load: () => Promise.reject(new ExportLoadError('not-decoded')) }, 'This browser cannot open the photo. Nothing was exported.'],
		['the metadata is broken', { original: broken() }, 'The photo\'s file is damaged. Nothing was exported.'],
		['the browser gives no file', { render: () => Promise.reject(new ExportRenderError('no file')) }, 'This device could not create the copy. Nothing was exported. Choose a smaller size.'],
		['there is no WebGL2', { render: () => Promise.reject(new EditingUnavailableError('no WebGL2')) }, 'Export is not available in this browser.'],
		['the sidecar cannot be read', { fake: { read: async () => ({ failed: 'malformed' as const }) } }, 'The sidecar is not well-formed XML; honeycomb leaves it as it is. Nothing was exported.'],
		['the server is not reached for the sidecar', { fake: { read: async () => ({ failed: 'unreachable' as const }) } }, 'No connection. Nothing was exported.'],
		['something unexpected breaks', { load: () => Promise.reject(new Error('?')) }, 'This photo could not be loaded. Nothing was exported.'],
	] satisfies [string, Options, string][])('says so in the open dialog and downloads nothing when %s', async (_what, options, message) => {
		const { own, open, saved } = exporting(options)
		await open()
		own.run()

		expect(own.state.value).toBe('failed')
		expect(own.problem.value).toBe(message)
		expect(own.picture.value?.baseName).toBe('IMG_1')
		expect(saved).toEqual([])
	})

	it('loads again on Try again and keeps the choices', async () => {
		let isDown = true
		const { own, open, saved } = exporting({ load: async () => {
			if (isDown) {
				throw new ExportLoadError('offline')
			}
			return { source: sourceOf(SIZE), original: fullJpeg(true) }
		} })
		await open()
		own.set({ name: 'mine', quality: 'best' })
		expect(own.state.value).toBe('failed')
		isDown = false
		own.retry()
		expect(own.problem.value).toBeNull()
		await flushPromises()

		expect(own.state.value).toBe('ready')
		own.run()
		expect(saved[0]!.name).toBe('mine.jpg')
	})

	it('of the render goes away with another size, without a second load', async () => {
		const { own, open, order } = exporting({ pixels: LARGE, render: async (size) => {
			if (size.width > 2560) {
				throw new ExportRenderError('no file')
			}
			return buildJpeg(8, 8, [JFIF])
		} })
		await open()
		own.set({ size: '1600' })
		await flushPromises()

		expect(own.state.value).toBe('ready')
		expect(order.filter((step) => step.startsWith('load'))).toHaveLength(1)
	})
})

describe('the wait', () => {
	it('shows after an instant, with the share of the original that has come', async () => {
		const loaded = deferred<{ source: EditSource, original: Uint8Array }>()
		const { own, open, scheduler, progress } = exporting({ load: () => loaded.promise })
		await open()
		expect(own.isSlow.value).toBe(false)
		scheduler.fire()
		expect(own.isSlow.value).toBe(true)
		expect(own.progress.value).toBeNull()
		progress(5, 20)
		expect(own.progress.value).toEqual({ loaded: 5, total: 20 })
		progress(6, null)
		expect(own.progress.value).toBeNull()
		loaded.resolve({ source: sourceOf(SIZE), original: fullJpeg(true) })
		await flushPromises()

		expect([own.state.value, own.isSlow.value]).toEqual(['ready', false])
	})
})

describe('the target Nextcloud folder', () => {
	const inFolder = async (options: Options = {}, picture = photo(1, SIZE)) => {
		const all = exporting(options)
		await all.open(picture, 'folder')
		return all
	}
	/** An upload the test drives, which rejects once it is stopped. */
	const heldUpload = () => {
		const answer = deferred<Stored>()
		let progress: (share: number) => void = () => undefined
		const store: Options['store'] = (_copy, { signal, onProgress }) => {
			progress = onProgress!
			signal!.addEventListener('abort', () => answer.reject(new ExportError('aborted')))
			return answer.promise
		}
		return { store, answer, progress: (share: number) => progress(share) }
	}

	// spec: EDIT-008.1, EDIT-008.15
	it('is the default, with the photo\'s own folder the first time', async () => {
		const { own, listed } = exporting()
		own.open(photo(1))
		await flushPromises()

		expect([own.target.value, own.folder.value]).toEqual(['folder', '/P'])
		expect(listed).toEqual(['/P'])
	})

	it('is the root for a photo in the root', async () => {
		const { own } = await inFolder({ folders: { '/': [] } }, pictureOf(listingEntry(1, '/IMG_1.JPG', SIZE)))

		expect([own.folder.value, own.takenNote.value]).toEqual(['/', null])
	})

	// spec: EDIT-008.15
	it('offers the last folder, also when the server tells it after the dialog opened', async () => {
		const { own, listed } = await inFolder({ fake: { viewState: { export_folder: '/Copies' } }, folders: { '/P': [], '/Copies': [] } })

		expect(own.folder.value).toBe('/Copies')
		expect(listed.at(-1)).toBe('/Copies')
	})

	// spec: EDIT-008.15
	it('falls back to the photo\'s folder when the last one is gone, and not for a lost connection', async () => {
		const viewState = { export_folder: '/Gone' }
		const { own } = await inFolder({ fake: { viewState } })
		expect(own.folder.value).toBe('/P')

		const offline = await inFolder({ fake: { viewState }, list: () => Promise.reject(new Error('down')) })
		expect(offline.own.folder.value).toBe('/Gone')
	})

	// spec: EDIT-008.5
	it('says before the click that a name is taken and which one the copy gets', async () => {
		const { own } = await inFolder({ folders: { '/P': ['IMG_1-EXPORT.jpg', 'IMG_1-export-2.jpg'], '/Other': [] } })
		expect(own.takenNote.value).toBe('IMG_1-export.jpg is already there. The copy is saved as IMG_1-export-3.jpg.')
		own.set({ name: 'free' })
		expect(own.takenNote.value).toBeNull()
		own.set({ name: 'IMG_1-export' })
		own.setTarget('download')
		expect(own.takenNote.value).toBeNull()
		own.setTarget('folder')
		own.setFolder('/Other')
		await flushPromises()
		expect(own.takenNote.value).toBeNull()
	})

	// spec: EDIT-008.5
	it('reads the names again when it is opened again for the same folder', async () => {
		const names = ['IMG_1.JPG']
		const { own, open } = await inFolder({ folders: { '/P': names } })
		expect(own.takenNote.value).toBeNull()
		own.close()
		names.push('IMG_1-export.jpg')

		await open(photo(1, SIZE), 'folder')

		expect(own.takenNote.value).toBe('IMG_1-export.jpg is already there. The copy is saved as IMG_1-export-2.jpg.')
	})

	it('cuts long names in their middle, so the new counter is always read', async () => {
		const name = `NIKON-Z-8-2026-12-25-harbour-at-dawn-${'x'.repeat(40)}-export`
		const { own } = await inFolder({ folders: { '/P': [`${name}.jpg`] } })
		own.set({ name })

		expect(own.takenNote.value).toBe('NIKON-Z-8…xx-export.jpg is already there. The copy is saved as NIKON-Z-8…-export-2.jpg.')
	})

	it('says nothing about the name while the folder loads, when it fails, and for a bad name', async () => {
		const first = deferred<{ entries: { path: string }[] }>()
		const answers = [() => first.promise, () => Promise.reject(new Error('down'))]
		const { own } = await inFolder({ list: () => answers.shift()!() })
		expect(own.takenNote.value).toBeNull()
		own.setFolder('/Other')
		await flushPromises()
		first.resolve({ entries: [{ path: '/P/IMG_1-export.jpg' }] })
		await flushPromises()
		expect(own.takenNote.value).toBeNull()

		const bad = await inFolder({ folders: { '/P': ['.jpg'] } })
		bad.own.set({ name: '' })
		expect(bad.own.takenNote.value).toBeNull()
	})

	// spec: EDIT-008.11
	it('uploads the copy with its progress, closes, and says where it is, with Undo', async () => {
		const upload = heldUpload()
		const { own, sent, said, actions, saved } = await inFolder(upload)
		const { bytes } = own.summary.value
		own.set({ name: 'harbour' })
		own.run()
		expect([own.state.value, own.uploaded.value]).toEqual(['uploading', 0])
		upload.progress(0.4)
		expect([own.state.value, own.uploaded.value]).toEqual(['uploading', 0.4])
		upload.progress(1)
		expect([own.state.value, own.uploaded.value]).toEqual(['saving', 1])
		upload.answer.resolve({ fileId: 9, etag: 'e9', path: '/P/harbour-2.jpg', name: 'harbour-2.jpg' })
		await flushPromises()

		expect(sent.map(({ folder, name, bytes: { length } }) => [folder, name, length])).toEqual([['/P', 'harbour.jpg', bytes]])
		expect(own.state.value).toBe('closed')
		expect(said).toEqual(['Exported to P/harbour-2.jpg'])
		expect(actions[0]!.label).toBe('Undo')
		expect(saved).toEqual([])
	})

	// spec: EDIT-008.11
	it('takes only that copy back by Undo and lists the folder again', async () => {
		const { own, actions, undid, said, reloads } = await inFolder()
		own.run()
		await flushPromises()
		expect(reloads).toEqual(['reload'])
		actions[0]!.run()
		await flushPromises()

		expect(undid.map(({ fileId, etag }) => [fileId, etag])).toEqual([[50, 'e']])
		expect(said.at(-1)).toBe('undone')
		expect(reloads).toEqual(['reload', 'reload'])
	})

	it('lists nothing again for a copy that stayed or lies elsewhere', async () => {
		const stayed = await inFolder({ undone: { isGone: false, text: 'stays' } })
		stayed.own.run()
		await flushPromises()
		stayed.actions[0]!.run()
		await flushPromises()
		expect([stayed.reloads, stayed.said.at(-1)]).toEqual([['reload'], 'stays'])

		const elsewhere = await inFolder({ isListed: () => false })
		elsewhere.own.run()
		await flushPromises()
		elsewhere.actions[0]!.run()
		await flushPromises()
		expect(elsewhere.reloads).toEqual([])
	})

	// spec: EDIT-008.11
	it('offers no Undo where the copy could not go to the trash bin', async () => {
		const { own, actions, said } = await inFolder({ offersUndo: false })
		own.run()
		await flushPromises()

		expect([said, actions]).toEqual([['Exported to P/IMG_1-export.jpg'], [null]])
	})

	// spec: EDIT-008.15
	it('remembers the folder only once the copy is in it', async () => {
		const patches: unknown[] = []
		let isDown = true
		const { own, open } = await inFolder({
			fake: { saveViewState: async (patch) => void patches.push(patch) },
			folders: { '/P': [], '/Copies': [] },
			store: async ({ folder, name }) => {
				if (isDown) {
					throw new ExportError('storage')
				}
				return { fileId: 1, etag: 'e', path: `${folder}/${name}`, name }
			},
		})
		own.setFolder('/Copies')
		own.run()
		await flushPromises()
		expect(patches).toEqual([])
		isDown = false
		own.retry()
		await flushPromises()
		expect(patches).toEqual([{ export_folder: '/Copies' }])

		await open(photo(2), 'folder')
		expect(own.folder.value).toBe('/Copies')
	})

	// spec: EDIT-008.12
	it('is back with its choices after Stop', async () => {
		const upload = heldUpload()
		const { own, said, errors } = await inFolder(upload)
		own.set({ name: 'harbour', quality: 'small' })
		await flushPromises()
		own.run()
		upload.progress(0.5)
		own.stop()
		await flushPromises()
		upload.progress(0.9)

		expect([own.state.value, own.problem.value, own.uploaded.value]).toEqual(['ready', null, null])
		expect(own.options).toMatchObject({ name: 'harbour', quality: 'small' })
		expect(own.summary.value.bytes).not.toBeNull()
		expect([said, errors]).toEqual([[], [{ text: 'Stopped: nothing was exported', action: null }]])
	})

	it('takes no Stop once everything is sent, and no change while it uploads', async () => {
		const upload = heldUpload()
		const { own, sent } = await inFolder(upload)
		own.run()
		own.set({ name: 'late', quality: 'best' })
		own.setFolder('/Other')
		own.setTarget('download')
		expect([own.options.name, own.options.quality, own.folder.value, own.target.value]).toEqual(['IMG_1-export', 'high', '/P', 'folder'])
		upload.progress(1)
		own.stop()
		own.run()
		await flushPromises()

		expect(own.state.value).toBe('saving')
		expect(sent).toHaveLength(1)
	})

	// spec: EDIT-008.12
	it('stops the upload and says so when the dialog closes during it', async () => {
		const upload = heldUpload()
		const { own, said, errors } = await inFolder(upload)
		own.run()
		own.close()
		await flushPromises()

		expect([own.state.value, said, errors]).toEqual(['closed', [], [{ text: 'Stopped: nothing was exported', action: null }]])
	})

	// spec: EDIT-008.11
	it('goes on in the background, says how it ended and leaves the next export alone', async () => {
		const upload = heldUpload()
		const { own, open, said, reloads } = await inFolder(upload)
		own.run()
		upload.progress(0.5)
		own.background()
		await open(photo(2), 'folder')
		upload.progress(0.9)
		expect([own.state.value, own.picture.value?.baseName, own.uploaded.value, said]).toEqual(['ready', 'IMG_2', null, []])
		upload.answer.resolve({ fileId: 9, etag: 'e9', path: '/P/IMG_1-export.jpg', name: 'IMG_1-export.jpg' })
		await flushPromises()

		expect([said, reloads]).toEqual([['Exported to P/IMG_1-export.jpg'], ['reload']])
		expect(own.picture.value?.baseName).toBe('IMG_2')
	})

	// spec: EDIT-008.14
	it('keeps a failure in the background on the screen, and Try again sends the same copy', async () => {
		const answers = [deferred<Stored>(), deferred<Stored>(), deferred<Stored>()]
		let asked = 0
		const { own, open, said, errors, sent, reloads } = await inFolder({ store: () => answers[asked++]!.promise })
		own.set({ name: 'harbour' })
		own.run()
		own.background()
		await open(photo(2), 'folder')
		answers[0]!.reject(new ExportError('offline'))
		await flushPromises()
		expect([said, errors.map(({ text, action }) => [text, action?.label])]).toEqual([[], [['No connection. Nothing was exported.', 'Try again']]])
		expect([own.state.value, own.problem.value]).toEqual(['ready', null])

		errors[0]!.action!.run()
		answers[1]!.reject(new ExportError('quota'))
		await flushPromises()
		expect(errors.map(({ text }) => text)).toEqual(['No connection. Nothing was exported.', 'Your storage is full. Nothing was exported.'])
		errors[1]!.action!.run()
		answers[2]!.resolve({ fileId: 9, etag: 'e9', path: '/P/harbour.jpg', name: 'harbour.jpg' })
		await flushPromises()

		expect(sent).toHaveLength(3)
		expect(sent.every((copy) => copy.bytes === sent[0]!.bytes && copy.folder === '/P' && copy.name === 'harbour.jpg')).toBe(true)
		expect([said, reloads]).toEqual([['Exported to P/harbour.jpg'], ['reload']])
		expect(own.picture.value?.baseName).toBe('IMG_2')
	})

	// spec: EDIT-008.11, EDIT-008.14
	it('lists the folder again after Try again and its Undo once the loupe is closed', async () => {
		let isLoupeOpen = true
		const answers = [deferred<Stored>(), deferred<Stored>(), deferred<Stored>()]
		let asked = 0
		const { own, errors, actions, reloads } = await inFolder({ store: () => answers[asked++]!.promise, isListed: () => isLoupeOpen })
		own.run()
		own.background()
		isLoupeOpen = false
		answers[0]!.reject(new ExportError('offline'))
		await flushPromises()
		errors[0]!.action!.run()
		answers[1]!.reject(new ExportError('offline'))
		await flushPromises()
		expect(reloads).toEqual([])
		errors[1]!.action!.run()
		answers[2]!.resolve({ fileId: 9, etag: 'e9', path: '/P/IMG_1-export.jpg', name: 'IMG_1-export.jpg' })
		await flushPromises()
		expect(reloads).toEqual(['reload'])
		actions[0]!.run()
		await flushPromises()

		expect(reloads).toEqual(['reload', 'reload'])
	})

	it('lists a folder again that came on the screen before Try again, and none that never was', async () => {
		for (const [isShownLater, expected] of [[true, ['reload']], [false, []]] as const) {
			let isShown = false
			const answers = [() => Promise.reject(new ExportError('offline')), () => Promise.resolve({ fileId: 9, etag: 'e9', path: '/P/a.jpg', name: 'a.jpg' })]
			const { own, errors, said, reloads } = await inFolder({ store: () => answers.shift()!(), isListed: () => isShown })
			own.run()
			own.background()
			await flushPromises()
			isShown = isShownLater
			errors[0]!.action!.run()
			await flushPromises()

			expect([said, reloads]).toEqual([['Exported to P/a.jpg'], expected])
		}
	})

	it('tells a failure in the open dialog only there', async () => {
		const { own, said, errors } = await inFolder({ store: () => Promise.reject(new ExportError('quota')) })
		own.run()
		await flushPromises()

		expect([own.problem.value, said, errors]).toEqual(['Your storage is full. Nothing was exported.', [], []])
	})

	it('asks before the page is left while an upload runs, also in the background', async () => {
		const upload = heldUpload()
		const { own, isGuarded } = await inFolder(upload)
		expect(isGuarded()).toBe(false)
		own.run()
		expect(isGuarded()).toBe(true)
		own.background()
		expect(isGuarded()).toBe(true)
		upload.answer.reject(new ExportError('storage'))
		await flushPromises()

		expect(isGuarded()).toBe(false)
	})

	it('puts nothing in the background before the upload', async () => {
		const { own } = await inFolder()
		own.background()

		expect(own.state.value).toBe('ready')
	})

	it('still says how it ended when the dialog closed after everything was sent, and leaves the next one alone', async () => {
		const upload = heldUpload()
		const { own, open, said } = await inFolder(upload)
		own.run()
		upload.progress(1)
		own.close()
		await open(photo(2), 'folder')
		upload.answer.resolve({ fileId: 9, etag: 'e9', path: '/P/IMG_1-export.jpg', name: 'IMG_1-export.jpg' })
		await flushPromises()
		expect(said).toEqual(['Exported to P/IMG_1-export.jpg'])
		expect([own.state.value, own.picture.value?.baseName]).toEqual(['ready', 'IMG_2'])

		const failing = heldUpload()
		const failed = await inFolder(failing)
		failed.own.run()
		failing.progress(1)
		failed.own.close()
		failing.answer.reject(new ExportError('quota'))
		await flushPromises()
		expect([failed.own.state.value, failed.said, failed.errors.map(({ text }) => text)]).toEqual(['closed', [], ['Your storage is full. Nothing was exported.']])
	})

	// spec: EDIT-008.14
	it.each([
		['folder-not-found', 'The folder is gone. Nothing was exported. Choose another folder.'],
		['folder-not-writable', 'You may not save files in this folder. Nothing was exported. Choose another folder.'],
		['name', 'The server does not allow this name. Nothing was exported. Choose another name.'],
		['pairs-with-raw', 'The copy would pair with a RAW of the same name. Nothing was exported. Choose another name.'],
		['too-large', 'This copy is too large for your server. Choose a smaller size or quality.'],
		['quota', 'Your storage is full. Nothing was exported.'],
		['request', 'The server could not save the copy. Nothing was exported.'],
		['not-a-jpeg', 'The server could not save the copy. Nothing was exported.'],
		['storage', 'The server could not save the copy. Nothing was exported.'],
		['offline', 'No connection. Nothing was exported.'],
		['unconfirmed', 'The server did not answer. The copy may be in the folder already.'],
	] as const)('says what to do after %s, and tries the same copy again', async (reason, message) => {
		let isDown = true
		const { own, order, said } = await inFolder({ store: async ({ folder, name }) => {
			if (isDown) {
				throw new ExportError(reason)
			}
			return { fileId: 1, etag: 'e', path: `${folder}/${name}`, name }
		} })
		own.set({ name: 'mine' })
		own.run()
		await flushPromises()
		expect([own.state.value, own.problem.value, own.options.name]).toEqual(['failed', message, 'mine'])
		isDown = false
		own.retry()
		await flushPromises()

		expect(own.state.value).toBe('closed')
		expect(said).toEqual(['Exported to P/mine.jpg'])
		expect(order.filter((step) => step.startsWith('render') || step.startsWith('load'))).toHaveLength(2)
	})

	it.each([
		['another folder', (own: ReturnType<typeof useExport>) => own.setFolder('/Other')],
		['another name', (own: ReturnType<typeof useExport>) => own.set({ name: 'other' })],
		['the download', (own: ReturnType<typeof useExport>) => own.setTarget('download')],
		['another place for the location', (own: ReturnType<typeof useExport>) => own.set({ removeLocation: true })],
	])('forgets the failure for %s', async (_what, change) => {
		const { own } = await inFolder({ folders: { '/P': [], '/Other': [] }, store: () => Promise.reject(new ExportError('folder-not-found')) })
		own.run()
		await flushPromises()
		expect(own.state.value).toBe('failed')
		change(own)

		expect([own.state.value, own.problem.value]).toEqual(['ready', null])
	})

	it('reads the names again when nobody knows whether the copy is there', async () => {
		const { own, listed } = await inFolder({ store: () => Promise.reject(new ExportError('unconfirmed')) })
		own.run()
		await flushPromises()

		expect(listed).toEqual(['/P', '/P'])
	})

	// spec: EDIT-008.18
	it('refuses a name that would pair with a RAW and says why, before anything is sent', async () => {
		const { own, sent } = await inFolder({ folders: { '/P': ['IMG_1.NEF'], '/Other': [] } })
		expect(own.nameProblem.value).toBeNull()
		own.set({ name: 'img_1' })
		expect([own.nameProblem.value, own.takenNote.value]).toEqual(['img_1.jpg would pair with the RAW of that name. Choose another name.', null])
		own.run()
		await flushPromises()
		expect([own.state.value, sent]).toEqual(['ready', []])

		own.setFolder('/Other')
		await flushPromises()
		expect(own.nameProblem.value).toBeNull()
		own.run()
		await flushPromises()
		expect(sent.map(({ folder, name }) => `${folder}/${name}`)).toEqual(['/Other/img_1.jpg'])
	})

	// spec: EDIT-008.18
	it('downloads under the name of a RAW, as a download pairs with nothing', async () => {
		const { own, saved } = await inFolder({ folders: { '/P': ['IMG_1.NEF'] } })
		own.set({ name: 'IMG_1' })
		own.setTarget('download')
		own.run()

		expect(saved.map(({ name }) => name)).toEqual(['IMG_1.jpg'])
	})

	// spec: EDIT-008.5, EDIT-008.18
	it('counts on from a taken name past the name of a RAW', async () => {
		const { own } = await inFolder({ folders: { '/P': ['IMG_1.JPG', 'IMG_1.NEF', 'IMG_1-2.NEF'] } })
		own.set({ name: 'IMG_1' })

		expect([own.nameProblem.value, own.takenNote.value]).toEqual([null, 'IMG_1.jpg is already there. The copy is saved as IMG_1-3.jpg.'])
	})

	// spec: EDIT-008.18
	it('starts with a counter where the default name is a RAW\'s, and only as long as the folder has it', async () => {
		const { own, sent } = await inFolder({ folders: { '/P': ['IMG_1-export.NEF'], '/Other': [] } })
		expect([own.options.name, own.nameProblem.value, own.takenNote.value]).toEqual(['IMG_1-export-2', null, null])
		own.setFolder('/Other')
		await flushPromises()
		expect(own.options.name).toBe('IMG_1-export')
		own.setFolder('/P')
		await flushPromises()
		own.run()
		await flushPromises()

		expect(sent.map(({ name }) => name)).toEqual(['IMG_1-export-2.jpg'])
	})

	// spec: EDIT-008.18
	it('finds the RAW in the other subfolder when RAW and JPEG lie apart', async () => {
		const { own, listed } = await inFolder({
			fake: { pairing: SEPARATE, subfolders: { '/P': ['raw', 'JPG', 'Other'] } },
			folders: { '/P/JPG': [], '/P': [], '/P/raw': ['IMG_1.NEF'] },
		}, pictureOf(listingEntry(1, '/P/JPG/IMG_1.JPG', SIZE)))
		own.set({ name: 'IMG_1' })

		expect(own.nameProblem.value).toBe('IMG_1.jpg would pair with the RAW of that name. Choose another name.')
		expect([...listed].sort()).toEqual(['/P', '/P/JPG', '/P/raw'])
	})

	// spec: EDIT-008.5, EDIT-008.18
	it('still knows the folder\'s own names when the other subfolder cannot be read', async () => {
		const { own } = await inFolder({
			fake: { pairing: SEPARATE, subfolders: { '/P': ['RAW', 'JPG'] } },
			folders: { '/P/JPG': ['IMG_1-export.jpg', 'IMG_2.NEF'], '/P': [] },
		}, pictureOf(listingEntry(1, '/P/JPG/IMG_1.JPG', SIZE)))
		expect(own.takenNote.value).toBe('IMG_1-export.jpg is already there. The copy is saved as IMG_1-export-2.jpg.')
		own.set({ name: 'IMG_2' })

		expect([own.folder.value, own.nameProblem.value]).toEqual(['/P/JPG', 'IMG_2.jpg would pair with the RAW of that name. Choose another name.'])
	})

	it('does not upload a bad name or a copy that is not ready', async () => {
		const bad = await inFolder()
		bad.own.set({ name: 'a/b' })
		bad.own.run()
		const early = await inFolder({ render: () => new Promise(() => undefined) })
		early.own.run()

		expect([bad.sent, early.sent]).toEqual([[], []])
	})
})
