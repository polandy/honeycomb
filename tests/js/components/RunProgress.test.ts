// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { watch } from 'vue'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import RunProgress from '../../../src/components/RunProgress.vue'
import { statusRegion } from '../../../src/shared/status-region.ts'

const RUNNING = { label: 'Moving to trash', state: 'running', done: 0, total: 340, unit: 'photos', text: 'Moving 0 of 340 photos to trash…' } as const

const mountRun = (props: Record<string, unknown> = {}) => mount(RunProgress, { props: { ...RUNNING, ...props }, slots: { actions: '<button>Details</button>' } })

let stopHearing = () => {}

/** The announcements the status region makes from now on, each as it is made. */
function heard(): string[] {
	const said: string[] = []
	stopHearing = watch(statusRegion.serial, () => void said.push(statusRegion.message.value), { flush: 'sync' })
	return said
}

describe('RunProgress', () => {
	afterEach(() => stopHearing())

	// spec: APP-005.3
	it('shows a full-width determinate bar with both counts and the line from the first frame', () => {
		const wrapper = mountRun()
		const bar = wrapper.get('[role="progressbar"]')

		expect(bar.attributes()).toMatchObject({ 'aria-label': 'Moving to trash', 'aria-valuenow': '0', 'aria-valuemax': '340', 'aria-valuetext': '0 of 340 photos' })
		expect(bar.classes()).toContain('progress-bar--full')
		expect(wrapper.text()).toContain('Moving 0 of 340 photos to trash…')
		expect(wrapper.findComponent(NcNoteCard).exists()).toBe(false)
	})

	// spec: APP-005.3
	it('shows an indeterminate bar while the total is unknown', () => {
		const bar = mountRun({ total: null, done: 120, text: 'Scanning… 120 found so far' }).get('[role="progressbar"]')

		expect(bar.attributes('aria-valuenow')).toBeUndefined()
		expect(bar.attributes('aria-valuetext')).toBe('Scanning… 120 found so far')
		expect(bar.classes()).toContain('progress-bar--indeterminate')
	})

	// spec: APP-005.5
	it('offers Stop while running, and while stopping says Stopping… and takes no second press', async () => {
		const wrapper = mountRun({ stoppable: true })
		await wrapper.get('button').trigger('click')
		expect(wrapper.emitted('stop')).toHaveLength(1)

		await wrapper.setProps({ state: 'stopping' })
		await wrapper.get('button').trigger('click')

		expect(wrapper.get('button').text()).toBe('Stopping…')
		expect(wrapper.get('button').attributes('aria-busy')).toBe('true')
		expect(wrapper.emitted('stop')).toHaveLength(1)
	})

	// spec: APP-005.5
	it('has no Stop where the run cannot stop', () => {
		expect(mountRun().find('button').exists()).toBe(false)
	})

	// spec: APP-005.4
	it.each([
		['done', 'success', 'Moved 340 photos to trash · 2.1 GB freed'],
		['partial', 'warning', 'Moved 300 photos to trash · 12 failed · 28 not sent'],
		['stopped', 'warning', 'Stopped: moved 120 of 340 photos to trash'],
		['failed', 'error', 'Could not move the photos to trash. Nothing was moved. Try again.'],
	] as const)('ends %s in a %s note with its report and actions, without bar or Stop', async (state, type, text) => {
		const said = heard()
		const wrapper = mountRun({ stoppable: true })

		await wrapper.setProps({ state, done: 300, text })

		const note = wrapper.getComponent(NcNoteCard)
		expect(note.props('type')).toBe(type)
		expect(note.text()).toBe(`${text}Details`)
		expect(wrapper.find('[role="progressbar"]').exists()).toBe(false)
		expect(wrapper.findAll('button').map((button) => button.text())).toEqual(['Details'])
		expect(said).toEqual(['Moving 0 of 340 photos to trash…', text])
	})

	// spec: APP-005.6
	it('announces the start, every quarter and the end, never each count', async () => {
		const said = heard()
		const wrapper = mountRun({ total: 8, text: 'Moving 0 of 8 photos to trash…' })

		for (const done of [1, 2, 3, 4, 5, 6, 7, 8]) {
			await wrapper.setProps({ done, text: `Moving ${done} of 8 photos to trash…` })
		}
		await wrapper.setProps({ state: 'done', text: 'Moved 8 photos to trash' })

		expect(said).toEqual([
			'Moving 0 of 8 photos to trash…',
			'Moving 2 of 8 photos to trash…',
			'Moving 4 of 8 photos to trash…',
			'Moving 6 of 8 photos to trash…',
			'Moving 8 of 8 photos to trash…',
			'Moved 8 photos to trash',
		])
	})

	// spec: APP-005.6
	it('announces nothing for counts while the total is unknown, only start and end', async () => {
		const said = heard()
		const wrapper = mountRun({ total: null, text: 'Scanning…' })

		await wrapper.setProps({ done: 500, text: 'Scanning… 500 found so far' })
		await wrapper.setProps({ state: 'stopped', text: 'Stopped: found 500 sidecars' })

		expect(said).toEqual(['Scanning…', 'Stopped: found 500 sidecars'])
	})
})
