// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { TextStore } from '../../../src/shared/logged-storage.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import MoveInterrupted from '../../../src/components/MoveInterrupted.vue'
import { filesOf } from '../../../src/logic/delete-summary.ts'
import { useMoveRecord } from '../../../src/move/move-record-flow.ts'
import { moveFlow } from '../move-fixtures.ts'
import { DialogStub } from './stubs.ts'

const KEY = 'honeycomb.move-record.anna'
const STORED = '{"v":1,"at":1800000000,"p":[4,5],"m":[1],"f":{"changed":[2]}}'
const SET = { paths: ['/Trip'], subfolders: false }

/** The notice over a stored interrupted move, the listing holding the fixture's single and sunset. */
function mountNotice() {
	const items = new Map([[KEY, STORED]])
	const store: TextStore = { read: (key) => items.get(key) ?? null, write: (key, value) => void items.set(key, value), remove: (key) => void items.delete(key) }
	const { single, sunset } = moveFlow()
	const record = useMoveRecord({ store, user: 'anna', now: () => 1_800_000_000, listed: () => [...filesOf(single), ...filesOf(sunset)] })
	const wrapper = mount(MoveInterrupted, { props: { record, folderSet: SET }, global: { stubs: { NcDialog: DialogStub } }, attachTo: document.body })
	return { wrapper, items }
}

describe('MoveInterrupted', () => {
	// spec: MOVE-003.11
	it('says how many files moved, failed and were not started, with Show report and Dismiss', () => {
		const { wrapper } = mountNotice()

		expect(wrapper.find('.move-interrupted').text()).toContain('A move was interrupted: 1 moved, 1 failed, 2 not started')
		expect(wrapper.findAll('.move-interrupted button').map((button) => button.text())).toEqual(['Show report', 'Dismiss'])
		wrapper.unmount()
	})

	// spec: MOVE-003.12
	it('shows the report with the listed files by name and the others as no longer listed, and removes the record on Close', async () => {
		const { wrapper, items } = mountNotice()

		await wrapper.findAll('.move-interrupted button')[0]!.trigger('click')
		await flushPromises()

		expect(wrapper.find('.move-interrupted').exists()).toBe(false)
		const dialog = wrapper.find('[role="dialog"]')
		expect(dialog.attributes('name')).toBe('Move interrupted')
		const notFinished = 'Not finished when the page was left; reload the folder to see whether it moved'
		expect(dialog.findAll('.trash-files__row').map((row) => row.findAll('span').map((span) => span.text()))).toEqual([
			['file no longer listed', 'File changed since the folder was listed; reload the folder, then move again'],
			['JPG', 'Trip/IMG_2.JPG', notFinished, '1 kB'],
			['JPG', 'Trip/sunset.JPG', notFinished, '1 kB'],
		])
		expect(dialog.findAll('.delete-stats__item').map((item) => item.text())).toEqual(['1file moved', '1failed', '2not started'])
		await dialog.findAll('button').at(-1)!.trigger('click')
		await flushPromises()

		expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
		expect(items.has(KEY)).toBe(false)
		wrapper.unmount()
	})

	// spec: MOVE-003.12
	it('removes the notice and the record on Dismiss', async () => {
		const { wrapper, items } = mountNotice()

		await wrapper.findAll('.move-interrupted button')[1]!.trigger('click')

		expect(wrapper.find('.move-interrupted').exists()).toBe(false)
		expect(items.has(KEY)).toBe(false)
		wrapper.unmount()
	})
})
