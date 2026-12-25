// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import RatingButton from '../../../src/components/RatingButton.vue'
import { PopoverStub } from './stubs.ts'

const mountButton = (rating: number | undefined, blocked: string | null = null) => mount(RatingButton, { props: { rating, blocked }, global: { stubs: { NcPopover: PopoverStub } } })

describe('RatingButton', () => {
	// spec: GRID-003.22
	it.each([[undefined, '★', 'Rating'], [0, '★', 'Rating: 0'], [3, '3★', 'Rating: 3']])('shows rating %s as "%s" named "%s"', (rating, text, label) => {
		const button = mountButton(rating).find('.rating-button')

		expect(button.text()).toBe(text)
		expect(button.attributes('aria-label')).toBe(label)
	})
	// spec: GRID-003.22
	it('rates with one tap on a star and closes the popover', async () => {
		const wrapper = mountButton(2)
		await wrapper.find('[aria-label="Rate 4 stars"]').trigger('click')

		expect(wrapper.emitted('rate')).toEqual([[4]])
		expect(wrapper.find('[data-shown]').attributes('data-shown')).toBe('false')
	})
	// spec: GRID-003.22
	it('says why nothing may be rated', () => {
		expect(mountButton(1, 'Read-only folder').find('.rating-button').attributes()).toMatchObject({ 'aria-disabled': 'true', 'data-tip': 'Rating: Read-only folder' })
	})
})
