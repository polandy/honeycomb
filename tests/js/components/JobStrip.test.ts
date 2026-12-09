// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { DeleteQueue, QueuedPicture } from '../../../src/logic/delete-queue.ts'
import type { TrashRequestFile, TrashResponseFile } from '../../../src/logic/trash-report.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ConfirmDialog from '../../../src/components/ConfirmDialog.vue'
import JobStrip from '../../../src/components/JobStrip.vue'
import { createQueue } from '../../../src/logic/delete-queue.ts'
import { useDeleteJob } from '../../../src/trash/delete-job.ts'
import { DialogStub } from './stubs.ts'

/** Single-file pictures of a folder. */
function pictures(folder: string, count: number, first: number): QueuedPicture[] {
	return Array.from({ length: count }, (_, index) => ({ id: first + index, folder, files: [{ fileId: first + index, etag: 'e' }], bytes: 1_000_000 }))
}
const NAMES = new Map(Array.from({ length: 10 }, (_, id) => [id, `IMG_${id}.JPG`]))

/** A job whose sends answer `result` for every file, or wait for `held` to resolve them. */
function setup(result: (fileId: number) => TrashResponseFile['result'] = () => 'trashed', options: { held?: boolean, permanent?: boolean, phone?: boolean, stored?: DeleteQueue } = {}) {
	const release: (() => void)[] = []
	const answer = (chunk: readonly (readonly TrashRequestFile[])[]) => chunk.map((files) => files.map((file) => ({ fileId: file.fileId, result: file.permanent === true ? 'deleted' as const : result(file.fileId) })))
	const job = useDeleteJob({
		send: (chunk) => (options.held === true ? new Promise((resolve) => release.push(() => resolve(answer(chunk)))) : Promise.resolve(answer(chunk))),
		restore: (request) => Promise.resolve(request.map((files) => files.map((fileId) => ({ fileId, result: 'restored' as const })))),
		relist: (failed) => Promise.resolve([...failed]),
		wait: () => Promise.resolve(),
		now: () => 0,
		permanentDelete: () => options.permanent === true,
		protectedError: () => false,
		announce: () => {},
		answered: () => {},
		ended: () => {},
		store: { load: () => options.stored ?? null, save: () => true, remove: () => {} },
		lock: () => Promise.resolve(() => {}),
		originalsProtected: () => false,
	})
	const wrapper = mount(JobStrip, { props: { job, phone: options.phone === true }, global: { stubs: { NcDialog: DialogStub } }, attachTo: document.body })
	return { job, wrapper, release }
}

const strip = (wrapper: ReturnType<typeof setup>['wrapper']) => wrapper.find('.job-strip')
const panel = (wrapper: ReturnType<typeof setup>['wrapper']) => wrapper.find('.job-panel')
const buttonTexts = (wrapper: ReturnType<typeof setup>['wrapper']) => panel(wrapper).findAll('.job-panel__footer button').map((button) => button.text())

describe('JobStrip', () => {
	it('shows nothing without a run', () => {
		const { wrapper } = setup()
		expect(wrapper.find('.job-strip').exists()).toBe(false)
		expect(wrapper.find('.job-panel').exists()).toBe(false)
	})

	it('shows the run as a strip that opens its panel with Stop and Hide', async () => { // spec: DELETE-005.23, DELETE-005.24
		const { job, wrapper, release } = setup(undefined, { held: true })
		void job.start(pictures('/Alps', 3, 0), NAMES)
		await wrapper.vm.$nextTick()

		expect(strip(wrapper).text()).toContain('Checking the photos…')
		expect(strip(wrapper).text()).toContain('3 rejected photos in 1 folder')
		expect(strip(wrapper).attributes('aria-expanded')).toBe('false')
		expect(strip(wrapper).find('.job-strip__ring--spin').exists()).toBe(true)
		await strip(wrapper).trigger('click')

		expect(strip(wrapper).exists()).toBe(false)
		expect(panel(wrapper).attributes('role')).toBe('dialog')
		expect(panel(wrapper).attributes('aria-modal')).toBe('false')
		expect(panel(wrapper).find('h2').text()).toBe('Moving to trash')
		expect(panel(wrapper).text()).toContain('0 of 3 photos')
		expect(panel(wrapper).find('[role="list"]').text()).toContain('Alps')
		expect(buttonTexts(wrapper)).toEqual(['Stop', 'Hide'])

		await panel(wrapper).findAll('.job-panel__footer button')[1]!.trigger('click')
		expect(wrapper.find('.job-strip').exists()).toBe(false)
		expect(wrapper.find('.job-panel').exists()).toBe(false)
		release.forEach((each) => each())
	})

	it('collapses the panel back to the strip', async () => { // spec: DELETE-005.24
		const { job, wrapper } = setup(undefined, { held: true })
		void job.start(pictures('/Alps', 1, 0), NAMES)
		job.open()
		await wrapper.vm.$nextTick()
		await panel(wrapper).find('.job-panel__collapse').trigger('click')
		expect(panel(wrapper).exists()).toBe(false)
		expect(strip(wrapper).exists()).toBe(true)
	})

	it('ends green with Restore and Close, and Close takes it away', async () => { // spec: DELETE-005.15
		const { job, wrapper } = setup()
		await job.start(pictures('/Alps', 2, 0), NAMES)
		await wrapper.vm.$nextTick()

		expect(strip(wrapper).classes()).toContain('job-strip--ok')
		expect(strip(wrapper).text()).toContain('Moved 2 photos to trash')
		job.open()
		await wrapper.vm.$nextTick()
		expect(buttonTexts(wrapper)).toEqual(['Restore 2', 'Close'])
		await panel(wrapper).findAll('.job-panel__footer button')[0]!.trigger('click')
		await flushPromises()
		expect(panel(wrapper).find('h2').text()).toBe('Restored')
		await panel(wrapper).findAll('.job-panel__footer button')[0]!.trigger('click')
		expect(wrapper.find('.job-strip').exists()).toBe(false)
		expect(wrapper.find('.job-panel').exists()).toBe(false)
	})

	it('turns amber on a partial end, comes back when hidden, names the cause and offers Try again', async () => { // spec: DELETE-005.29
		const { job, wrapper } = setup((fileId) => (fileId === 1 ? 'locked' : 'trashed'))
		const started = job.start(pictures('/Alps', 2, 0), NAMES)
		job.hide()
		await started
		await wrapper.vm.$nextTick()

		expect(strip(wrapper).classes()).toContain('job-strip--warn')
		job.open()
		await wrapper.vm.$nextTick()
		expect(panel(wrapper).find('.job-panel__callout').text()).toContain('1 photo could not be moved')
		expect(panel(wrapper).find('.job-panel__cause').text()).toContain('1 photo:')
		expect(buttonTexts(wrapper)).toEqual(['Restore 1', 'Try again', 'Close'])
	})

	it('asks before deleting for good, Cancel focused, naming the files', async () => { // spec: DELETE-005.14
		const { job, wrapper } = setup((fileId) => (fileId === 0 ? 'noTrashBin' : 'trashed'), { permanent: true })
		const started = job.start(pictures('/Alps', 1, 0), NAMES)
		await flushPromises()
		const dialog = wrapper.findComponent(ConfirmDialog)

		expect(dialog.props('title')).toBe('1 file will be deleted permanently')
		expect(dialog.props('focusCancel')).toBe(true)
		expect(dialog.text()).toContain('IMG_0.JPG')
		dialog.vm.$emit('confirm')
		await started
		await wrapper.vm.$nextTick()
		expect(wrapper.findComponent(ConfirmDialog).exists()).toBe(false)
		expect(job.phase.value).toBe('done')
	})

	it('offers a paused delete with Resume and Cancel delete, and Resume runs it', async () => { // spec: DELETE-005.35
		const { job, wrapper } = setup((fileId) => (fileId === 1 ? 'changed' : 'trashed'), { stored: createQueue('run-1', pictures('/Alps', 2, 0)) })
		await job.offerStored()
		await wrapper.vm.$nextTick()

		expect(strip(wrapper).text()).toContain('Delete paused: 2 photos not moved yet')
		expect(strip(wrapper).find('.job-strip__ring--spin').exists()).toBe(false)
		await strip(wrapper).trigger('click')
		expect(panel(wrapper).find('h2').text()).toBe('Delete paused')
		expect(buttonTexts(wrapper)).toEqual(['Resume', 'Cancel delete'])

		await panel(wrapper).findAll('.job-panel__footer button')[0]!.trigger('click')
		await flushPromises()
		expect(panel(wrapper).find('h2').text()).toBe('Moved to trash')
		expect(panel(wrapper).find('.job-panel__stayed').text()).toBe('1 photo stayed in place: it changed or was rescued since the listing.')
	})

	it('Cancel delete takes the paused delete away', async () => { // spec: DELETE-005.36
		const { job, wrapper } = setup(undefined, { stored: createQueue('run-1', pictures('/Alps', 2, 0)) })
		await job.offerStored()
		job.open()
		await wrapper.vm.$nextTick()

		await panel(wrapper).findAll('.job-panel__footer button')[1]!.trigger('click')
		expect(wrapper.find('.job-strip').exists()).toBe(false)
		expect(wrapper.find('.job-panel').exists()).toBe(false)
	})

	it('is a modal bottom sheet over a scrim on a phone', async () => { // spec: DELETE-005.24
		const { job, wrapper } = setup(undefined, { held: true, phone: true })
		void job.start(pictures('/Alps', 1, 0), NAMES)
		job.open()
		await wrapper.vm.$nextTick()

		expect(panel(wrapper).attributes('aria-modal')).toBe('true')
		await wrapper.find('.job-panel__scrim').trigger('click')
		expect(panel(wrapper).exists()).toBe(false)
	})

	it('takes the phone layout from the screen width when the prop is left out', async () => { // spec: DELETE-005.24
		Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 400 })
		window.dispatchEvent(new Event('resize'))
		try {
			const job = setup().job
			const wrapper = mount(JobStrip, { props: { job }, global: { stubs: { NcDialog: DialogStub } }, attachTo: document.body })
			void job.start(pictures('/Alps', 1, 0), NAMES)
			await wrapper.vm.$nextTick()
			expect(strip(wrapper).classes()).toContain('job-strip--phone')
		} finally {
			Reflect.deleteProperty(document.documentElement, 'clientWidth')
			window.dispatchEvent(new Event('resize'))
		}
	})
})
