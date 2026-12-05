// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import CullProgress from '../../../src/components/CullProgress.vue'
import { installMarkedCatalogue, TRANSLATED_MARK, uninstallMarkedCatalogue } from '../l10n/marked-catalogue.ts'

const MARK = TRANSLATED_MARK

describe('CullProgress', () => {
	beforeEach(installMarkedCatalogue)
	afterEach(uninstallMarkedCatalogue)

	// spec: GRID-002.7
	it('shows how many photos are decided as text and as a progress bar', () => {
		const wrapper = mount(CullProgress, { props: { decided: 1840, total: 2000, shown: null } })
		const bar = wrapper.find('[role="progressbar"]')

		expect(wrapper.text()).toContain(`${MARK}1,840 of 2,000 photos decided`)
		expect(bar.attributes()).toMatchObject({ 'aria-label': `${MARK}Decided`, 'aria-valuemin': '0', 'aria-valuemax': '2000', 'aria-valuenow': '1840' })
		expect(bar.find('.progress-bar__done').attributes('style')).toContain('width: 92%')
	})

	// spec: GRID-002.7
	it('shows an empty progress bar for a cull without photos', () => {
		const wrapper = mount(CullProgress, { props: { decided: 0, total: 0, shown: null } })

		expect(wrapper.find('.progress-bar__done').attributes('style')).toContain('width: 0%')
	})

	// spec: GRID-001.27
	it('names the photos shown in the tooltip while the folder set is cut', () => {
		const wrapper = mount(CullProgress, { props: { decided: 3, total: 20_000, shown: null, cut: true } })

		expect(wrapper.attributes('data-tip')).toBe(`${MARK}${MARK}3 of 20,000 shown photos decided`)
	})

	// spec: GRID-001.27
	it('has no tooltip while the folder set is shown whole', () => {
		const wrapper = mount(CullProgress, { props: { decided: 3, total: 20, shown: null, cut: false } })

		expect(wrapper.attributes('data-tip')).toBeUndefined()
	})
})
