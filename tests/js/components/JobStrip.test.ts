// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { QueuedPicture, ServerRun } from '../../../src/logic/delete-queue.ts'

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ConfirmDialog from '../../../src/components/ConfirmDialog.vue'
import JobStrip from '../../../src/components/JobStrip.vue'
import { STRIP_ROOM_PROPERTY } from '../../../src/shared/strip-room.ts'
import { useDeleteJob } from '../../../src/trash/delete-job.ts'
import { fakeScheduler } from '../fake-scheduler.ts'
import { fakeRejectsRun } from '../trash/fake-rejects-run.ts'
import { DialogStub } from './stubs.ts'

/** Single-file pictures of a folder. */
function pictures(folder: string, count: number, first: number): QueuedPicture[] {
	return Array.from({ length: count }, (_, index) => ({ id: first + index, folder, files: [{ fileId: first + index, etag: 'e' }], bytes: 1_000_000 }))
}
const NAMES = new Map(Array.from({ length: 10 }, (_, id) => [id, `IMG_${id}.JPG`]))

/** A job over a fake server run that answers `results` per file id (trashed by default), one picture a step, each step held until released with `held`. */
function setup(results: Record<number, string> = {}, options: { held?: boolean, permanent?: boolean, phone?: boolean } = {}) {
	const release: (() => void)[] = []
	const server = fakeRejectsRun(1, results)
	const step = vi.mocked(server.api.step).getMockImplementation()!
	if (options.held === true) {
		vi.mocked(server.api.step).mockImplementation((after) => new Promise<ServerRun | null>((resolve) => release.push(() => resolve(step(after)))))
	}
	const job = useDeleteJob({
		run: server.api,
		restore: (request) => Promise.resolve(request.map((picture) => ('files' in picture ? picture.files : picture).map((fileId) => ({ fileId, result: 'restored' as const })))),
		flush: async () => {},
		wait: () => Promise.resolve(),
		now: () => 0,
		permanentDelete: () => options.permanent === true,
		protectedError: () => false,
		announce: () => {},
		answered: () => {},
		restored: () => {},
		schedule: fakeScheduler().schedule,
		ended: () => {},
	})
	const wrapper = mount(JobStrip, { props: { job, phone: options.phone === true }, global: { stubs: { NcDialog: DialogStub } }, attachTo: document.body })
	return { job, wrapper, release, server }
}

const strip = (wrapper: ReturnType<typeof setup>['wrapper']) => wrapper.find('.job-strip')
const panel = (wrapper: ReturnType<typeof setup>['wrapper']) => wrapper.find('.job-panel')
const buttonTexts = (wrapper: ReturnType<typeof setup>['wrapper']) => panel(wrapper).findAll('.job-panel__footer button').map((button) => button.text())

const room = () => document.documentElement.style.getPropertyValue(STRIP_ROOM_PROPERTY)

enableAutoUnmount(afterEach)

describe('JobStrip', () => {
	// spec: BROWSE-003.28
	it('holds the strip\'s measured height as room on a phone, follows it and gives it back', async () => {
		let resized = (): void => {}
		vi.stubGlobal('ResizeObserver', class {
			constructor(callback: () => void) {
				resized = callback
			}

			observe(): void {}
			disconnect(): void {}
		})
		const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(64)
		const { job, wrapper, release } = setup({}, { held: true, phone: true })
		expect(room()).toBe('')

		void job.start(pictures('/Alps', 3, 0), NAMES)
		await flushPromises()
		expect(room()).toBe('72px')
		height.mockReturnValue(96)
		resized()
		expect(room()).toBe('104px')
		wrapper.unmount()

		expect(room()).toBe('')
		release.forEach((step) => step())
		vi.restoreAllMocks()
		vi.unstubAllGlobals()
	})

	it('shows nothing without a run', () => {
		const { wrapper } = setup()
		expect(wrapper.find('.job-strip').exists()).toBe(false)
		expect(wrapper.find('.job-panel').exists()).toBe(false)
	})

	it('shows the run as a strip that opens its panel with Stop and Hide', async () => { // spec: DELETE-005.23, DELETE-005.24
		const { job, wrapper, release } = setup({}, { held: true })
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

	it('has its visible words in its accessible name, in the same order', async () => { // spec: DELETE-005.23
		const { job, wrapper } = setup()
		await job.start(pictures('/Alps', 3, 0), NAMES)
		await flushPromises()

		const words = (text: string) => text.replace(/[.·]/g, '').replace(/\s+/g, ' ').trim()
		expect(words(strip(wrapper).element.textContent!)).toMatch(/^Moved 3 photos to trash \d/)
		expect(words(strip(wrapper).attributes('aria-label')!)).toContain(words(strip(wrapper).element.textContent!))
	})

	it('collapses the panel back to the strip', async () => { // spec: DELETE-005.24
		const { job, wrapper } = setup({}, { held: true })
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
		const { job, wrapper } = setup({ 1: 'locked' })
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
		const { job, wrapper } = setup({ 0: 'noTrashBin' }, { permanent: true })
		const started = job.start(pictures('/Alps', 1, 0), NAMES)
		await flushPromises()
		const dialog = wrapper.findComponent(ConfirmDialog)

		expect(dialog.props('title')).toBe('1 file will be deleted permanently')
		expect(dialog.props('focusCancel')).toBe(true)
		expect(dialog.text()).toContain('IMG_0.JPG')
		dialog.vm.$emit('confirm')
		await started
		await flushPromises()
		expect(wrapper.findComponent(ConfirmDialog).exists()).toBe(false)
		expect(job.phase.value).toBe('done')
	})

	it('names the files and only offers Close while an admin allows no delete for good', async () => { // spec: DELETE-002.39
		const { job, wrapper, server } = setup({ 0: 'noTrashBin' })
		await job.start(pictures('/Alps', 1, 0), NAMES)
		await flushPromises()
		const dialog = wrapper.findComponent(ConfirmDialog)

		expect(dialog.props()).toMatchObject({ title: '1 file cannot be deleted', confirmLabel: 'Close', cancel: false, danger: false })
		expect(dialog.text()).toContain('IMG_0.JPG')
		expect(dialog.text()).toContain('Permanent deletion is turned off by the administrator.')
		expect(dialog.text()).not.toContain('Delete permanently')
		dialog.vm.$emit('confirm')
		await flushPromises()
		expect(wrapper.findComponent(ConfirmDialog).exists()).toBe(false)
		expect(server.api.permanent).not.toHaveBeenCalled()
	})

	it('deletes nothing for good on any key, with Cancel closing the warning', async () => { // spec: DELETE-002.20, DELETE-002.22, DELETE-002.24
		const { job, wrapper, server } = setup({ 0: 'tooLarge' }, { permanent: true })
		await job.start(pictures('/Alps', 1, 0), NAMES)
		await flushPromises()
		const dialog = wrapper.findComponent(ConfirmDialog)
		for (const key of ['Enter', ' ', 'Delete', 'Backspace', 'p', 'x']) {
			await dialog.trigger('keydown', { key })
			document.dispatchEvent(new KeyboardEvent('keydown', { key }))
		}
		expect(server.api.permanent).not.toHaveBeenCalled()
		expect(dialog.props()).toMatchObject({ confirmLabel: 'Delete permanently', danger: true, cancel: true, focusCancel: true })

		dialog.vm.$emit('cancel')
		await flushPromises()
		expect(wrapper.findComponent(ConfirmDialog).exists()).toBe(false)
		expect(server.api.permanent).not.toHaveBeenCalled()
		job.open()
		await wrapper.vm.$nextTick()
		expect(panel(wrapper).text()).toContain('IMG_0.JPG: Larger than the trash bin allows')
	})

	it('says of photos Stop held back that it came before them, not that they changed', async () => { // spec: DELETE-005.27
		const { job, wrapper, server } = setup({ 1: 'skipped', 2: 'changed' })
		await server.api.start(pictures('/Alps', 3, 0))
		await server.api.step(0)
		await server.api.step(1)
		await server.api.step(2)
		await job.adopt()
		await wrapper.vm.$nextTick()

		await strip(wrapper).trigger('click')
		expect(panel(wrapper).find('.job-panel__stayed').text()).toBe('1 photo stayed in place: it changed or was rescued since the listing. 1 photo stayed in place: you stopped before it was sent.')
	})

	it('shows a run that ended on the server while the page was closed, and Close takes it away', async () => { // spec: DELETE-005.46
		const { job, wrapper, server } = setup({ 1: 'changed' })
		await server.api.start(pictures('/Alps', 2, 0))
		await server.api.step(0)
		await server.api.step(1)
		await job.adopt()
		await wrapper.vm.$nextTick()

		expect(strip(wrapper).text()).toContain('Moved 1 photo to trash')
		await strip(wrapper).trigger('click')
		expect(panel(wrapper).find('.job-panel__stayed').text()).toBe('1 photo stayed in place: it changed or was rescued since the listing.')
		await panel(wrapper).findAll('.job-panel__footer button').at(-1)!.trigger('click')
		expect(wrapper.find('.job-strip').exists()).toBe(false)
		expect(server.api.dismiss).toHaveBeenCalled()
	})

	it('is a modal bottom sheet over a scrim on a phone', async () => { // spec: DELETE-005.24
		const { job, wrapper } = setup({}, { held: true, phone: true })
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
