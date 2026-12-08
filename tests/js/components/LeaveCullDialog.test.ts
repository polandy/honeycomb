// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import LeaveCullDialog from '../../../src/components/LeaveCullDialog.vue'
import { DialogStub } from './stubs.ts'

describe('LeaveCullDialog', () => {
	// spec: XMP-008.23
	it('asks with Cancel and Leave, and emits the one pressed', async () => {
		const wrapper = mount(LeaveCullDialog, { global: { stubs: { NcDialog: DialogStub } } })
		const press = (label: string) => wrapper.findAll('button').find((button) => button.text() === label)!.trigger('click')

		expect(wrapper.find('[role="dialog"]').attributes('name')).toBe('Leave with unsaved decisions?')
		expect(wrapper.get('p').text()).toBe('Some decisions are still being saved. They finish saving when you leave, but a failed save is taken back.')
		await press('Cancel')
		await press('Leave')

		expect(wrapper.emitted()).toMatchObject({ cancel: [[]], confirm: [[]] })
	})
	// spec: XMP-008.26
	it('says the decisions were taken back after a failed write', () => {
		const wrapper = mount(LeaveCullDialog, { props: { failed: true }, global: { stubs: { NcDialog: DialogStub } } })

		expect(wrapper.find('[role="dialog"]').attributes('name')).toBe('Leave with unsaved decisions?')
		expect(wrapper.findAll('p').map((paragraph) => paragraph.text())).toEqual(['Some decisions could not be saved and were taken back.'])
	})
})
