// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import SaveState from '../../../src/components/SaveState.vue'

const mountState = (pending: number, notSaved = false) => mount(SaveState, { props: { pending, notSaved } })

describe('SaveState', () => {
	// spec: XMP-008.22
	it('says Saving… with the busy icon while writes are open, and is not settled', () => {
		const wrapper = mountState(2)

		expect(wrapper.text()).toContain('Saving…')
		expect(wrapper.attributes('data-settled')).toBeUndefined()
		expect(wrapper.findComponent(NcLoadingIcon).exists()).toBe(true)
		expect(wrapper.find('.app-icon').exists()).toBe(false)
	})

	// spec: XMP-008.22
	it('says All saved with the check icon at a count of 0, and is settled', () => {
		const wrapper = mountState(0)

		expect(wrapper.text()).toContain('All saved')
		expect(wrapper.attributes('data-settled')).toBe('true')
		expect(wrapper.find('.app-icon').exists()).toBe(true)
	})

	// spec: XMP-008.22
	it('says Not saved in the warning state once the last round failed, settled at a count of 0', () => {
		const wrapper = mountState(0, true)

		expect(wrapper.text()).toContain('Not saved')
		expect(wrapper.classes()).toContain('save-state--failed')
		expect(wrapper.attributes('data-settled')).toBe('true')
	})

	// spec: XMP-008.22
	it('keeps saying Saving… while a retry is open after a failure', () => {
		const wrapper = mountState(1, true)

		expect(wrapper.text()).toContain('Saving…')
		expect(wrapper.classes()).not.toContain('save-state--failed')
	})

	// spec: XMP-008.22
	it('is a polite status whose icon-only form keeps the text as its name', () => {
		const wrapper = mountState(0)

		expect(wrapper.attributes()).toMatchObject({ role: 'status', 'aria-live': 'polite' })
		expect(wrapper.find('.save-state__text').text()).toBe('All saved')
		expect(wrapper.attributes('data-tip')).toBe('All saved')
	})

	// spec: XMP-008.22
	it.each([[1, false], [0, false], [0, true]])('keeps the same room with %i writes open, not saved %s', (pending, notSaved) => {
		const wrapper = mountState(pending, notSaved)

		expect(wrapper.findAll('.save-state__text [data-room]').map((room) => room.attributes('data-room'))).toEqual(['Saving…', 'All saved', 'Not saved'])
		expect(mountState(1).findComponent(NcLoadingIcon).props('size')).toBe(20)
	})
})
