// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import RawsCardLine from '../../../src/components/RawsCardLine.vue'
import { row } from '../logic/folder-fixtures.ts'

const DONE = { by: 'alice', at: 1, photos: 3 }

describe('RawsCardLine', () => {
	// spec: DELETE-006.1
	it('names the RAWs to decide of the rows and offers Remove RAWs…', async () => {
		const wrapper = mount(RawsCardLine, { props: { rows: [row({ done: DONE, rawRemovable: 3, rawRemovableBytes: 3 * 1024 * 1024 }), row({ fileId: 2, done: DONE, rawRemovable: 1, rawRemovableBytes: 0 }), row({ fileId: 3 })] } })

		expect(wrapper.text()).toContain('4 RAWs · 3 MB in 2 folders')
		await wrapper.find('button').trigger('click')
		expect(wrapper.emitted('remove')).toHaveLength(1)
	})

	// spec: DELETE-006.1
	it('shows nothing without RAWs to decide', () => {
		expect(mount(RawsCardLine, { props: { rows: [row()] } }).text()).toBe('')
	})
})
