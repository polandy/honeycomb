// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ExportedFile } from '../../../src/api/index.ts'
import type { ExportJob } from '../../../src/edit/export-job.ts'
import type { RunFaults } from './export-run-fakes.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref, shallowRef } from 'vue'
import JobStrip from '../../../src/components/JobStrip.vue'
import { ExportError } from '../../../src/api/index.ts'
import { useExportJob } from '../../../src/edit/export-job.ts'
import { ExportLoadError } from '../../../src/edit/export-source.ts'
import { logger } from '../../../src/shared/logger.ts'
import { listingEntry, pictureOf } from '../logic/listing-entries.ts'
import { deferred, fakeEditContext, photo } from './edit-fakes.ts'
import { fakeRun, RUN_OPTIONS } from './export-run-fakes.ts'

const scopes: { stop: () => void }[] = []
beforeEach(() => void vi.spyOn(logger, 'warn').mockImplementation(() => undefined))
afterEach(() => {
	scopes.splice(0).forEach((scope) => scope.stop())
	vi.restoreAllMocks()
})

/** A job over fakes; an upload whose photo is in `held` waits for `release`. */
function setup({ held = [], offersUndo = true, stays = {}, listed = () => true, ...faults }: RunFaults & { held?: number[], offersUndo?: boolean, stays?: Record<string, string>, listed?: (folder: string) => boolean } = {}) {
	const gates = new Map(held.map((id) => [`IMG_${id}-export.jpg`, deferred<void>()]))
	const run = fakeRun({ hold: async ({ name }) => gates.get(name)?.promise, ...faults })
	const { context } = fakeEditContext()
	const [announced, said, reloads, undone, remembered]: string[][] = [[], [], [], [], []]
	const guards: (() => boolean)[] = []
	const isSelecting = ref(false)
	const open = shallowRef<{ finish: () => Promise<boolean> } | null>(null)
	const undoGate = { wait: async (_file: ExportedFile): Promise<void> => undefined }
	const scope = effectScope()
	scopes.push(scope)
	const job = scope.run(() => useExportJob({
		...run.seams,
		context: { ...context, open, app: { ...context.app, reloadFolder: () => void reloads!.push('reload') }, exportFolder: { folder: ref(null), remember: (path) => void remembered!.push(path) } },
		announce: (text) => void announced!.push(text),
		say: (text) => void said!.push(text),
		offersUndo: () => offersUndo,
		undo: async (file) => {
			await undoGate.wait(file)
			undone!.push(file.name)
			const text = stays[file.name]
			return { isGone: text === undefined, text: text ?? 'gone' }
		},
		guardLeaving: (isActive) => void guards.push(isActive),
	}))!
	const origin = { mayWrite: () => true, isListed: listed, isSelecting: () => isSelecting.value }
	const start = (ids: number[], options = {}) => job.start(ids.map((id) => photo(id)), { ...RUN_OPTIONS, ...options }, origin)
	const release = async (id: number) => {
		gates.get(`IMG_${id}-export.jpg`)!.resolve()
		await flushPromises()
	}
	return { ...run, job, start, release, origin, scope, isSelecting, open, undoGate, announced: announced!, said: said!, reloads: reloads!, undone: undone!, remembered: remembered!, isGuarded: () => guards.some((isActive) => isActive()) }
}
const shown = (job: ExportJob) => ({ phase: job.phase.value, lines: job.lines.value, actions: job.actions.value })

describe('the export job', () => {
	// spec: EDIT-008.16
	it('shows how far it is and the photo it is at, from the first frame, and asks before the page is left', async () => {
		const { job, start, release, isGuarded, announced } = setup({ held: [1, 2] })
		expect([job.job.row(), isGuarded()]).toEqual([null, false])
		const running = start([1, 2, 3])

		expect(shown(job)).toMatchObject({ phase: 'running', actions: ['stop', 'hide'] })
		expect(job.lines.value[0]).toBe('Exporting photos…')
		expect(job.progress.value).toMatchObject({ done: 0, total: 3 })
		expect(isGuarded()).toBe(true)
		await flushPromises()
		expect(job.lines.value[1]).toBe('0 of 3 photos · IMG_1')
		await release(1)
		expect(job.lines.value[1]).toBe('1 of 3 photos · IMG_2')
		expect(job.panel.value).toMatchObject({ count: '1 of 3 photos', moved: 'IMG_2', problems: [], stayed: '', note: '' })
		expect(job.job.row()).toEqual({ title: 'Export', detail: '1 of 3 photos · IMG_2', status: 'running', done: 1, total: 3, pausable: false })
		await release(2)
		await running

		expect(isGuarded()).toBe(false)
		expect(announced).toEqual(['Exporting photos…', 'Exported 3 photos to Prints. 3 exported'])
	})

	// spec: EDIT-008.16
	it('ends with the folder, the number and the names of the server', async () => {
		const { job, start, remembered } = setup({ rename: (name) => name.replace('IMG_2-export', 'IMG_2-export-7') })
		await start([1, 2])

		expect(shown(job)).toEqual({ phase: 'done', lines: ['Exported 2 photos to Prints', '2 exported'], actions: ['restore', 'close'] })
		expect(job.tone.value).toBe('ok')
		expect(job.panel.value).toMatchObject({ stayed: 'Exported: IMG_1-export.jpg, IMG_2-export-7.jpg.', problems: [], note: '' })
		expect(new Set(remembered)).toEqual(new Set(['/Prints']))
		job.close()
		expect(job.job.row()).toBeNull()
	})

	// spec: EDIT-008.16
	it('names each photo that failed with its reason and what was left out', async () => {
		const { job, origin } = setup({ load: { IMG_2: () => new ExportLoadError('not-decoded') } })
		const clip = pictureOf(listingEntry(9, '/P/CLIP_9.MP4', { mime: 'video/mp4' }))
		await job.start([photo(1), clip, photo(2), photo(3)], RUN_OPTIONS, origin)

		expect(shown(job)).toEqual({ phase: 'partial', lines: ['Exported 2 of 3 photos to Prints', '2 exported, 1 skipped, 1 failed'], actions: ['restore', 'retry', 'close'] })
		expect(job.panel.value).toMatchObject({
			problems: ['IMG_2: This browser cannot open the photo'],
			stayed: 'Exported: IMG_1-export.jpg, IMG_3-export.jpg. Skipped: CLIP_9 (a video).',
			note: 'Try again exports only the photos without a copy.',
		})
	})

	// spec: EDIT-008.16
	it('says that it could not export when no photo was written, without Undo and without another folder to offer', async () => {
		const { job, start, remembered, reloads } = setup({ store: { 'IMG_1-export.jpg': () => new ExportError('folder-not-writable') } })
		await start([1, 2])
		await flushPromises()

		expect(shown(job)).toEqual({ phase: 'failed', lines: ['Could not export the photos', '0 exported, 1 failed, 1 not tried'], actions: ['retry', 'close'] })
		expect(job.tone.value).toBe('error')
		expect([remembered, reloads]).toEqual([[], []])
	})

	// spec: EDIT-008.16
	it('stops after the photo in flight, says how many of how many were written, and Try again exports the rest', async () => {
		const { job, start, release, order } = setup({ held: [2] })
		const running = start([1, 2, 3], { quality: 'small' })
		await flushPromises()
		job.stop()
		expect(shown(job)).toMatchObject({ phase: 'stopping', lines: ['Stopping…', '1 of 3 photos · IMG_2'], actions: [] })
		expect(job.active.value).toBe(true)
		await release(2)
		await running

		expect(shown(job)).toEqual({ phase: 'stopped', lines: ['Stopped: exported 2 of 3 photos to Prints', '2 exported, 1 not tried'], actions: ['restore', 'retry', 'close'] })
		job.stop()
		expect(job.phase.value).toBe('stopped')

		await job.retry()
		expect(order.slice(-4)).toEqual(['load IMG_3', 'render IMG_3 600x400 80', 'free IMG_3', 'store IMG_3-export.jpg'])
		expect(order.filter((step) => step.startsWith('load'))).toHaveLength(3)
		expect(shown(job)).toEqual({ phase: 'done', lines: ['Exported 3 photos to Prints', '3 exported'], actions: ['restore', 'close'] })
	})

	// spec: EDIT-008.16
	it('ends early in the middle of a run without a connection, and says so', async () => {
		const store: Record<string, () => Error> = { 'IMG_2-export.jpg': () => new ExportError('offline') }
		const { job, start } = setup({ store })
		await start([1, 2, 3, 4])

		expect(shown(job)).toEqual({ phase: 'partial', lines: ['Exported 1 of 4 photos to Prints', '1 exported, 1 failed, 2 not tried'], actions: ['restore', 'retry', 'close'] })
		expect(job.panel.value.problems).toEqual(['IMG_2: No connection'])
		expect(job.panel.value.note).toBe('The export ended early, as the other photos would fail too. Try again exports only the photos without a copy.')

		delete store['IMG_2-export.jpg']
		await job.retry()
		expect(job.lines.value[0]).toBe('Exported 4 photos to Prints')
		expect(job.panel.value).toMatchObject({ problems: [], stayed: 'Exported: IMG_1-export.jpg, IMG_2-export.jpg, IMG_3-export.jpg, IMG_4-export.jpg.' })
	})

	// spec: EDIT-008.16
	it('refuses a second start while it runs', async () => {
		const { job, start, release, said, order } = setup({ held: [1] })
		const running = start([1])
		await flushPromises()
		await start([2, 3])

		expect(said).toEqual(['An export is already running.'])
		expect(job.progress.value.total).toBe(1)
		await release(1)
		await running
		expect(order).not.toContain('load IMG_2')
	})

	it('ends with the page it lives in', async () => {
		const { start, release, scope, order } = setup({ held: [1] })
		const running = start([1, 2])
		await flushPromises()
		scope.stop()
		await release(1)
		await running

		expect(order.filter((step) => step.startsWith('load'))).toEqual(['load IMG_1'])
	})
})

describe('Undo of the export job', () => {
	// spec: EDIT-008.16
	it('moves exactly the written copies to the trash bin and leaves the strip', async () => {
		const { job, start, undone, said } = setup({ load: { IMG_2: () => new ExportLoadError('not-loaded') } })
		await start([1, 2, 3])
		await job.restore()

		expect(undone).toEqual(['IMG_1-export.jpg', 'IMG_3-export.jpg'])
		expect(said).toEqual(['Moved 2 copies to the trash bin'])
		expect(job.phase.value).toBeNull()
	})

	// spec: EDIT-008.16
	it('names each copy that stayed and goes on with those', async () => {
		const stays: Record<string, string> = { 'IMG_2-export.jpg': 'IMG_2-export.jpg was changed after the export, so it stays.' }
		const { job, start, undone } = setup({ stays })
		await start([1, 2, 3])
		await job.restore()

		expect(shown(job)).toEqual({ phase: 'partial', lines: ['Moved 2 of 3 copies to the trash bin', '3 of 3 copies'], actions: ['restore', 'close'] })
		expect(job.panel.value).toMatchObject({ problems: ['IMG_2-export.jpg was changed after the export, so it stays.'], stayed: '', note: 'Undo goes on with the copies that stayed.' })

		delete stays['IMG_2-export.jpg']
		await job.restore()
		expect(undone).toEqual(['IMG_1-export.jpg', 'IMG_2-export.jpg', 'IMG_3-export.jpg', 'IMG_2-export.jpg'])
		expect(job.phase.value).toBeNull()
	})

	// spec: EDIT-008.16
	it('shows its progress and can be stopped', async () => {
		const { job, start, undoGate, undone } = setup()
		await start([1, 2, 3])
		const gate = deferred<void>()
		undoGate.wait = () => gate.promise
		const running = job.restore()
		expect(shown(job)).toEqual({ phase: 'running', lines: ['Moving the copies to the trash bin…', '0 of 3 copies'], actions: ['stop', 'hide'] })
		job.stop()
		gate.resolve()
		await running

		expect(undone).toEqual(['IMG_1-export.jpg'])
		expect(shown(job)).toEqual({ phase: 'stopped', lines: ['Moved 1 of 3 copies to the trash bin', '1 of 3 copies'], actions: ['restore', 'close'] })
	})

	it('fails when no copy is gone', async () => {
		const { job, start, reloads } = setup({ stays: { 'IMG_1-export.jpg': 'Could not undo the export. IMG_1-export.jpg stays.' }, listed: () => false })
		await start([1])
		await job.restore()
		await flushPromises()

		expect(job.phase.value).toBe('failed')
		expect(job.lines.value[0]).toBe('Moved 0 of 1 copy to the trash bin')
		expect(reloads).toEqual([])
	})

	// spec: EDIT-008.16
	it('is not offered where the server would not keep a copy', async () => {
		const { job, start, undone } = setup({ offersUndo: false })
		await start([1])
		expect(job.actions.value).toEqual(['close'])
		await job.restore()

		expect(undone).toEqual([])
	})
})

describe('the listing after an export', () => {
	// spec: EDIT-008.16
	it('is read again once no picture is selected and no edit is open', async () => {
		const { start, isSelecting, open, reloads } = setup()
		isSelecting.value = true
		open.value = { finish: async () => true }
		await start([1])
		await flushPromises()
		expect(reloads).toEqual([])
		isSelecting.value = false
		await flushPromises()
		expect(reloads).toEqual([])
		open.value = null
		await flushPromises()

		expect(reloads).toEqual(['reload'])
	})

	// spec: EDIT-008.16
	it.each([
		{ then: 'another export', undoes: false },
		{ then: 'an Undo', undoes: true },
	])('is read again once for a run into it that $then elsewhere followed in the same selection', async ({ undoes }) => {
		const { job, start, isSelecting, reloads } = setup({ listed: (folder) => folder === '/P' })
		isSelecting.value = true
		await start([1], { folder: '/P' })
		await start([1], { folder: '/Prints' })
		if (undoes) {
			await job.restore()
		}
		await flushPromises()
		expect(reloads).toEqual([])
		isSelecting.value = false
		await flushPromises()
		expect(reloads).toEqual(['reload'])

		isSelecting.value = true
		await start([1], { folder: '/Prints' })
		isSelecting.value = false
		await flushPromises()
		expect(reloads).toEqual(['reload'])
	})

	it('stays when the folder is not in it', async () => {
		const { job, start, reloads } = setup({ listed: () => false })
		await start([1])
		await flushPromises()

		expect([job.phase.value, reloads]).toEqual(['done', []])
	})
})

describe('the export job in the strip', () => {
	// spec: EDIT-008.16
	it('has the look of the other jobs: Stop in its panel, then the report', async () => {
		const { job, start, release } = setup({ held: [2], load: { IMG_3: () => new ExportLoadError('not-decoded') } })
		const wrapper = mount(JobStrip, { props: { job, phone: false } })
		expect(wrapper.find('.job-strip').exists()).toBe(false)
		const running = start([1, 2, 3])
		await flushPromises()
		expect(wrapper.get('.job-strip').text()).toContain('1 of 3 photos · IMG_2')
		await wrapper.get('.job-strip').trigger('click')
		const button = (name: string) => wrapper.findAll('.job-panel__footer button').find((each) => each.text() === name)
		await button('Hide')!.trigger('click')
		expect(job.hidden.value).toBe(true)
		job.job.open!()
		await flushPromises()
		await wrapper.get('.job-panel__collapse').trigger('click')
		expect(wrapper.find('.job-panel').exists()).toBe(false)
		job.open()
		await flushPromises()
		expect(button('Stop')).toBeDefined()
		await release(2)
		await running
		await flushPromises()

		expect(wrapper.get('.job-panel').text()).toContain('IMG_3: This browser cannot open the photo')
		expect(wrapper.findAll('.job-panel__footer button').map((each) => each.text())).toEqual(['Undo', 'Try again', 'Close'])
	})
})
