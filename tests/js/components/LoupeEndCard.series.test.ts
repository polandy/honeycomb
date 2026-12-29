// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { LoupeEndSummary } from '../../../src/loupe/photo-loupe-props.ts'

import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import LoupeEndCard from '../../../src/components/LoupeEndCard.vue'
import { nameOf } from './accessible-name.ts'

enableAutoUnmount(afterEach)

const FACTS = { raw: { stay: 0, total: 0 }, bytes: { now: 0, after: 0 }, deleting: null, kinds: { pairs: 0, rawOnly: 0, renderedOnly: 5 }, taken: null }

/** The end card with the summary's series figures and attention points. */
function mountCard(summary: Partial<LoupeEndSummary>) {
	const end = { folder: 'Alps', path: '/Photos/Alps', previous: null, next: null, decided: 5, total: 5, summary: { facts: FACTS, attention: [], ...summary } }
	return mount(LoupeEndCard, { props: { end, count: 5 }, attachTo: document.body })
}

type Card = ReturnType<typeof mountCard>

const button = (wrapper: Card, name: string) => wrapper.findAll('button').find((each) => nameOf(each.element) === name)
const line = (wrapper: Card) => wrapper.find('.end-card-summary__point').text()
/** The text of the *Series* row of *Details*, or null without one. */
async function seriesRow(wrapper: Card) {
	await button(wrapper, 'Details')!.trigger('click')
	const term = wrapper.findAll('dt').find((each) => each.text() === 'Series')
	return term === undefined ? null : term.element.nextElementSibling!.textContent!.trim()
}

describe('LoupeEndCard: series', () => {
	// spec: BROWSE-003.33
	it.each([[1, '1 series not done'], [12, '12 series not done']])('warns of %i series not done and opens the first', async (count, text) => {
		const openSeries = vi.fn()
		const wrapper = mountCard({ attention: [{ kind: 'series', count }], series: { total: 12, done: 12 - count }, openSeries })

		expect(line(wrapper)).toBe(text)
		expect(wrapper.find('.end-card-summary__attention').classes()).toContain('end-card-summary__attention--warning')
		await button(wrapper, 'Open the first')!.trigger('click')
		expect(openSeries).toHaveBeenCalledOnce()
	})

	// spec: BROWSE-003.26
	it.each([[{ total: 4, done: 1 }, '4 · 1 done'], [{ total: 0, done: 0 }, '0 · 0 done']])('lists the series in Details as %o', async (series, text) => {
		expect(await seriesRow(mountCard({ series }))).toBe(text)
	})

	// spec: BROWSE-003.33
	it('says it is checking while the series status is not held yet', async () => {
		const wrapper = mountCard({ series: null })

		expect(line(wrapper)).toBe('All 5 photos shown · all saved · checking series…')
		expect(button(wrapper, 'Open the first')).toBeUndefined()
		expect(await seriesRow(wrapper)).toBe('…')
	})
})
