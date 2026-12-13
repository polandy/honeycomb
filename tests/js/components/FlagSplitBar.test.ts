// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import FlagSplitBar from '../../../src/components/FlagSplitBar.vue'
import { formatPercent } from '../../../src/shared/l10n.ts'

/** The bar of the counts, with the reject rate where `rate` asks for it. */
const mountBar = (rejected: number, unflagged: number, picked: number, rate = false) => mount(FlagSplitBar, { props: { counts: { rejected, unflagged, picked }, rate } })

type Bar = ReturnType<typeof mountBar>

const widths = (wrapper: Bar) => wrapper.findAll('.flag-split__part').map((part) => [part.classes().find((name) => name.startsWith('flag-split__part--')), part.attributes('style')])
const words = (wrapper: Bar) => wrapper.findAll('.flag-split__word').map((word) => word.text())

describe('FlagSplitBar', () => {
	// spec: STATS-001.96, BROWSE-003.18
	it('shows rejected, unflagged and picked as one bar in that order, each part with its word, and what stays', () => {
		const wrapper = mountBar(40, 78, 2)

		expect(widths(wrapper)).toEqual([
			['flag-split__part--rejected', `width: ${100 * 40 / 120}%;`],
			['flag-split__part--unflagged', 'width: 65%;'],
			['flag-split__part--picked', `width: ${100 * 2 / 120}%;`],
		])
		expect(wrapper.find('.flag-split__bar').attributes('role')).toBe('img')
		expect(wrapper.find('.flag-split__bar').attributes('aria-label')).toBe('40 rejected, 78 unflagged, 2 picked')
		expect(words(wrapper)).toEqual(['40 rejected', '78 unflagged', '2 picked'])
		expect(wrapper.find('.flag-split__stay').text()).toBe('80 of 120 photos stay')
	})

	// spec: STATS-001.96
	it('leaves a kind without a photo out of the bar but keeps its word', () => {
		const rejected = mountBar(5, 0, 0)
		const unflagged = mountBar(0, 7, 0)

		expect(widths(rejected)).toEqual([['flag-split__part--rejected', 'width: 100%;']])
		expect(words(rejected)).toEqual(['5 rejected', '0 unflagged', '0 picked'])
		expect(rejected.find('.flag-split__stay').text()).toBe('0 of 5 photos stay')
		expect(widths(unflagged)).toEqual([['flag-split__part--unflagged', 'width: 100%;']])
		expect(unflagged.find('.flag-split__stay').text()).toBe('7 of 7 photos stay')
	})

	// spec: STATS-001.96
	it('adds the reject rate where asked, and none without a photo', () => {
		const wrapper = mountBar(40, 78, 2, true)
		const empty = mountBar(0, 0, 0, true)

		expect(wrapper.find('.flag-split__stay').text()).toBe(`80 of 120 photos stay · reject rate ${formatPercent(33)}`)
		expect(widths(empty)).toEqual([])
		expect(empty.find('.flag-split__stay').text()).toBe('0 of 0 photos stay')
	})
})
