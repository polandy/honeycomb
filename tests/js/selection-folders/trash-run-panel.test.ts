// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { TrashReport } from '../../../src/selection-folders/trash-run.ts'

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TrashRunPanel from '../../../src/selection-folders/components/TrashRunPanel.vue'

const REPORT: TrashReport = { moved: 400, total: 969, freed: 0, kept: [] }

function panel(props: Partial<InstanceType<typeof TrashRunPanel>['$props']>) {
	return mount(TrashRunPanel, { props: { state: 'running', done: 0, total: 969, report: null, unanswered: false, ...props } })
}

const button = (wrapper: ReturnType<typeof panel>, label: string) => wrapper.findAll('button').find((found) => found.text() === label)

describe('TrashRunPanel', () => {
	// spec: SELFOLDERS-005.11
	it('shows the run from the first frame and stops on Stop', async () => {
		const wrapper = panel({})

		expect(wrapper.text()).toContain('Moving 0 of 969 photos to trash…')
		await button(wrapper, 'Stop')!.trigger('click')
		expect(wrapper.emitted('stop')).toHaveLength(1)
	})

	// spec: SELFOLDERS-005.11
	it('says how a stopped, failed and unanswered run ended', async () => {
		expect(panel({ state: 'stopped', done: 400, report: REPORT }).text()).toContain('Stopped: moved 400 of 969 photos to trash')
		expect(panel({ state: 'failed', report: { ...REPORT, moved: 0 } }).text()).toContain('Could not move the copies to trash. Nothing was moved. Try again.')

		const unanswered = panel({ state: 'failed', unanswered: true, report: { ...REPORT, moved: 0, kept: [{ copyId: 1, path: '/s/a.jpg', reason: 'unsent' }] } })
		expect(unanswered.text()).toContain('No answer in time: it may have run on the server')
		expect(button(unanswered, 'Scan again')).toBeUndefined()
		await button(unanswered, 'Reload folder')!.trigger('click')
		expect(unanswered.emitted('reload')).toHaveLength(1)
	})

	// spec: SELFOLDERS-005.11
	it('offers Scan again and Details on a partial end, and nothing while idle', async () => {
		const partial = panel({ state: 'partial', done: 969, report: { ...REPORT, moved: 968, kept: [{ copyId: 1, path: '/s/a.jpg', reason: 'notMoved' }] } })

		expect(partial.text()).toContain('kept 1 copy: see Details')
		await button(partial, 'Scan again')!.trigger('click')
		expect(partial.emitted('scanAgain')).toHaveLength(1)
		await button(partial, 'Details')!.trigger('click')
		expect(partial.find('[data-trash-kept]').text()).toBe('/s/a.jpg: could not be moved')
		expect(panel({ state: 'idle' }).find('[data-trash-run]').exists()).toBe(false)
	})
})
