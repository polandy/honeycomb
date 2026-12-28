// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { JobKind, JobRow } from '../../../src/shared/jobs.ts'

import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shallowRef } from 'vue'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import JobsIndicator from '../../../src/components/JobsIndicator.vue'
import { useJobs } from '../../../src/shared/jobs.ts'
import { installMarkedCatalogue, TRANSLATED_MARK, uninstallMarkedCatalogue } from '../l10n/marked-catalogue.ts'
import { PopoverStub } from './stubs.ts'

const MARK = TRANSLATED_MARK

/** The jobs with a job of each given kind showing its row. */
function setUp(rows: Partial<Record<JobKind, JobRow>>) {
	const jobs = useJobs()
	const controls = Object.entries(rows).map(([kind, row]) => {
		const shown = shallowRef<JobRow | null>(row)
		const job = { kind: kind as JobKind, row: () => shown.value, pause: vi.fn(), resume: vi.fn(), stop: vi.fn(), dismiss: vi.fn(() => (shown.value = null)) }
		jobs.register(job)
		return job
	})
	return { jobs, controls }
}

const row = (status: JobRow['status'], detail = ''): JobRow => ({ title: 'Similarity', status, done: 2423, total: 3550, detail })

function mountIndicator(jobs: ReturnType<typeof useJobs>, narrow = false) {
	return mount(JobsIndicator, { props: { jobs, narrow }, global: { stubs: { NcPopover: PopoverStub } } })
}

const button = (wrapper: ReturnType<typeof mountIndicator>, name: string) => wrapper.findAll('button').find((each) => each.text() === `${MARK}${name}`)

describe('JobsIndicator', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(uninstallMarkedCatalogue)

	// spec: APP-001.32
	it('shows nothing while no job exists', () => {
		expect(mountIndicator(setUp({}).jobs).html()).toBe('<!--v-if-->')
	})

	// spec: APP-001.32
	it('shows Background jobs with a spinner and the count of running jobs on the desktop', () => {
		const { jobs } = setUp({ similarity: row('running'), 'orphaned-sidecars': { ...row('done'), title: 'Orphaned sidecars' } })
		const wrapper = mountIndicator(jobs)

		expect(wrapper.find('[data-jobs-trigger]').text()).toContain(`${MARK}Background jobs`)
		expect(wrapper.find('[data-jobs-count]').text()).toBe('1')
		expect(wrapper.findComponent(NcLoadingIcon).exists()).toBe(true)
		expect(wrapper.findComponent(PopoverStub).exists()).toBe(true)
	})

	// spec: APP-001.32
	it('shows no spinner and no count once every job ended', () => {
		const wrapper = mountIndicator(setUp({ similarity: row('stopped') }).jobs)

		expect(wrapper.findComponent(NcLoadingIcon).exists()).toBe(false)
		expect(wrapper.find('[data-jobs-count]').exists()).toBe(false)
		expect(wrapper.find('[data-jobs-trigger]').exists()).toBe(true)
	})

	// spec: APP-001.34
	it('offers Resume on a failed job that can go on, and on no other ended one', async () => {
		const { jobs, controls } = setUp({ 'selection-folders-scan': { ...row('failed'), resumable: true } })
		const wrapper = mountIndicator(jobs)
		await button(wrapper, 'Resume')!.trigger('click')
		expect(controls[0]!.resume).toHaveBeenCalledOnce()
		expect(button(wrapper, 'Dismiss')).toBeDefined()

		expect(button(mountIndicator(setUp({ similarity: row('failed') }).jobs), 'Resume')).toBeUndefined()
	})

	// spec: APP-001.32
	it('lists one row per job with its counts, state and bar', () => {
		const wrapper = mountIndicator(setUp({ similarity: row('running', 'folder 2 of 2') }).jobs)

		const rows = wrapper.findAll('[data-job-row]')
		expect(rows).toHaveLength(1)
		expect(rows[0]!.text()).toContain('Similarity')
		expect(rows[0]!.text()).toContain('2,423')
		expect(rows[0]!.text()).toContain('3,550')
		expect(rows[0]!.text()).toContain('folder 2 of 2')
		expect(rows[0]!.find('[role="progressbar"]').attributes('aria-valuenow')).toBe('2423')
	})

	// spec: APP-001.32
	it('pauses, resumes and stops a job from its row and opens its view', async () => {
		const running = setUp({ similarity: row('running') })
		const wrapper = mountIndicator(running.jobs)

		await button(wrapper, 'Pause')!.trigger('click')
		await button(wrapper, 'Stop')!.trigger('click')
		await button(wrapper, 'Open')!.trigger('click')

		expect(running.controls[0]!.pause).toHaveBeenCalledTimes(1)
		expect(running.controls[0]!.stop).toHaveBeenCalledTimes(1)
		expect(wrapper.emitted('open')).toEqual([['similarity']])
		expect(button(wrapper, 'Dismiss')).toBeUndefined()
		const paused = setUp({ similarity: row('paused') })
		await button(mountIndicator(paused.jobs), 'Resume')!.trigger('click')
		expect(paused.controls[0]!.resume).toHaveBeenCalledTimes(1)
	})

	// spec: XMP-009.21
	it('offers no Pause on a job that cannot pause, and shows a bar without a total as indeterminate', () => {
		const { jobs } = setUp({ 'orphaned-sidecars': { title: 'Moving to trash', status: 'running', done: 120, total: null, detail: '', pausable: false } })
		const wrapper = mountIndicator(jobs)

		expect(button(wrapper, 'Pause')).toBeUndefined()
		expect(button(wrapper, 'Stop')).toBeDefined()
		expect(wrapper.text()).toContain(`Moving to trash · 120 · ${MARK}Running`)
		expect(wrapper.find('[role="progressbar"]').attributes('aria-valuenow')).toBeUndefined()
	})

	// spec: APP-001.34
	it('offers Dismiss on a finished job and drops its row', async () => {
		const { jobs, controls } = setUp({ similarity: row('done') })
		const wrapper = mountIndicator(jobs)

		expect(button(wrapper, 'Pause')).toBeUndefined()
		expect(button(wrapper, 'Stop')).toBeUndefined()
		await button(wrapper, 'Dismiss')!.trigger('click')

		expect(controls[0]!.dismiss).toHaveBeenCalledTimes(1)
		expect(wrapper.find('[data-job-row]').exists()).toBe(false)
	})

	// spec: APP-001.33
	it('lists the jobs in the drawer on a phone, without a popover', () => {
		const wrapper = mountIndicator(setUp({ similarity: row('running') }).jobs, true)

		expect(wrapper.findComponent(PopoverStub).exists()).toBe(false)
		expect(wrapper.find('[data-job-row]').exists()).toBe(true)
		expect(wrapper.text()).toContain(`${MARK}Background jobs`)
	})
})
