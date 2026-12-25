// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CopyStrip from '../../../src/components/CopyStrip.vue'
import { STRIP_ROOM_PROPERTY } from '../../../src/shared/strip-room.ts'
import { copyFixture, copyJobOf, counts } from '../copy-fixtures.ts'

const FAILED = [{ pictureId: 4, result: 'failed', files: [{ fileId: 4, name: 'B.JPG', result: 'failed', reason: 'locked' }] }]

/** The strip over a job held in the given state. */
function mountStrip(job = copyJobOf({ counts: counts({ pending: 1, copied: 1 }) }), phone = false, options: Parameters<typeof copyFixture>[0] = {}) {
	const fixture = copyFixture(options)
	fixture.job.job.value = job
	const wrapper = mount(CopyStrip, { props: { job: fixture.job, phone } })
	return { wrapper, ...fixture }
}
const button = (wrapper: ReturnType<typeof mountStrip>['wrapper'], text: string) => wrapper.findAll('button').find((each) => each.text() === text)!

const room = () => document.documentElement.style.getPropertyValue(STRIP_ROOM_PROPERTY)

enableAutoUnmount(afterEach)

describe('CopyStrip', () => {
	// spec: MOVE-006.32
	it('shows the counts of a running job with a ring and a bar', () => {
		const { wrapper } = mountStrip()

		expect(wrapper.find('.job-strip__title').text()).toBe('Copying to Sorted')
		expect(wrapper.find('.job-strip__detail').text()).toBe('1 copied')
		expect(wrapper.find('.job-strip__ring').exists()).toBe(true)
		expect(wrapper.find('[role="progressbar"]').exists()).toBe(true)
	})
	// spec: MOVE-006.32
	it('shows nothing without a job, and while the job is hidden', async () => {
		const { wrapper, job } = mountStrip()
		job.hide()
		await flushPromises()
		expect(wrapper.find('.job-strip').exists()).toBe(false)

		job.job.value = null
		await flushPromises()
		expect(wrapper.html()).toBe('<!--v-if-->')
	})
	// spec: MOVE-006.32
	it('opens the panel with Stop and Hide, collapses it, and hides the job', async () => {
		const { wrapper, hooks } = mountStrip()
		await wrapper.find('.job-strip').trigger('click')

		expect(wrapper.find('.job-panel').attributes('aria-modal')).toBe('false')
		expect(wrapper.find('.job-panel__count').text()).toBe('1 of 2 photos')
		expect(wrapper.findAll('.job-panel__footer button').map((each) => each.text())).toEqual(['Stop', 'Hide'])
		await button(wrapper, 'Stop').trigger('click')
		await flushPromises()
		expect(hooks.stop).toHaveBeenCalledWith(5)
		await wrapper.find('.job-panel__collapse').trigger('click')
		expect(wrapper.find('.job-strip').exists()).toBe(true)
		await wrapper.find('.job-strip').trigger('click')
		await button(wrapper, 'Hide').trigger('click')
		expect(wrapper.find('.job-strip').exists()).toBe(false)
	})
	// spec: MOVE-006.34
	it('lists each failed photo with its reason and starts Try again', async () => {
		const { wrapper, hooks } = mountStrip(copyJobOf({ state: 'done', counts: counts({ copied: 1, failed: 1 }), photos: FAILED }))
		expect(wrapper.find('.job-strip').classes()).toContain('job-strip--warn')
		await wrapper.find('.job-strip').trigger('click')

		expect(wrapper.find('.copy-strip__failed').text()).toBe('B.JPG · File is locked (another process is writing to it)')
		expect(wrapper.findAll('.job-panel__footer button').map((each) => each.text())).toEqual(['Open folder', 'Undo', 'Try again', 'Close'])
		await button(wrapper, 'Try again').trigger('click')
		await flushPromises()
		expect(hooks.retry).toHaveBeenCalledTimes(1)
	})
	// spec: MOVE-006.35
	it('opens the folder, undoes and closes an ended job', async () => {
		const { wrapper, hooks } = mountStrip(copyJobOf({ state: 'done', counts: counts({ copied: 2 }) }))
		expect(wrapper.find('.job-strip').classes()).toContain('job-strip--ok')
		expect(wrapper.find('.job-strip__end').exists()).toBe(true)
		await wrapper.find('.job-strip').trigger('click')

		await button(wrapper, 'Open folder').trigger('click')
		expect(hooks.openFolder).toHaveBeenCalledWith('/Sorted')
		await button(wrapper, 'Undo').trigger('click')
		await flushPromises()
		expect(hooks.undo).toHaveBeenCalledWith(5)
		await wrapper.find('.job-strip').trigger('click')
		await button(wrapper, 'Close').trigger('click')
		expect(wrapper.find('.job-strip').exists()).toBe(false)
	})
	// spec: MOVE-006.36
	it('is a full-width bar and a sheet over a scrim on a phone', async () => {
		const { wrapper } = mountStrip(copyJobOf(), true)
		expect(wrapper.find('.job-strip').classes()).toContain('job-strip--phone')
		await wrapper.find('.job-strip').trigger('click')

		expect(wrapper.find('.job-panel').classes()).toContain('job-panel--phone')
		expect(wrapper.find('.job-panel').attributes('aria-modal')).toBe('true')
		await wrapper.find('.job-panel__scrim').trigger('click')
		expect(wrapper.find('.job-strip').exists()).toBe(true)
	})

	// spec: BROWSE-003.28
	it('holds room at the end of the content while it shows on a phone, the panel open too', async () => {
		vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(72)
		const { wrapper, job } = mountStrip(undefined, true)
		await flushPromises()
		expect(room()).toBe('80px')

		job.open()
		await flushPromises()
		expect(room()).toBe('80px')
		job.collapse()
		await flushPromises()
		job.hide()
		await flushPromises()

		expect(wrapper.find('.copy-strip').exists()).toBe(false)
		expect(room()).toBe('')
		vi.restoreAllMocks()
	})

	// spec: BROWSE-003.28
	it('holds no room on a wider screen', async () => {
		vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(72)
		mountStrip(undefined, false)
		await flushPromises()

		expect(room()).toBe('')
		vi.restoreAllMocks()
	})
})
