// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { EditSource } from '../../../src/edit/edit-source.ts'
import type { EditSettings } from '../../../src/logic/edit/schema.ts'
import type { Size } from '../../../src/logic/loupe-zoom.ts'

import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { ExportRenderError } from '../../../src/edit/export-render.ts'
import { ExportLoadError } from '../../../src/edit/export-source.ts'
import { useExport } from '../../../src/edit/use-export.ts'
import { EditingUnavailableError } from '../../../src/edit/webgl-support.ts'
import { neutral } from '../../../src/logic/edit/schema.ts'
import { logger } from '../../../src/shared/logger.ts'
import { buildJpeg, fullJpeg, JFIF } from '../../fixtures/edit/export/originals.ts'
import { fakeScheduler } from '../fake-scheduler.ts'
import { listingEntry, pictureOf } from '../logic/listing-entries.ts'
import { deferred, exposed, fakeEditContext, NO_CHANGE, photo, SIZE, writeOf } from './edit-fakes.ts'

const NEUTRAL = neutral({ kind: 'rendered' })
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
	limit?: number
	original?: Uint8Array
	load?: () => Promise<{ source: EditSource, original: Uint8Array }>
	render?: (size: Size, quality: number) => Promise<Uint8Array>
	download?: () => void
}

/** An export over fakes that records each step in its order. */
function exporting({ fake = {}, pixels = SIZE, full = pixels, limit = 16384, original = fullJpeg(true), load, render, download }: Options = {}) {
	const { context, calls } = fakeEditContext(fake)
	const order: string[] = []
	const closed: string[] = []
	const said: string[] = []
	const saved: { bytes: Uint8Array, name: string }[] = []
	const signals: AbortSignal[] = []
	const scheduler = fakeScheduler()
	let report: (loaded: number, total: number | null) => void = () => undefined
	const scope = effectScope()
	scopes.push(scope)
	const own = scope.run(() => useExport({
		context: {
			...context,
			canvasLimit: () => limit,
			app: { ...context.app, flushWrites: async () => void order.push('flush') },
			read: async (picture) => {
				order.push('read')
				const answer = await context.read(picture)
				return 'edit' in answer ? { ...answer, edit: { ...answer.edit, size: full } } : answer
			},
		},
		say: (text) => void said.push(text),
		loadSource: async (_picture, options) => {
			order.push(`load ${options.limit}`)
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
	}))!
	const open = async (picture = photo(1, { ...full })) => {
		own.open(picture)
		await flushPromises()
	}
	return { own, open, order, closed, said, saved, signals, scheduler, calls, progress: (loaded: number, total: number | null) => report(loaded, total) }
}

describe('opening the export', () => {
	// spec: EDIT-008.1
	it.each([['A photo with an edit', new Map([[1, exposed(1)]]), 'IMG_1-edited'], ['one without', new Map<number, EditSettings>(), 'IMG_1-export'], ['one whose sidecar holds only neutral settings', new Map([[1, NEUTRAL]]), 'IMG_1-export']])('starts with the defaults: %s', async (_what, stored, name) => {
		const { own, open } = exporting({ fake: { stored } })
		await open()

		expect(own.state.value).toBe('ready')
		expect(own.options).toEqual({ name, size: 'original', quality: 'high', removeLocation: false })
		expect(own.unavailable.value).toBeNull()
	})

	// spec: EDIT-008.2
	it('waits for the writes on their way, then reads the edit, loads the photo and renders', async () => {
		const { open, order } = exporting({ limit: 8192 })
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
		const { own, open, order } = exporting({ pixels: { width: 4096, height: 2731 }, full: LARGE, limit: 4096 })
		await open()

		expect(own.summary.value.size).toEqual({ width: 4096, height: 2731 })
		expect(order.at(-1)).toBe('render 4096x2731 90')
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
